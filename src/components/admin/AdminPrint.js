import React, { useState } from 'react';
import { Box, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import MenuPdfButton from './MenuPdfButton';

const toggleSx = {
    '& .MuiToggleButton-root': { color: '#aaa', borderColor: '#3a3a3a', textTransform: 'none', py: 0.25, px: 2 },
    '& .Mui-selected': { color: '#fff !important', backgroundColor: '#3a3a3a !important' },
};

// Admin "Print" tab: the menu as a PDF, printed from any computer
// (not through the print program). A3 is the A4 layout enlarged.
const AdminPrint = () => {
    const [paper, setPaper] = useState('A4');
    return (
        <Box sx={{ maxWidth: 900 }}>
            <Box sx={{ backgroundColor: '#242424', border: '1px solid #3a3a3a', borderRadius: 2, p: 2 }}>
                <Typography sx={{ fontWeight: 'bold', mb: 0.5 }}>Меню для печати</Typography>
                <Typography variant="body2" sx={{ color: '#aaa', mb: 1.5 }}>
                    Файл собирается из текущего меню в момент скачивания. Выберите формат и язык и распечатайте PDF.
                    A3 — то же меню, что A4, только крупнее.
                </Typography>
                <ToggleButtonGroup exclusive size="small" value={paper} onChange={(e, v) => v && setPaper(v)} sx={{ ...toggleSx, mb: 1.5 }}>
                    <ToggleButton value="A4">A4</ToggleButton>
                    <ToggleButton value="A3">A3</ToggleButton>
                </ToggleButtonGroup>
                <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap' }}>
                    <MenuPdfButton variant="design" paper={paper} label={`Меню с оформлением (${paper})`} />
                    <MenuPdfButton variant="plain" paper={paper} label={`Меню таблицей (для персонала, ${paper})`} />
                </Box>
            </Box>
        </Box>
    );
};

export default AdminPrint;
