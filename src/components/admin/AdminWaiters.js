import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Box, Button, CircularProgress, IconButton, TextField, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import CheckIcon from '@mui/icons-material/Check';
import { waitersApi } from '../orders/api';

const fieldSx = {
    '& .MuiOutlinedInput-root': { backgroundColor: '#2a2a2a', color: '#fff', '& fieldset': { borderColor: '#3a3a3a' } },
    '& .MuiInputLabel-root': { color: '#aaa' },
};

// One waiter: the name can be edited in place and saved with the check button
const WaiterRow = ({ waiter, onSaved, onDeleted, onError }) => {
    const [name, setName] = useState(waiter.name);
    const [busy, setBusy] = useState(false);
    useEffect(() => setName(waiter.name), [waiter.name]);

    const act = async (fn, done) => {
        setBusy(true);
        try {
            done(await fn());
        } catch (err) {
            onError(err.message);
        } finally {
            setBusy(false);
        }
    };
    const changed = name.trim() && name.trim() !== waiter.name;

    return (
        <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
            <TextField size="small" value={name} onChange={e => setName(e.target.value)} inputProps={{ maxLength: 40 }}
                       sx={{ ...fieldSx, flexGrow: 1 }} />
            <IconButton aria-label="Сохранить" title="Сохранить" disabled={!changed || busy} sx={{ color: '#66bb6a' }}
                        onClick={() => act(() => waitersApi.rename(waiter._id, name.trim()), onSaved)}>
                <CheckIcon />
            </IconButton>
            <IconButton aria-label="Удалить" title="Удалить" disabled={busy} sx={{ color: '#e57373' }}
                        onClick={() => window.confirm(`Удалить официанта «${waiter.name}»?`)
                            && act(() => waitersApi.remove(waiter._id), () => onDeleted(waiter._id))}>
                <DeleteIcon />
            </IconButton>
        </Box>
    );
};

// Admin "Waiters" tab: the list waiters pick their name from on /orders.
// Names only — for order, not access control.
const AdminWaiters = () => {
    const [waiters, setWaiters] = useState(null);
    const [name, setName] = useState('');
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);

    const load = useCallback(() => {
        waitersApi.list().then(setWaiters).catch(err => setError(err.message));
    }, []);
    useEffect(load, [load]);

    const add = async (e) => {
        e.preventDefault();
        if (!name.trim()) return;
        setSaving(true);
        setError('');
        try {
            await waitersApi.create(name.trim());
            setName('');
            load();
        } catch (err) {
            setError(err.message);
        } finally {
            setSaving(false);
        }
    };

    return (
        <Box sx={{ maxWidth: 500 }}>
            <Typography sx={{ color: '#aaa', mb: 2 }}>
                Официант выбирает своё имя на телефоне в /orders. Новые столы закрепляются за ним,
                а имя печатается рядом со столом в чеках кухни и бара. Паролей нет — имя только для порядка.
            </Typography>
            {error && <Alert severity="error" onClose={() => setError('')} sx={{ mb: 2 }}>{error}</Alert>}
            <Box component="form" onSubmit={add} sx={{ display: 'flex', gap: 1, mb: 2 }}>
                <TextField size="small" label="Имя официанта" value={name} onChange={e => setName(e.target.value)}
                           inputProps={{ maxLength: 40 }} sx={{ ...fieldSx, flexGrow: 1 }} />
                <Button type="submit" variant="contained" startIcon={<AddIcon />} disabled={saving || !name.trim()}
                        sx={{ backgroundColor: '#e53935', '&:hover': { backgroundColor: '#c62828' }, whiteSpace: 'nowrap' }}>
                    Добавить
                </Button>
            </Box>
            {waiters === null ? (
                <CircularProgress sx={{ color: '#e53935' }} />
            ) : waiters.length === 0 ? (
                <Typography sx={{ color: '#888' }}>Официантов пока нет</Typography>
            ) : (
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                    {waiters.map(w => (
                        <WaiterRow key={w._id} waiter={w} onError={setError}
                                   onSaved={saved => setWaiters(list => list.map(x => (x._id === saved._id ? saved : x)))}
                                   onDeleted={wid => setWaiters(list => list.filter(x => x._id !== wid))} />
                    ))}
                </Box>
            )}
        </Box>
    );
};

export default AdminWaiters;
