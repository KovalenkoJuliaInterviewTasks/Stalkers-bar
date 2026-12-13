import React, { useEffect, useMemo, useState } from 'react';
import {
    Alert, Box, Button, CircularProgress, Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
    TableSortLabel, TextField, ToggleButton, ToggleButtonGroup, Typography,
} from '@mui/material';

const API_URL = process.env.REACT_APP_API_URL || '';

const money = (n) => `${(Math.round((n || 0) * 100) / 100).toLocaleString('ru-RU')} ₪`;
const formatDay = (d) => new Date(d).toLocaleDateString('ru-RU', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });

// Dates are handled as local "YYYY-MM-DD" strings, as in <input type="date">
const pad = (n) => String(n).padStart(2, '0');
const toInput = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromInput = (s) => {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d);
};
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

const PRESETS = [
    { label: '7 дней', range: (t) => [addDays(t, -6), t] },
    { label: '30 дней', range: (t) => [addDays(t, -29), t] },
    { label: 'Этот месяц', range: (t) => [new Date(t.getFullYear(), t.getMonth(), 1), t] },
    {
        label: 'Прошлый месяц',
        range: (t) => [new Date(t.getFullYear(), t.getMonth() - 1, 1), new Date(t.getFullYear(), t.getMonth(), 0)],
    },
];

const FILTERS = [
    { value: 'all', label: 'Все' },
    { value: 'bar', label: 'Бар' },
    { value: 'kitchen', label: 'Кухня' },
];

const cellSx = { color: '#fff', borderColor: '#333' };
const headSx = { ...cellSx, color: '#aaa', fontWeight: 'bold' };
const num = { textAlign: 'right', whiteSpace: 'nowrap' };
const boxSx = { backgroundColor: '#242424', border: '1px solid #3a3a3a', borderRadius: 2 };
const fieldSx = {
    '& .MuiInputBase-root': { color: '#fff' },
    '& .MuiInputLabel-root': { color: '#aaa' },
    '& .MuiOutlinedInput-notchedOutline': { borderColor: '#555' },
    '& input::-webkit-calendar-picker-indicator': { filter: 'invert(1)' },
};
const toggleSx = {
    '& .MuiToggleButton-root': { color: '#aaa', borderColor: '#555', px: 2 },
    '& .MuiToggleButton-root.Mui-selected': { color: '#fff', backgroundColor: '#e53935' },
    '& .MuiToggleButton-root.Mui-selected:hover': { backgroundColor: '#c62828' },
};

const Stat = ({ label, value }) => (
    <Box sx={{ minWidth: 110 }}>
        <Typography variant="body2" sx={{ color: '#aaa' }}>{label}</Typography>
        <Typography sx={{ fontSize: '1.4rem', fontWeight: 'bold' }}>{value}</Typography>
    </Box>
);

const getJson = async (path) => {
    const res = await fetch(`${API_URL}${path}`);
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || `Ошибка ${res.status}`);
    return body;
};

