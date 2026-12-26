import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
    Alert, Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle,
    Divider, IconButton, MenuItem, Select, Snackbar, TextField, Typography,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import AddIcon from '@mui/icons-material/Add';
import PrintIcon from '@mui/icons-material/Print';
import ReceiptIcon from '@mui/icons-material/Receipt';
import LockOpenIcon from '@mui/icons-material/LockOpen';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import RestaurantIcon from '@mui/icons-material/Restaurant';
import LocalBarIcon from '@mui/icons-material/LocalBar';
import CallSplitIcon from '@mui/icons-material/CallSplit';
import PersonIcon from '@mui/icons-material/Person';
import AddItemDialog from './AddItemDialog';
import SplitDialog from './SplitDialog';
import QtyStepper from './QtyStepper';
import {
    ordersApi, waitersApi, fetchMenu, billUrl, openPrint, lineTotal, tableTotal, pendingCount, money,
} from './api';
import { cardSx, dialogPaperSx, fieldSx, primaryBtnSx, selectSx } from './styles';

const LANGS = [
    { value: 'RU', label: 'Русский' },
    { value: 'EN', label: 'English' },
    { value: 'HE', label: 'עברית' },
];
const STATION_LABEL = { kitchen: 'Кухня', bar: 'Бар' };
const STATION_SHORT = { kitchen: 'кухня', bar: 'бар' };

// Small badge for order lines
const tinyChipSx = { height: 18, fontSize: '0.7rem', color: '#fff', verticalAlign: 'middle', '& .MuiChip-label': { px: 0.75 } };

const formatTime = (date) => new Date(date).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

const ConfirmDialog = ({ open, title, text, confirmLabel, onConfirm, onClose }) => (
    <Dialog open={open} onClose={onClose} PaperProps={{ sx: dialogPaperSx }}>
        <DialogTitle>{title}</DialogTitle>
        {text && <DialogContent><Typography sx={{ color: '#ccc' }}>{text}</Typography></DialogContent>}
        <DialogActions>
            <Button onClick={onClose} sx={{ color: '#aaa' }}>Отмена</Button>
            <Button onClick={onConfirm} variant="contained" sx={primaryBtnSx}>{confirmLabel}</Button>
        </DialogActions>
    </Dialog>
);

// Pass the table to another waiter (or leave it without one)
const WaiterDialog = ({ open, current, onClose, onChoose }) => {
    const [waiters, setWaiters] = useState(null);
    const [error, setError] = useState('');
    useEffect(() => {
        if (!open) return;
        setError('');
        waitersApi.list().then(setWaiters).catch(err => setError(err.message));
    }, [open]);
    const names = (waiters || []).map(w => w.name);
    if (current && !names.includes(current)) names.unshift(current); // deleted or renamed in the admin panel
    return (
        <Dialog open={open} onClose={onClose} PaperProps={{ sx: dialogPaperSx }} fullWidth maxWidth="xs">
            <DialogTitle>Официант стола</DialogTitle>
            <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                {error && <Alert severity="error">{error}</Alert>}
                {!waiters && !error && <CircularProgress size={24} sx={{ color: '#e53935', mx: 'auto' }} />}
                {waiters && names.length === 0 && (
                    <Typography sx={{ color: '#aaa' }}>Официантов нет. Добавьте их в админке: вкладка Waiters.</Typography>
                )}
                {names.map(n => (
                    <Button key={n} variant={n === current ? 'contained' : 'outlined'} onClick={() => onChoose(n)}
                            sx={n === current ? primaryBtnSx : { color: '#fff', borderColor: '#555' }}>
                        {n}
                    </Button>
                ))}
                {current && (
                    <Button onClick={() => onChoose('')} sx={{ color: '#aaa' }}>Без официанта</Button>
                )}
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose} sx={{ color: '#aaa' }}>Отмена</Button>
            </DialogActions>
        </Dialog>
    );
};

