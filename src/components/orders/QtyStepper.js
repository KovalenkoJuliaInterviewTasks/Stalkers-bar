import React from 'react';
import { Box, IconButton, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import RemoveIcon from '@mui/icons-material/Remove';

const btnSx = (px) => ({ color: '#fff', border: '1px solid #3a3a3a', width: px, height: px, '&.Mui-disabled': { color: '#555' } });

// size="small" — compact variant for order lines
const QtyStepper = ({ value, onChange, min = 1, max = 999, disabled, size }) => {
    const small = size === 'small';
    const sx = btnSx(small ? 28 : 34);
    return (
        <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: small ? 0.5 : 1, flexShrink: 0 }}>
            <IconButton size="small" sx={sx} disabled={disabled || value <= min}
                        onClick={() => onChange(value - 1)} aria-label="Меньше">
                <RemoveIcon fontSize="small" />
            </IconButton>
            <Typography sx={{ minWidth: small ? 20 : 24, textAlign: 'center', fontWeight: 'bold' }}>{value}</Typography>
            <IconButton size="small" sx={sx} disabled={disabled || value >= max}
                        onClick={() => onChange(value + 1)} aria-label="Больше">
                <AddIcon fontSize="small" />
            </IconButton>
        </Box>
    );
};

export default QtyStepper;
