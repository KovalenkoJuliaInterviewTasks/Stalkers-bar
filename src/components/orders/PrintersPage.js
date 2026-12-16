import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
    Alert, Autocomplete, Box, Button, Checkbox, Chip, CircularProgress, Dialog, DialogActions, DialogContent,
    DialogTitle, FormControlLabel, IconButton, MenuItem, Switch, TextField, ToggleButton, ToggleButtonGroup, Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import PrintIcon from '@mui/icons-material/Print';
import MenuPdfButton from './MenuPdfButton';

const API = `${process.env.REACT_APP_API_URL || ''}/api/print`;
const REFRESH_MS = 5000;

const ROLES = [
    { value: 'kitchen', label: 'Кухня' },
    { value: 'bar', label: 'Бар' },
    { value: 'bills', label: 'Счета' },
];
const ROLE_LABEL = Object.fromEntries(ROLES.map(r => [r.value, r.label]));

const CONNECTIONS = [
    { value: 'tcp', label: 'Сетевой принтер (IP-адрес)' },
    { value: 'windows-share', label: 'USB / Bluetooth — Windows (общий доступ)' },
    { value: 'cups', label: 'USB / Bluetooth — Mac / Linux' },
    { value: 'file', label: 'Проверка без принтера (в папку)' },
];

const EMPTY = {
    name: '', computer: '', enabled: true, roles: [], paper: '80', cut: true,
    connection: { type: 'tcp', host: '', port: 9100, share: '', queue: '', dir: './printed' },
};