// Prompt shown when reducing/removing a line already sent to the kitchen or bar
const CancelDialog = ({ ask, onClose, onChoose }) => {
    const line = ask?.line;
    const removed = line ? line.sentQty - ask.qty : 0;
    const where = line?.station === 'bar' ? 'бар' : 'кухню';
    return (
        <Dialog open={Boolean(ask)} onClose={onClose} PaperProps={{ sx: dialogPaperSx }}>
            <DialogTitle>{ask?.qty === 0 ? 'Удалить позицию?' : 'Уменьшить количество?'}</DialogTitle>
            {line && (
                <DialogContent>
                    <Typography sx={{ color: '#ccc' }}>
                        «{line.titleRu}{line.cap ? ` ${line.cap}` : ''}» уже отправлено на {where} ({line.sentQty} шт).
                        Отменяется: {removed} шт.
                    </Typography>
                </DialogContent>
            )}
            <DialogActions sx={{ flexWrap: 'wrap', gap: 1 }}>
                <Button onClick={onClose} sx={{ color: '#aaa' }}>Назад</Button>
                <Button onClick={() => onChoose(false)} sx={{ color: '#fff' }}>Без отмены</Button>
                <Button onClick={() => onChoose(true)} variant="contained" sx={primaryBtnSx}>
                    Отправить отмену на {where}
                </Button>
            </DialogActions>
        </Dialog>
    );
};

