import React, { useState } from 'react';
import { Button, CircularProgress, Menu, MenuItem, Snackbar, Alert } from '@mui/material';
import MenuBookIcon from '@mui/icons-material/MenuBook';
import TableRowsIcon from '@mui/icons-material/TableRows';
import { menuPdfUrl } from '../orders/api';

const LANGS = [
    { code: 'RU', label: 'Русский' },
    { code: 'EN', label: 'English' },
    { code: 'HE', label: 'עברית' },
];

// Local date as YYYY-MM-DD for the file name.
const today = () => {
    const d = new Date();
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// Button on the admin Print tab: download the current menu as an A4 PDF in the chosen
// language. variant 'design' is the site-styled menu for guests, 'plain' is a simple
// table for staff. The server builds the file on every click, so it always shows
// today's menu and prices.
// The file is fetched with JS instead of a plain link: the CRA dev proxy answers
// browser navigations (Accept: text/html) with index.html, and a fetch also lets us
// show a spinner while the server wakes up and an error if it fails.
const MenuPdfButton = ({ variant = 'design', label = 'Меню PDF', paper = 'A4' }) => {
    const [anchor, setAnchor] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const download = async (code) => {
        setAnchor(null);
        setLoading(true);
        try {
            const res = await fetch(menuPdfUrl(code, variant, paper));
            const type = res.headers.get('Content-Type') || '';
            if (!res.ok || !type.includes('application/pdf')) throw new Error(`HTTP ${res.status}`);
            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `stalkers-menu${variant === 'plain' ? '-plain' : ''}${paper === 'A4' ? '' : `-${paper}`}-${code}-${today()}.pdf`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 10000);
        } catch (e) {
            console.error('Menu PDF download failed', e);
            setError('Не удалось скачать меню. Проверьте связь с сервером и попробуйте ещё раз.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <>
            <Button size="small" variant="outlined" disabled={loading}
                    startIcon={loading ? <CircularProgress size={16} color="inherit" />
                        : variant === 'plain' ? <TableRowsIcon /> : <MenuBookIcon />}
                    onClick={e => setAnchor(e.currentTarget)}
                    sx={{ color: '#fff', borderColor: '#555', textTransform: 'none', whiteSpace: 'nowrap',
                          '&.Mui-disabled': { color: '#aaa', borderColor: '#444' } }}>
                {loading ? 'Готовлю PDF…' : label}
            </Button>
            <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}
                  PaperProps={{ sx: { backgroundColor: '#2a2a2a', color: '#fff' } }}>
                {LANGS.map(l => (
                    <MenuItem key={l.code} onClick={() => download(l.code)}>
                        {l.label}
                    </MenuItem>
                ))}
            </Menu>
            <Snackbar open={Boolean(error)} autoHideDuration={6000} onClose={() => setError('')}
                      anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
                <Alert severity="error" onClose={() => setError('')}>{error}</Alert>
            </Snackbar>
        </>
    );
};

export default MenuPdfButton;
