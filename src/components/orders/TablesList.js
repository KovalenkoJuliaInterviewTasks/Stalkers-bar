import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Box, Button, TextField, Typography, CircularProgress, Chip, Alert, MenuItem, ToggleButton, ToggleButtonGroup,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import { ordersApi, waitersApi, getMyWaiter, setMyWaiter, tableTotal, pendingCount, money } from './api';
import { cardSx, fieldSx, primaryBtnSx, toggleSx } from './styles';

const REFRESH_MS = 15000;

const TablesList = () => {
    const navigate = useNavigate();
    const [tables, setTables] = useState(null);
    const [name, setName] = useState('');
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);
    const [waiters, setWaiters] = useState([]);
    const [me, setMe] = useState(getMyWaiter);
    const [show, setShow] = useState(() => (getMyWaiter() ? 'mine' : 'all'));

    const load = useCallback(() => {
        ordersApi.list().then(setTables).catch(err => setError(err.message));
        // The waiter list is secondary: without it tables still open, just unmarked
        waitersApi.list().then(setWaiters).catch(() => {});
    }, []);

    const chooseMe = (name) => {
        setMe(name);
        setMyWaiter(name);
        // Choosing a waiter switches to their tables; "Мои" is the default whenever a waiter is set
        setShow(name ? 'mine' : 'all');
    };

    useEffect(() => {
        load();
        const timer = setInterval(load, REFRESH_MS);
        return () => clearInterval(timer);
    }, [load]);

    const create = async (e) => {
        e.preventDefault();
        if (!name.trim()) return;
        setSaving(true);
        setError('');
        try {
            const table = await ordersApi.create(name.trim(), me);
            setName('');
            navigate(`/orders/${table._id}`);
        } catch (err) {
            setError(err.message);
        } finally {
            setSaving(false);
        }
    };

    const visible = (tables || []).filter(t => show !== 'mine' || t.waiter === me);

    return (
        <Box>
            <Box component="form" onSubmit={create} sx={{ display: 'flex', gap: 1, mb: 2, alignItems: 'flex-start', flexWrap: 'wrap' }}>
                <TextField
                    size="small" value={name} onChange={e => setName(e.target.value)}
                    label="Новый стол" placeholder="5, 5 терраса, 1/1"
                    inputProps={{ maxLength: 60 }} sx={{ ...fieldSx, flex: '1 1 160px' }}
                />
                {/* Shown once waiters are added in the admin panel; the choice is remembered on this phone */}
                {(waiters.length > 0 || me) && (
                    <TextField
                        select size="small" label="Официант" value={me} onChange={e => chooseMe(e.target.value)}
                        sx={{ ...fieldSx, flex: '1 1 140px' }}
                        SelectProps={{ MenuProps: { PaperProps: { sx: { backgroundColor: '#2a2a2a', color: '#fff' } } } }}
                    >
                        <MenuItem value="">— не выбран —</MenuItem>
                        {me && !waiters.some(w => w.name === me) && <MenuItem value={me}>{me}</MenuItem>}
                        {waiters.map(w => <MenuItem key={w._id} value={w.name}>{w.name}</MenuItem>)}
                    </TextField>
                )}
                <Button type="submit" variant="contained" startIcon={<AddIcon />} disabled={saving || !name.trim()}
                        sx={{ ...primaryBtnSx, whiteSpace: 'nowrap', height: 40 }}>
                    Открыть
                </Button>
            </Box>

            {error && <Alert severity="error" onClose={() => setError('')} sx={{ mb: 2 }}>{error}</Alert>}

            {me && (
                <ToggleButtonGroup exclusive size="small" value={show} onChange={(e, v) => v && setShow(v)} sx={{ ...toggleSx, mb: 1.5 }}>
                    <ToggleButton value="mine">Мои</ToggleButton>
                    <ToggleButton value="all">Все</ToggleButton>
                </ToggleButtonGroup>
            )}

            {tables === null ? (
                <Box sx={{ textAlign: 'center', py: 6 }}><CircularProgress sx={{ color: '#e53935' }} /></Box>
            ) : visible.length === 0 ? (
                <Typography sx={{ color: '#888', textAlign: 'center', py: 6 }}>
                    {tables.length && show === 'mine' ? `У официанта ${me} нет открытых столов` : 'Открытых столов нет'}
                </Typography>
            ) : (
                <Box sx={{
                    display: 'grid', gap: 1,
                    // Two tables per row on phones; wider screens fit as many as possible
                    gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(auto-fill, minmax(260px, 1fr))' },
                }}>
                    {visible.map(t => {
                        const closed = t.status === 'closed';
                        const pending = pendingCount(t, 'kitchen') + pendingCount(t, 'bar');
                        return (
                            <Box
                                key={t._id} role="button" tabIndex={0}
                                onClick={() => navigate(`/orders/${t._id}`)}
                                onKeyDown={e => e.key === 'Enter' && navigate(`/orders/${t._id}`)}
                                sx={{
                                    ...cardSx, px: 1.5, py: 1, cursor: 'pointer',
                                    display: 'flex', alignItems: 'center', gap: 1,
                                    borderColor: closed ? '#2e7d32' : '#3a3a3a',
                                    '&:hover': { borderColor: closed ? '#43a047' : '#666' },
                                }}
                            >
                                {/* Single row: name, status; item count and total on wide screens only */}
                                <Box sx={{ minWidth: 0 }}>
                                    <Typography noWrap sx={{ fontWeight: 'bold', fontSize: '1.15rem' }} title={t.name}>
                                        {t.name}
                                    </Typography>
                                    {t.waiter && (
                                        <Typography noWrap sx={{ color: '#aaa', fontSize: '0.75rem', lineHeight: 1.2 }}>{t.waiter}</Typography>
                                    )}
                                </Box>
                                {closed && <Chip size="small" label="счёт" color="success" />}
                                {!closed && pending > 0 && (
                                    <Chip size="small" label={`не отпр. ${pending}`} title="Не отправлено на кухню/бар"
                                          sx={{ backgroundColor: '#5d4037', color: '#fff' }} />
                                )}
                                <Typography variant="body2"
                                            sx={{ color: '#ccc', ml: 'auto', whiteSpace: 'nowrap', display: { xs: 'none', sm: 'block' } }}>
                                    {t.items.length} поз. · {money(tableTotal(t))}
                                </Typography>
                            </Box>
                        );
                    })}
                </Box>
            )}
        </Box>
    );
};

export default TablesList;