const TableOrder = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const [table, setTable] = useState(null);
    const [loadError, setLoadError] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [menu, setMenu] = useState(null);
    const [menuError, setMenuError] = useState('');
    const [addOpen, setAddOpen] = useState(false);
    const [renameValue, setRenameValue] = useState(null); // null — dialog closed
    const [confirm, setConfirm] = useState(null);
    const [snack, setSnack] = useState(null);
    const [cancelAsk, setCancelAsk] = useState(null); // { line, qty } — qty 0 means removal
    const [splitOpen, setSplitOpen] = useState(false);
    const [waiterOpen, setWaiterOpen] = useState(false);
    const requestSeq = useRef(0);

    const load = useCallback(() => {
        const seq = ++requestSeq.current;
        ordersApi.get(id)
            .then(t => { if (seq === requestSeq.current) setTable(t); })
            .catch(err => setLoadError(err.message));
    }, [id]);

    useEffect(() => {
        setTable(null); // a different table (e.g. after opening the new bill)
        setLoadError('');
        load();
        window.addEventListener('focus', load);
        return () => window.removeEventListener('focus', load);
    }, [load]);

    useEffect(() => {
        fetchMenu().then(setMenu).catch(err => setMenuError(err.message));
    }, []);

    // Run a request and show its result. Only the response to the latest
    // request is applied, so fast +/- clicks do not roll the state back.
    const run = async (fn, { lock = true } = {}) => {
        const seq = ++requestSeq.current;
        if (lock) setBusy(true);
        setError('');
        try {
            const result = await fn();
            const next = result?.table || result;
            if (seq === requestSeq.current && next?._id) setTable(next);
            return result;
        } catch (err) {
            setError(err.message);
            load();
            return null;
        } finally {
            if (lock) setBusy(false);
        }
    };

    if (loadError) {
        return (
            <Box>
                <Alert severity="error" sx={{ mb: 2 }}>{loadError}</Alert>
                <Button onClick={() => navigate('/orders')} startIcon={<ArrowBackIcon />} sx={{ color: '#fff' }}>
                    К столам
                </Button>
            </Box>
        );
    }
    if (!table) return <Box sx={{ textAlign: 'center', py: 6 }}><CircularProgress sx={{ color: '#e53935' }} /></Box>;

    const closed = table.status === 'closed';
    const total = tableTotal(table);
    const pendingKitchen = pendingCount(table, 'kitchen');
    const pendingBar = pendingCount(table, 'bar');

    const addItem = async (payload) => {
        setTable(await ordersApi.addItem(id, payload));
    };

    const changeQty = (line, qty) => {
        // Going below the sent quantity — ask whether to send a cancellation.
        // "Не отправлять" lines were never printed: the server just corrects the day sales.
        if (line.station && !line.noSend && qty < line.sentQty) {
            setCancelAsk({ line, qty });
            return;
        }
        setTable(t => ({ ...t, items: t.items.map(l => (l._id === line._id ? { ...l, qty } : l)) }));
        run(() => ordersApi.updateItem(id, line._id, { qty }), { lock: false });
    };

    const removeLine = (line) => {
        if (line.station && !line.noSend && line.sentQty > 0) setCancelAsk({ line, qty: 0 });
        else run(() => ordersApi.removeItem(id, line._id));
    };

    const confirmCancel = async (sendCancel) => {
        const { line, qty } = cancelAsk;
        setCancelAsk(null);
        const ok = await run(() => (qty === 0
            ? ordersApi.removeItem(id, line._id, sendCancel)
            : ordersApi.updateItem(id, line._id, { qty, cancelSent: sendCancel })));
        if (ok && sendCancel) setSnack({ text: `${STATION_LABEL[line.station]}: отмена отправлена на принтер` });
    };

    const split = async (name, items) => {
        const result = await ordersApi.split(id, name, items); // the split dialog shows the error
        setTable(result.table);
        setSplitOpen(false);
        setSnack({
            text: `Перенесено в счёт «${result.target.name}»`,
            action: { label: 'Открыть', onClick: () => navigate(`/orders/${result.target._id}`) },
        });
    };

    const send = async (station) => {
        const result = await run(() => ordersApi.send(id, station));
        if (result?.ticketId) {
            const ticket = result.table.tickets.find(tk => tk._id === result.ticketId);
            setSnack({ text: `${STATION_LABEL[station]}: заказ №${ticket.number} отправлен на принтер` });
        }
    };

    const closeTable = async () => {
        const result = await run(() => ordersApi.close(id, table.lang));
        // Closing does not print; the bill is printed with «Печать счёта»
        if (result) setSnack({ text: `Счёт выставлен: ${money(result.total)}. Чтобы напечатать — «Печать счёта»` });
    };

    const reprintBill = async () => {
        const ok = await run(() => ordersApi.printBill(id), { lock: false });
        if (ok) setSnack({ text: 'Счёт отправлен на принтер' });
    };

    const reprintTicket = async (tk) => {
        const ok = await run(() => ordersApi.printTicket(id, tk._id), { lock: false });
        if (ok) setSnack({ text: `${STATION_LABEL[tk.station]}: заказ №${tk.number} отправлен на принтер ещё раз` });
    };

    const changeLang = (lang) => run(() => ordersApi.update(id, { lang }));

    const changeWaiter = async (waiter) => {
        setWaiterOpen(false);
        const ok = await run(() => ordersApi.update(id, { waiter }));
        if (ok) setSnack({ text: waiter ? `Стол передан: ${waiter}` : 'Стол без официанта' });
    };

    const rename = async () => {
        const name = renameValue.trim();
        if (!name) return;
        const result = await run(() => ordersApi.update(id, { name }));
        if (result) setRenameValue(null);
    };

    const deleteTable = () => setConfirm({
        title: `Удалить стол «${table.name}»?`,
        text: closed
            ? 'Счёт оплачен — стол, заказ и файл счёта будут удалены.'
            : 'Счёт ещё не выставлен. Стол и весь заказ будут удалены без возможности восстановления, '
              + 'а отправленное на кухню и бар не войдёт в продажи за день.',
        confirmLabel: 'Удалить стол',
        onConfirm: async () => {
            setConfirm(null);
            const ok = await run(() => ordersApi.remove(id));
            if (ok) navigate('/orders');
        },
    });

    const reopen = () => setConfirm({
        title: 'Открыть стол снова?',
        text: 'Выставленный счёт будет удалён, заказ снова можно будет менять.',
        confirmLabel: 'Открыть',
        onConfirm: () => { setConfirm(null); run(() => ordersApi.reopen(id)); },
    });

    return (
        <Box sx={{ pb: 4 }}>
            {/* Header */}
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2, flexWrap: 'wrap' }}>
                <IconButton onClick={() => navigate('/orders')} sx={{ color: '#fff' }} aria-label="К столам">
                    <ArrowBackIcon />
                </IconButton>
                <Typography variant="h5" sx={{ fontWeight: 'bold', wordBreak: 'break-word' }}>
                    Стол {table.name}
                </Typography>
                <IconButton size="small" onClick={() => setRenameValue(table.name)} sx={{ color: '#aaa' }} aria-label="Переименовать">
                    <EditIcon fontSize="small" />
                </IconButton>
                <Chip
                    size="small" icon={<PersonIcon />} onClick={() => setWaiterOpen(true)}
                    label={table.waiter || 'официант?'} title="Официант стола — нажмите, чтобы передать"
                    sx={{ color: table.waiter ? '#fff' : '#aaa', backgroundColor: '#333', '& .MuiChip-icon': { color: '#aaa' } }}
                />
                {closed && <Chip label="Счёт выставлен" color="success" size="small" />}
                <Box sx={{ flexGrow: 1 }} />
                <IconButton onClick={deleteTable} sx={{ color: '#e57373' }} aria-label="Удалить стол" disabled={busy}>
                    <DeleteIcon />
                </IconButton>
            </Box>

            {error && <Alert severity="error" onClose={() => setError('')} sx={{ mb: 2 }}>{error}</Alert>}

            {/* Order lines */}
            <Box sx={{ ...cardSx, mb: 2 }}>
                {table.items.length === 0 && (
                    <Typography sx={{ color: '#888', p: 2 }}>Заказ пуст</Typography>
                )}
                {table.items.map((line, idx) => (
                    <Box key={line._id}>
                        {idx > 0 && <Divider sx={{ borderColor: '#333' }} />}
                        {/* Compact row: title with small badges on the left, stepper, total and delete on the right */}
                        <Box sx={{ px: 1.25, py: 0.5, display: 'flex', alignItems: 'center', gap: 1 }}>
                            <Box sx={{ flex: 1, minWidth: 0 }}>
                                <Typography component="div" sx={{ fontWeight: 'bold', fontSize: '0.95rem', lineHeight: 1.3 }}>
                                    {line.titleRu}{line.cap && <span style={{ color: '#aaa', fontWeight: 'normal' }}> {line.cap}</span>}
                                    {line.ice && <Chip size="small" label="ЛЁД" sx={{ ...tinyChipSx, ml: 0.5, backgroundColor: '#1565c0' }} />}
                                    {line.noSend ? (
                                        <Chip
                                            size="small" title="Отдано без отправки на кухню/бар, входит в продажи"
                                            label={`${STATION_SHORT[line.station]}: без отправки`}
                                            sx={{ ...tinyChipSx, ml: 0.5, backgroundColor: '#455a64' }}
                                        />
                                    ) : line.station && (
                                        <Chip
                                            size="small"
                                            title={line.sentQty >= line.qty ? 'Отправлено' : 'Не отправлено'}
                                            label={line.sentQty >= line.qty
                                                ? `${STATION_SHORT[line.station]} ✓`
                                                : `${STATION_SHORT[line.station]}: ${line.qty - line.sentQty}`}
                                            sx={{ ...tinyChipSx, ml: 0.5, backgroundColor: line.sentQty >= line.qty ? '#2e7d32' : '#5d4037' }}
                                        />
                                    )}
                                    {line.sectionType === 'custom' && (
                                        <Chip size="small" label="не из меню"
                                              sx={{ ...tinyChipSx, ml: 0.5, backgroundColor: '#424242', display: { xs: 'none', sm: 'inline-flex' } }} />
                                    )}
                                </Typography>
                                {line.comment && (
                                    <Typography sx={{ color: '#ccc', fontStyle: 'italic', fontSize: '0.8rem', lineHeight: 1.25 }}>
                                        {line.comment}
                                    </Typography>
                                )}
                            </Box>
                            <QtyStepper size="small" value={line.qty} disabled={closed} onChange={qty => changeQty(line, qty)} />
                            <Box sx={{ textAlign: 'right', minWidth: 52 }}>
                                <Typography sx={{ fontWeight: 'bold', fontSize: '0.95rem', whiteSpace: 'nowrap' }}>{money(lineTotal(line))}</Typography>
                                <Typography sx={{ color: '#888', fontSize: '0.7rem', whiteSpace: 'nowrap' }}>
                                    {money(line.price)} / шт
                                </Typography>
                            </Box>
                            <IconButton size="small" sx={{ color: '#e57373', p: 0.5 }} disabled={closed || busy}
                                        onClick={() => removeLine(line)} aria-label="Удалить позицию">
                                <DeleteIcon fontSize="small" />
                            </IconButton>
                        </Box>
                    </Box>
                ))}
                <Divider sx={{ borderColor: '#3a3a3a' }} />
                <Box sx={{ p: 1.5, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Typography variant="h6">Итого</Typography>
                    <Typography variant="h6" sx={{ fontWeight: 'bold' }}>{money(total)}</Typography>
                </Box>
            </Box>

            {/* Actions: stick to the bottom of the screen so they stay visible with a long order */}
            {!closed && (
                <Box sx={{
                    display: 'grid', gridTemplateColumns: { xs: 'repeat(2, 1fr)', sm: 'repeat(4, 1fr)' }, gap: 0, mb: 2,
                    position: 'sticky', bottom: 0, zIndex: 2, backgroundColor: '#1a1a1a',
                    pt: 1, pb: 'calc(8px + env(safe-area-inset-bottom))',
                }}>
                    <Button variant="contained" startIcon={<AddIcon />} sx={{ ...primaryBtnSx, gridColumn: '1 / -1', py: 1.25 }}
                            onClick={() => setAddOpen(true)} disabled={busy}>
                        Добавить позицию
                    </Button>
                    <Button variant="outlined" startIcon={<RestaurantIcon />} disabled={busy || pendingKitchen === 0}
                            onClick={() => send('kitchen')} sx={{ color: '#fff', borderColor: '#666' }}>
                        На кухню{pendingKitchen ? ` (${pendingKitchen})` : ''}
                    </Button>
                    <Button variant="outlined" startIcon={<LocalBarIcon />} disabled={busy || pendingBar === 0}
                            onClick={() => send('bar')} sx={{ color: '#fff', borderColor: '#666' }}>
                        На бар{pendingBar ? ` (${pendingBar})` : ''}
                    </Button>
                    <Button variant="outlined" startIcon={<CallSplitIcon />} disabled={busy || table.items.length === 0}
                            onClick={() => setSplitOpen(true)} sx={{ color: '#fff', borderColor: '#666' }}>
                        Разделить счёт
                    </Button>
                    <Button variant="contained" color="success" startIcon={<ReceiptIcon />}
                            disabled={busy || table.items.length === 0} onClick={closeTable}>
                        Закрыть стол
                    </Button>
                </Box>
            )}

            {/* Bill */}
            <Box sx={{ ...cardSx, p: 1.5, mb: 2, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.5 }}>
                <Typography>Язык счёта</Typography>
                <Select size="small" value={table.lang} onChange={e => changeLang(e.target.value)} sx={selectSx} disabled={busy}
                        MenuProps={{ PaperProps: { sx: { backgroundColor: '#2a2a2a', color: '#fff' } } }}>
                    {LANGS.map(l => <MenuItem key={l.value} value={l.value}>{l.label}</MenuItem>)}
                </Select>
                {closed && (
                    <>
                        <Box sx={{ flexGrow: 1 }} />
                        <Button variant="contained" startIcon={<PrintIcon />} sx={primaryBtnSx} onClick={reprintBill}>
                            Печать счёта
                        </Button>
                        <Button startIcon={<OpenInNewIcon />} onClick={() => openPrint(billUrl(id))} sx={{ color: '#aaa' }}
                                title="Открыть счёт в браузере (если принтер недоступен)">
                            Открыть
                        </Button>
                        <Button startIcon={<LockOpenIcon />} onClick={reopen} disabled={busy} sx={{ color: '#aaa' }}>
                            Открыть снова
                        </Button>
                        <Button variant="outlined" color="error" startIcon={<DeleteIcon />} onClick={deleteTable} disabled={busy}>
                            Оплачено — удалить
                        </Button>
                    </>
                )}
            </Box>

            {/* Kitchen / bar ticket history */}
            {table.tickets.length > 0 && (
                <Box sx={{ ...cardSx, p: 1.5 }}>
                    <Typography variant="subtitle1" sx={{ mb: 1, fontWeight: 'bold' }}>Отправленные заказы</Typography>
                    {[...table.tickets].reverse().map(tk => (
                        <Box key={tk._id} sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, py: 0.75, borderTop: '1px solid #333' }}>
                            <Box sx={{ flexGrow: 1 }}>
                                <Typography variant="body2" sx={{ color: '#aaa' }}>
                                    {tk.cancel && <b style={{ color: '#ff5252' }}>{tk.silent ? 'УБРАНО' : 'ОТМЕНА'} · </b>}
                                    {STATION_LABEL[tk.station]} · {tk.silent ? 'без отправки' : `№${tk.number}`} · {formatTime(tk.createdAt)}
                                    {tk.done && !tk.silent && ' · готово'}
                                </Typography>
                                <Typography variant="body2" sx={tk.cancel ? { color: '#ff8a80' } : undefined}>
                                    {tk.items.map(i => `${i.title}${i.cap ? ` ${i.cap}` : ''}${i.ice ? ' +лёд' : ''} ${tk.cancel ? '−' : '×'} ${i.qty}`).join(', ')}
                                </Typography>
                            </Box>
                            {/* Silent records of "Не отправлять" lines have nothing to print */}
                            {!tk.silent && (
                                <IconButton size="small" sx={{ color: '#aaa' }} aria-label="Напечатать ещё раз" title="Напечатать ещё раз"
                                            onClick={() => reprintTicket(tk)}>
                                    <PrintIcon fontSize="small" />
                                </IconButton>
                            )}
                        </Box>
                    ))}
                </Box>
            )}

            <AddItemDialog open={addOpen} onClose={() => setAddOpen(false)} menu={menu} menuError={menuError} onAdd={addItem} />

            <Dialog open={renameValue !== null} onClose={() => setRenameValue(null)} PaperProps={{ sx: dialogPaperSx }}>
                <DialogTitle>Название стола</DialogTitle>
                <DialogContent>
                    <TextField autoFocus fullWidth value={renameValue || ''} sx={{ ...fieldSx, mt: 1 }}
                               inputProps={{ maxLength: 60 }}
                               onChange={e => setRenameValue(e.target.value)}
                               onKeyDown={e => e.key === 'Enter' && rename()} />
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setRenameValue(null)} sx={{ color: '#aaa' }}>Отмена</Button>
                    <Button onClick={rename} variant="contained" sx={primaryBtnSx} disabled={!renameValue?.trim() || busy}>
                        Сохранить
                    </Button>
                </DialogActions>
            </Dialog>

            <ConfirmDialog open={Boolean(confirm)} {...confirm} onClose={() => setConfirm(null)} />

            <CancelDialog ask={cancelAsk} onClose={() => setCancelAsk(null)} onChoose={confirmCancel} />
            <WaiterDialog open={waiterOpen} current={table.waiter || ''} onClose={() => setWaiterOpen(false)} onChoose={changeWaiter} />

            {splitOpen && (
                <SplitDialog open={splitOpen} onClose={() => setSplitOpen(false)} table={table} onSplit={split} />
            )}

            <Snackbar
                anchorOrigin={{ vertical: 'top', horizontal: 'center' }} // the bottom is taken by the action buttons
                open={Boolean(snack)} autoHideDuration={8000} onClose={() => setSnack(null)}
                message={snack?.text}
                action={snack?.action && (
                    <Button sx={{ color: '#ff8a80' }} onClick={() => { setSnack(null); snack.action.onClick(); }}>
                        {snack.action.label}
                    </Button>
                )}
            />
        </Box>
    );
};

export default TableOrder;
