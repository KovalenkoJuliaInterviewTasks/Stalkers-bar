import React from 'react';
import { Box, Typography } from '@mui/material';
import MenuPdfButton from './MenuPdfButton';

// Admin "Print" tab: the menu as an A4 PDF, printed from any computer
// (not through the print program).
const AdminPrint = () => (
    <Box sx={{ maxWidth: 900 }}>
        <Box sx={{ backgroundColor: '#242424', border: '1px solid #3a3a3a', borderRadius: 2, p: 2 }}>
            <Typography sx={{ fontWeight: 'bold', mb: 0.5 }}>Меню для печати (A4)</Typography>
            <Typography variant="body2" sx={{ color: '#aaa', mb: 1.5 }}>
                Файл собирается из текущего меню в момент скачивания. Выберите язык и распечатайте PDF.
            </Typography>
            <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap' }}>
                <MenuPdfButton variant="design" label="Меню с оформлением" />
                <MenuPdfButton variant="plain" label="Меню таблицей (для персонала)" />
            </Box>
        </Box>
    </Box>
);

export default AdminPrint;