// Sales and units sold over a chosen period. A business day belongs to the date it started on.
const AdminAnalytics = () => {
    const today = new Date();
    const [from, setFrom] = useState(toInput(new Date(today.getFullYear(), today.getMonth(), 1)));
    const [to, setTo] = useState(toInput(today));
    const [filter, setFilter] = useState('all');
    const [sortBy, setSortBy] = useState('qty');
    const [days, setDays] = useState(null);
    const [items, setItems] = useState(null);
    const [error, setError] = useState('');

    const validPeriod = Boolean(from && to && from <= to);

    useEffect(() => {
        if (!validPeriod) return undefined;
        let cancelled = false;
        const qs = `from=${fromInput(from).toISOString()}&to=${addDays(fromInput(to), 1).toISOString()}`;
        setDays(null);
        setItems(null);
        setError('');
        Promise.all([getJson(`/api/sales/report?${qs}`), getJson(`/api/sales/items?${qs}`)])
            .then(([d, i]) => {
                if (cancelled) return;
                setDays(d);
                setItems(i);
            })
            .catch(err => !cancelled && setError(err.message));
        return () => { cancelled = true; };
    }, [from, to, validPeriod]);

    const applyPreset = (preset) => {
        const [a, b] = preset.range(new Date());
        setFrom(toInput(a));
        setTo(toInput(b));
    };

    // Days with paid bills only; the amount column follows the filter
    const salesDays = useMemo(() => (days || []).filter(d => d.bills > 0), [days]);
    const amountOf = (d) => (filter === 'all' ? d.total : d[filter]) || 0;
    const periodSum = salesDays.reduce((s, d) => s + amountOf(d), 0);
    const periodBills = salesDays.reduce((s, d) => s + d.bills, 0);

    const shownItems = useMemo(() => {
        const list = (items || []).filter(i => filter === 'all' || i.station === filter);
        return [...list].sort((a, b) => b[sortBy] - a[sortBy]);
    }, [items, filter, sortBy]);
    const unitsTotal = shownItems.reduce((s, i) => s + i.qty, 0);
    const unitsSum = shownItems.reduce((s, i) => s + i.sum, 0);

    const loading = validPeriod && !error && (days === null || items === null);

    return (
        <Box sx={{ mb: 4 }}>
            <Typography variant="h6" sx={{ fontWeight: 'bold', mb: 1 }}>Аналитика</Typography>

            {/* Period and filter */}
            <Box sx={{ ...boxSx, p: 2, mb: 2, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', alignItems: 'center' }}>
                    <TextField type="date" size="small" label="С" value={from} onChange={e => setFrom(e.target.value)}
                               InputLabelProps={{ shrink: true }} sx={fieldSx} />
                    <TextField type="date" size="small" label="По" value={to} onChange={e => setTo(e.target.value)}
                               InputLabelProps={{ shrink: true }} sx={fieldSx} />
                    <ToggleButtonGroup size="small" exclusive value={filter} onChange={(e, v) => v && setFilter(v)} sx={toggleSx}>
                        {FILTERS.map(f => <ToggleButton key={f.value} value={f.value}>{f.label}</ToggleButton>)}
                    </ToggleButtonGroup>
                </Box>
                <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                    {PRESETS.map(p => (
                        <Button key={p.label} size="small" variant="outlined" onClick={() => applyPreset(p)}
                                sx={{ color: '#ccc', borderColor: '#555' }}>
                            {p.label}
                        </Button>
                    ))}
                </Box>
                {!validPeriod && <Typography variant="body2" sx={{ color: '#ff8a80' }}>Дата «с» должна быть не позже даты «по».</Typography>}
            </Box>

            {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
            {loading && <Box sx={{ textAlign: 'center', py: 4 }}><CircularProgress sx={{ color: '#e53935' }} /></Box>}

            {validPeriod && !loading && !error && (
                <>
                    {/* 1. Sales over the period */}
                    <Typography sx={{ fontWeight: 'bold', mb: 1 }}>Продажи</Typography>
                    <Box sx={{ ...boxSx, p: 2, mb: 1, display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                        <Stat label={filter === 'all' ? 'Сумма' : `Сумма (${filter === 'bar' ? 'бар' : 'кухня'})`} value={money(periodSum)} />
                        <Stat label="Дней" value={salesDays.length} />
                        <Stat label="Счетов" value={periodBills} />
                        {filter === 'all' && <Stat label="Средний чек" value={money(periodBills ? periodSum / periodBills : 0)} />}
                    </Box>
                    {salesDays.length > 0 && (
                        <TableContainer sx={{ ...boxSx, mb: 3 }}>
                            <Table size="small">
                                <TableHead>
                                    <TableRow>
                                        <TableCell sx={headSx}>День</TableCell>
                                        {filter === 'all' ? (
                                            <>
                                                <TableCell sx={{ ...headSx, ...num }}>Бар</TableCell>
                                                <TableCell sx={{ ...headSx, ...num }}>Кухня</TableCell>
                                                <TableCell sx={{ ...headSx, ...num }}>Всего</TableCell>
                                            </>
                                        ) : (
                                            <TableCell sx={{ ...headSx, ...num }}>{filter === 'bar' ? 'Бар' : 'Кухня'}</TableCell>
                                        )}
                                        <TableCell sx={{ ...headSx, ...num }}>Счетов</TableCell>
                                    </TableRow>
                                </TableHead>
                                <TableBody>
                                    {salesDays.map(d => (
                                        <TableRow key={d._id}>
                                            <TableCell sx={cellSx}>
                                                {formatDay(d.openedAt)}
                                                {d.status === 'open' && <Typography component="span" variant="body2" sx={{ color: '#aaa' }}> · идёт</Typography>}
                                            </TableCell>
                                            {filter === 'all' ? (
                                                <>
                                                    <TableCell sx={{ ...cellSx, ...num }}>{money(d.bar)}</TableCell>
                                                    <TableCell sx={{ ...cellSx, ...num }}>{money(d.kitchen)}</TableCell>
                                                    <TableCell sx={{ ...cellSx, ...num, fontWeight: 'bold' }}>{money(d.total)}</TableCell>
                                                </>
                                            ) : (
                                                <TableCell sx={{ ...cellSx, ...num, fontWeight: 'bold' }}>{money(amountOf(d))}</TableCell>
                                            )}
                                            <TableCell sx={{ ...cellSx, ...num }}>{d.bills}</TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </TableContainer>
                    )}
                    {salesDays.length === 0 && <Typography sx={{ color: '#888', mb: 3 }}>За этот период продаж нет.</Typography>}

                    {/* 2. Units sold over the period */}
                    <Typography sx={{ fontWeight: 'bold', mb: 1 }}>Проданные позиции</Typography>
                    {shownItems.length === 0 ? (
                        <Typography sx={{ color: '#888' }}>
                            За этот период данных нет. Позиции учитываются с момента запуска статистики.
                        </Typography>
                    ) : (
                        <TableContainer sx={boxSx}>
                            <Table size="small">
                                <TableHead>
                                    <TableRow>
                                        <TableCell sx={headSx}>Позиция</TableCell>
                                        <TableCell sx={{ ...headSx, ...num }}>
                                            <TableSortLabel active={sortBy === 'qty'} direction="desc" onClick={() => setSortBy('qty')}
                                                            sx={{ color: 'inherit !important', '& .MuiTableSortLabel-icon': { color: '#e53935 !important' } }}>
                                                Кол-во
                                            </TableSortLabel>
                                        </TableCell>
                                        <TableCell sx={{ ...headSx, ...num }}>
                                            <TableSortLabel active={sortBy === 'sum'} direction="desc" onClick={() => setSortBy('sum')}
                                                            sx={{ color: 'inherit !important', '& .MuiTableSortLabel-icon': { color: '#e53935 !important' } }}>
                                                Сумма
                                            </TableSortLabel>
                                        </TableCell>
                                    </TableRow>
                                </TableHead>
                                <TableBody>
                                    <TableRow sx={{ backgroundColor: '#1c1c1c' }}>
                                        <TableCell sx={{ ...cellSx, fontWeight: 'bold' }}>Итого</TableCell>
                                        <TableCell sx={{ ...cellSx, ...num, fontWeight: 'bold' }}>{unitsTotal}</TableCell>
                                        <TableCell sx={{ ...cellSx, ...num, fontWeight: 'bold' }}>{money(unitsSum)}</TableCell>
                                    </TableRow>
                                    {shownItems.map(i => (
                                        <TableRow key={`${i.menuItemId || i.title}|${i.cap}`}>
                                            <TableCell sx={cellSx}>
                                                {i.title}
                                                {i.cap && <Typography component="span" variant="body2" sx={{ color: '#aaa' }}> · {i.cap}</Typography>}
                                                {i.sectionType === 'custom' && <Typography component="span" variant="body2" sx={{ color: '#888' }}> (не из меню)</Typography>}
                                            </TableCell>
                                            <TableCell sx={{ ...cellSx, ...num, fontWeight: 'bold' }}>{i.qty}</TableCell>
                                            <TableCell sx={{ ...cellSx, ...num }}>{money(i.sum)}</TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </TableContainer>
                    )}
                </>
            )}
        </Box>
    );
};

export default AdminAnalytics;
