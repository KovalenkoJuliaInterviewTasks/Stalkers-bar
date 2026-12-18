import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, CircularProgress, IconButton, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import PrintIcon from '@mui/icons-material/Print';
import CheckIcon from '@mui/icons-material/Check';
import { ordersApi, printApi, fetchStationStats, getMyWaiter, money, plural } from './api';
import { cardSx, toggleSx } from './styles';

const REFRESH_MS = 10000;
const TITLE = { kitchen: 'Заказы на кухню', bar: 'Заказы на бар' };
const PRINTER = { kitchen: 'принтер кухни', bar: 'принтер бара' };

const minutesAgo = (date) => Math.max(0, Math.floor((Date.now() - new Date(date)) / 60000));

// Kitchen/bar screen: pending tickets of all tables, refreshed every 10 seconds.
const StationScreen = ({ station }) => {
    const [tickets, setTickets] = useState(null);
    const [error, setError] = useState('');
    const knownIds = useRef(null);
    const [freshIds, setFreshIds] = useState(new Set());
    const [stats, setStats] = useState(null);
    const [reportBusy, setReportBusy] = useState(false);
    const [notice, setNotice] = useState('');
    // The waiter chosen on this phone (tables list); "Мои" shows only tickets of their tables
    const [me] = useState(getMyWaiter);
    const [show, setShow] = useState(() => (getMyWaiter() ? 'mine' : 'all'));

    const load = useCallback(() => {
        // The counters are secondary: if they fail, the tickets are still shown
        fetchStationStats().then(s => setStats(s[station])).catch(() => {});
        ordersApi.tickets(station)
            .then(list => {
                // Highlight tickets that appeared since the previous refresh
                if (knownIds.current) {
                    setFreshIds(new Set(list.filter(t => !knownIds.current.has(t._id)).map(t => t._id)));
                }
                knownIds.current = new Set(list.map(t => t._id));
                setTickets(list);
                setError('');
            })
            .catch(err => setError(err.message));
    }, [station]);

    useEffect(() => {
        knownIds.current = null;
        setTickets(null);
        setStats(null);
        load();
        const timer = setInterval(load, REFRESH_MS);
        return () => clearInterval(timer);
    }, [load]);

    const reprint = async (ticket) => {
        try {
            await ordersApi.printTicket(ticket.tableId, ticket._id);
        } catch (err) {
            setError(err.message);
        }
    };

    const printReport = async () => {
        setReportBusy(true);
        try {
            await printApi.report(station);
            setNotice(`Продажи за день отправлены на ${PRINTER[station]}`);
            setTimeout(() => setNotice(''), 5000);
        } catch (err) {
            setError(err.message);
        } finally {
            setReportBusy(false);
        }
    };

    const markDone = async (ticket) => {
        setTickets(list => list.filter(t => t._id !== ticket._id));
        try {
            await ordersApi.setTicketDone(ticket.tableId, ticket._id, true);
        } catch (err) {
            setError(err.message);
            load();
        }
    };

    const visible = (tickets || []).filter(tk => show !== 'mine' || tk.waiter === me);

    return (
        <Box>
            <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1, mb: 2 }}>
                <Typography variant="h6" sx={{ flexGrow: 1 }}>{TITLE[station]}</Typography>
                <Button variant="outlined" size="small" startIcon={<PrintIcon />} onClick={printReport} disabled={reportBusy}
                        sx={{ color: '#fff', borderColor: '#666' }}>
                    Продажи за день
                </Button>
            </Box>
            {me && (
                <ToggleButtonGroup exclusive size="small" value={show} onChange={(e, v) => v && setShow(v)} sx={{ ...toggleSx, mb: 1.5 }}>
                    <ToggleButton value="mine">Мои</ToggleButton>
                    <ToggleButton value="all">Все</ToggleButton>
                </ToggleButtonGroup>
            )}
            {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
            {notice && <Alert severity="success" onClose={() => setNotice('')} sx={{ mb: 2 }}>{notice}</Alert>}
            {tickets === null ? (
                <Box sx={{ textAlign: 'center', py: 6 }}><CircularProgress sx={{ color: '#e53935' }} /></Box>
            ) : visible.length === 0 ? (
                <Typography sx={{ color: '#888', textAlign: 'center', py: 6 }}>
                    {tickets.length && show === 'mine' ? `У официанта ${me} новых заказов нет` : 'Новых заказов нет'}
                </Typography>
            ) : (
                <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 1.5 }}>
                    {visible.map(tk => (
                        <Box key={tk._id} sx={{
                            ...cardSx, p: 1.5, display: 'flex', flexDirection: 'column', gap: 1,
                            borderColor: freshIds.has(tk._id) ? '#e53935' : '#3a3a3a',
                            ...(tk.cancel && { backgroundColor: '#4a1010', border: '3px solid #ff5252' }),
                        }}>
                            {tk.cancel && (
                                <Typography sx={{ fontWeight: 900, fontSize: '1.5rem', letterSpacing: '.15em', textAlign: 'center', color: '#ff5252' }}>
                                    ОТМЕНА
                                </Typography>
                            )}
                            <Box sx={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 1 }}>
                                <Typography sx={{ fontWeight: 'bold', fontSize: '1.3rem', wordBreak: 'break-word' }}>
                                    Стол {tk.tableName}
                                    {tk.waiter && <Typography component="span" sx={{ color: '#aaa', fontWeight: 'normal', fontSize: '1rem' }}> · {tk.waiter}</Typography>}
                                </Typography>
                                <Typography variant="body2" sx={{ color: '#aaa', whiteSpace: 'nowrap' }}>
                                    №{tk.number} · {minutesAgo(tk.createdAt)} мин
                                </Typography>
                            </Box>
                            <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
                                {tk.items.map((i, idx) => (
                                    <li key={idx}>
                                        <Typography component="span" sx={{ fontWeight: 'bold' }}>{i.title}</Typography>
                                        {i.cap && <span> {i.cap}</span>}
                                        <Typography component="span" sx={{ fontWeight: 'bold', color: '#ff8a80' }}> {tk.cancel ? '−' : '×'} {i.qty}</Typography>
                                        {i.ice && <Typography variant="body2" sx={{ color: '#64b5f6' }}>+ ЛЁД</Typography>}
                                        {i.comment && <Typography variant="body2" sx={{ color: '#ccc', fontStyle: 'italic' }}>{i.comment}</Typography>}
                                    </li>
                                ))}
                            </Box>
                            <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 'auto' }}>
                                <IconButton sx={{ color: '#aaa' }} aria-label="Напечатать ещё раз" title="Напечатать ещё раз"
                                            onClick={() => reprint(tk)}>
                                    <PrintIcon />
                                </IconButton>
                                <Button variant="contained" color="success" startIcon={<CheckIcon />} onClick={() => markDone(tk)}>
                                    {tk.cancel ? 'Принято' : 'Готово'}
                                </Button>
                            </Box>
                        </Box>
                    ))}
                </Box>
            )}

            {/* Day counters, pinned to the bottom of the screen */}
            {stats && (
                <Box sx={{
                    position: 'sticky', bottom: 0, zIndex: 2, mt: 2,
                    backgroundColor: '#1a1a1a', borderTop: '1px solid #3a3a3a',
                    py: 1, pb: 'calc(8px + env(safe-area-inset-bottom))',
                    display: 'flex', flexWrap: 'wrap', columnGap: 1, rowGap: 0.25, justifyContent: 'center',
                }}>
                    <Typography sx={{ fontWeight: 'bold' }}>
                        Сегодня: {stats.tickets} {plural(stats.tickets, ['заказ', 'заказа', 'заказов'])} · {money(stats.sum)}
                    </Typography>
                    <Typography sx={{ color: '#aaa' }}>· в работе {visible.length}</Typography>
                </Box>
            )}
        </Box>
    );
};

export default StationScreen;