const request = async (path, method = 'GET', body) => {
    const res = await fetch(`${API}${path}`, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Ошибка ${res.status}`);
    return data;
};

const formatTime = (d) => new Date(d).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

const connectionText = (c = {}) => ({
    tcp: `IP ${c.host}:${c.port || 9100}`,
    'windows-share': `Windows: ${c.host ? `\\\\${c.host}\\` : ''}${c.share}`,
    cups: `Mac / Linux: ${c.queue}`,
    file: `в папку ${c.dir}`,
}[c.type] || '—');

const boxSx = { backgroundColor: '#242424', border: '1px solid #3a3a3a', borderRadius: 2 };
const redBtnSx = { backgroundColor: '#e53935', '&:hover': { backgroundColor: '#c62828' } };
const dialogPaperSx = { backgroundColor: '#1f1f1f', color: '#fff' };
const fieldSx = {
    '& .MuiInputBase-root': { color: '#fff' },
    '& .MuiInputLabel-root': { color: '#aaa' },
    '& .MuiOutlinedInput-notchedOutline': { borderColor: '#555' },
    '& .MuiSvgIcon-root': { color: '#aaa' },
    '& .MuiFormHelperText-root': { color: '#888' },
};
const toggleSx = {
    flexWrap: 'wrap',
    '& .MuiToggleButton-root': { color: '#aaa', borderColor: '#555', px: 1.5, py: 0.5, textTransform: 'none' },
    '& .MuiToggleButton-root.Mui-selected': { color: '#fff', backgroundColor: '#e53935' },
    '& .MuiToggleButton-root.Mui-selected:hover': { backgroundColor: '#c62828' },
};
const checkSx = { color: '#aaa', '&.Mui-checked': { color: '#e53935' } };

// Live state of a printer as a coloured chip
const StatusChip = ({ p }) => {
    if (!p.enabled) return <Chip size="small" label="Выключен" sx={{ backgroundColor: '#424242', color: '#ccc' }} />;
    if (p.online) return <Chip size="small" label="На связи" sx={{ backgroundColor: '#2e7d32', color: '#fff' }} />;
    return <Chip size="small" label={p.lastSeen ? `Не на связи с ${formatTime(p.lastSeen)}` : 'Не на связи'}
                 sx={{ backgroundColor: '#c62828', color: '#fff' }} />;
};

const TestResult = ({ test }) => {
    if (!test) return null;
    const text = {
        pending: 'Пробный чек ждёт печати…',
        printing: 'Пробный чек печатается…',
        done: `Пробный чек напечатан (${formatTime(test.queuedAt)})`,
        error: `Пробный чек не напечатан: ${test.error || 'ошибка'}`,
        expired: 'Пробный чек не напечатан: программа печати не ответила за 30 минут',
        cancelled: null,
    }[test.status];
    if (!text) return null;
    const color = test.status === 'done' ? '#81c784' : test.status === 'error' || test.status === 'expired' ? '#ff8a80' : '#aaa';
    return <Typography variant="body2" sx={{ color }}>{text}</Typography>;
};

// Add / edit form
const PrinterDialog = ({ open, initial, computers, onClose, onSaved }) => {
    const [form, setForm] = useState(EMPTY);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    // The page refreshes every 5 s and passes a new computers array each time, so the
    // list is read through a ref: the form must be filled only when the dialog opens,
    // otherwise every refresh wiped what the user had typed.
    const computersRef = useRef(computers);
    computersRef.current = computers;

    useEffect(() => {
        if (!open) return;
        const list = computersRef.current;
        const base = initial || { ...EMPTY, computer: list.length === 1 ? list[0] : '' };
        setForm({ ...EMPTY, ...base, connection: { ...EMPTY.connection, ...(base.connection || {}) } });
        setError('');
    }, [open, initial]);

    const set = (patch) => setForm(f => ({ ...f, ...patch }));
    const setConn = (patch) => setForm(f => ({ ...f, connection: { ...f.connection, ...patch } }));
    const c = form.connection;

    const save = async () => {
        setBusy(true);
        setError('');
        try {
            if (initial?._id) await request(`/printers/${initial._id}`, 'PUT', form);
            else await request('/printers', 'POST', form);
            onSaved();
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    };

    return (
        <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" PaperProps={{ sx: dialogPaperSx }}>
            <DialogTitle>{initial?._id ? 'Изменить принтер' : 'Новый принтер'}</DialogTitle>
            <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '8px !important' }}>
                {error && <Alert severity="error">{error}</Alert>}
                <TextField size="small" label="Название" placeholder="Бар, Кухня" value={form.name}
                           onChange={e => set({ name: e.target.value })} inputProps={{ maxLength: 40 }} sx={fieldSx} />
                <Autocomplete
                    freeSolo options={computers} value={form.computer}
                    onInputChange={(e, v) => set({ computer: v })}
                    renderInput={(params) => (
                        <TextField {...params} size="small" label="Компьютер с программой печати"
                                   helperText="Имя из поля computer в config.json на этом компьютере" sx={fieldSx} />
                    )}
                />

                <Box>
                    <Typography variant="body2" sx={{ color: '#aaa', mb: 0.5 }}>Что печатает</Typography>
                    <ToggleButtonGroup size="small" value={form.roles} onChange={(e, v) => set({ roles: v })} sx={toggleSx}>
                        {ROLES.map(r => <ToggleButton key={r.value} value={r.value}>{r.label}</ToggleButton>)}
                    </ToggleButtonGroup>
                </Box>

                <TextField select size="small" label="Подключение" value={c.type}
                           onChange={e => setConn({ type: e.target.value })} sx={fieldSx}
                           SelectProps={{ MenuProps: { PaperProps: { sx: { backgroundColor: '#2a2a2a', color: '#fff' } } } }}>
                    {CONNECTIONS.map(o => <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>)}
                </TextField>
                {c.type === 'tcp' && (
                    <Box sx={{ display: 'flex', gap: 1 }}>
                        <TextField size="small" label="IP-адрес" placeholder="192.168.1.50" value={c.host || ''}
                                   onChange={e => setConn({ host: e.target.value })} sx={{ ...fieldSx, flex: 1 }}
                                   helperText="Принтер печатает его на тестовой странице" />
                        <TextField size="small" label="Порт" type="number" value={c.port ?? 9100}
                                   onChange={e => setConn({ port: e.target.value })} sx={{ ...fieldSx, width: 100 }} />
                    </Box>
                )}
                {c.type === 'windows-share' && (
                    <TextField size="small" label="Сетевое имя принтера" placeholder="POS80BAR" value={c.share || ''}
                               onChange={e => setConn({ share: e.target.value })} sx={fieldSx}
                               helperText="Свойства принтера → Доступ → «Общий доступ», имя без пробелов" />
                )}
                {c.type === 'cups' && (
                    <TextField size="small" label="Имя принтера в системе" placeholder="POS80_bar" value={c.queue || ''}
                               onChange={e => setConn({ queue: e.target.value })} sx={fieldSx}
                               helperText="Команда lpstat -p в терминале покажет имена" />
                )}
                {c.type === 'file' && (
                    <TextField size="small" label="Папка" value={c.dir || ''}
                               onChange={e => setConn({ dir: e.target.value })} sx={fieldSx}
                               helperText="Чеки сохраняются картинками в эту папку на компьютере" />
                )}

                <Box sx={{ display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap' }}>
                    <ToggleButtonGroup size="small" exclusive value={form.paper} onChange={(e, v) => v && set({ paper: v })} sx={toggleSx}>
                        <ToggleButton value="58">58 мм</ToggleButton>
                        <ToggleButton value="80">80 мм</ToggleButton>
                    </ToggleButtonGroup>
                    <FormControlLabel label="Отрезать ленту"
                                      control={<Checkbox checked={form.cut} onChange={e => set({ cut: e.target.checked })} sx={checkSx} />} />
                    <FormControlLabel label="Включён"
                                      control={<Checkbox checked={form.enabled} onChange={e => set({ enabled: e.target.checked })} sx={checkSx} />} />
                </Box>
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose} sx={{ color: '#aaa' }}>Отмена</Button>
                <Button onClick={save} variant="contained" disabled={busy} sx={redBtnSx}>Сохранить</Button>
            </DialogActions>
        </Dialog>
    );
};

const PrintersPage = () => {
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [editing, setEditing] = useState(null); // null — closed, {} — new, printer — edit
    const [deleting, setDeleting] = useState(null);

    const load = useCallback(() => {
        request('/printers').then(d => { setData(d); }).catch(err => setError(err.message));
    }, []);

    useEffect(() => {
        load();
        const timer = setInterval(load, REFRESH_MS);
        return () => clearInterval(timer);
    }, [load]);

    const act = async (fn) => {
        setError('');
        try {
            await fn();
        } catch (err) {
            setError(err.message);
        } finally {
            load();
        }
    };

    if (!data && !error) return <Box sx={{ textAlign: 'center', py: 6 }}><CircularProgress sx={{ color: '#e53935' }} /></Box>;

    const printers = data?.printers || [];
    const computers = data?.computers || [];
    const computerNames = [...new Set([...computers.map(c => c.name), ...printers.map(p => p.computer)])];

    return (
        <Box sx={{ maxWidth: 900 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2, mb: 2, flexWrap: 'wrap' }}>
                <Typography variant="h6" sx={{ fontWeight: 'bold' }}>Принтеры</Typography>
                <Button variant="contained" startIcon={<AddIcon />} onClick={() => setEditing({})} sx={redBtnSx}>
                    Добавить принтер
                </Button>
            </Box>

            {error && <Alert severity="error" onClose={() => setError('')} sx={{ mb: 2 }}>{error}</Alert>}
            {data && !data.tokenConfigured && (
                <Alert severity="warning" sx={{ mb: 2 }}>
                    На сервере не задан PRINT_AGENT_TOKEN — программа печати не сможет подключиться.
                </Alert>
            )}

            {/* Menu as an A4 PDF, printed from any computer (not through the print program) */}
            <Box sx={{ ...boxSx, p: 2, mb: 2 }}>
                <Typography sx={{ fontWeight: 'bold', mb: 0.5 }}>Меню для печати (A4)</Typography>
                <Typography variant="body2" sx={{ color: '#aaa', mb: 1.5 }}>
                    Файл собирается из текущего меню в момент скачивания. Выберите язык и распечатайте PDF.
                </Typography>
                <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap' }}>
                    <MenuPdfButton variant="design" label="Меню с оформлением" />
                    <MenuPdfButton variant="plain" label="Меню таблицей (для персонала)" />
                </Box>
            </Box>

            {/* Computers running the print program */}
            <Box sx={{ ...boxSx, p: 2, mb: 2 }}>
                <Typography sx={{ fontWeight: 'bold', mb: 1 }}>Компьютеры с программой печати</Typography>
                {computers.length === 0 ? (
                    <Typography variant="body2" sx={{ color: '#aaa' }}>
                        Программа печати пока не подключалась (с последнего перезапуска сервера).
                    </Typography>
                ) : (
                    <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                        {computers.map(c => (
                            <Chip key={c.name}
                                  label={c.online ? `${c.name} — на связи` : `${c.name} — не на связи с ${formatTime(c.lastSeen)}`}
                                  sx={{ backgroundColor: c.online ? '#2e7d32' : '#c62828', color: '#fff' }} />
                        ))}
                    </Box>
                )}
            </Box>

            {/* Who prints what */}
            <Box sx={{ ...boxSx, p: 2, mb: 2, display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                {ROLES.map(r => {
                    const by = printers.filter(p => p.enabled && p.roles.includes(r.value));
                    return (
                        <Typography key={r.value} sx={{ color: by.length ? '#fff' : '#ff8a80' }}>
                            <b>{r.label}</b> → {by.length ? by.map(p => p.name).join(', ') : 'никто не печатает'}
                            {by.length > 1 && <Typography component="span" variant="body2" sx={{ color: '#aaa' }}>
                                {' '}(каждый чек напечатает один из них)
                            </Typography>}
                        </Typography>
                    );
                })}
            </Box>

            {printers.length === 0 && (
                <Typography sx={{ color: '#888', py: 2 }}>Принтеров пока нет. Нажмите «Добавить принтер».</Typography>
            )}

            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 2 }}>
                {printers.map(p => (
                    <Box key={p._id} sx={{ ...boxSx, p: 2, display: 'flex', flexDirection: 'column', gap: 1, opacity: p.enabled ? 1 : 0.7 }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                            <Typography sx={{ fontWeight: 'bold', fontSize: '1.2rem', mr: 'auto' }}>{p.name}</Typography>
                            <StatusChip p={p} />
                            <Switch checked={p.enabled} title={p.enabled ? 'Выключить' : 'Включить'}
                                    onChange={e => act(() => request(`/printers/${p._id}`, 'PATCH', { enabled: e.target.checked }))}
                                    sx={{ '& .Mui-checked': { color: '#e53935 !important' }, '& .Mui-checked + .MuiSwitch-track': { backgroundColor: '#e53935 !important' } }} />
                        </Box>
                        <Typography variant="body2" sx={{ color: '#aaa' }}>
                            {p.computer} · {connectionText(p.connection)} · {p.paper} мм
                        </Typography>

                        {/* Quick role switch: e.g. send the kitchen to this printer while the other one is broken */}
                        <ToggleButtonGroup size="small" value={p.roles} sx={toggleSx}
                                           onChange={(e, roles) => act(() => request(`/printers/${p._id}`, 'PATCH', { roles }))}>
                            {ROLES.map(r => <ToggleButton key={r.value} value={r.value}>{r.label}</ToggleButton>)}
                        </ToggleButtonGroup>

                        {/* The latest print error, unless it is the same one the test result already shows */}
                        {p.lastError && (!p.lastOkAt || new Date(p.lastErrorAt) > new Date(p.lastOkAt))
                            && !(p.lastTest?.status === 'error' && p.lastTest.error === p.lastError) && (
                            <Typography variant="body2" sx={{ color: '#ff8a80' }}>
                                Ошибка {formatTime(p.lastErrorAt)}: {p.lastError}
                            </Typography>
                        )}
                        <TestResult test={p.lastTest} />

                        <Box sx={{ display: 'flex', gap: 1, mt: 'auto', pt: 0.5 }}>
                            <Button size="small" variant="outlined" startIcon={<PrintIcon />} disabled={!p.enabled}
                                    onClick={() => act(() => request(`/printers/${p._id}/test`, 'POST'))}
                                    sx={{ color: '#ccc', borderColor: '#555' }}>
                                Пробная печать
                            </Button>
                            <Box sx={{ flex: 1 }} />
                            <IconButton aria-label="Изменить" title="Изменить" onClick={() => setEditing(p)} sx={{ color: '#aaa' }}>
                                <EditIcon />
                            </IconButton>
                            <IconButton aria-label="Удалить" title="Удалить" onClick={() => setDeleting(p)} sx={{ color: '#aaa' }}>
                                <DeleteIcon />
                            </IconButton>
                        </Box>
                    </Box>
                ))}
            </Box>

            <PrinterDialog
                open={editing !== null} initial={editing?._id ? editing : null} computers={computerNames}
                onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }}
            />

            <Dialog open={Boolean(deleting)} onClose={() => setDeleting(null)} PaperProps={{ sx: dialogPaperSx }}>
                <DialogTitle>Удалить принтер «{deleting?.name}»?</DialogTitle>
                <DialogContent>
                    <Typography sx={{ color: '#ccc' }}>
                        {deleting?.roles.length
                            ? `Он печатает: ${deleting.roles.map(r => ROLE_LABEL[r].toLowerCase()).join(', ')}. Назначьте эти чеки другому принтеру, иначе они не будут печататься.`
                            : 'Программа печати перестанет к нему обращаться.'}
                    </Typography>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setDeleting(null)} sx={{ color: '#aaa' }}>Отмена</Button>
                    <Button variant="contained" sx={redBtnSx}
                            onClick={() => { const p = deleting; setDeleting(null); act(() => request(`/printers/${p._id}`, 'DELETE')); }}>
                        Удалить
                    </Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
};

export default PrintersPage;
