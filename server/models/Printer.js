const mongoose = require('mongoose');

// A receipt printer, managed in /orders/printers. The print-agent on the
// computer named `computer` reads these settings every few seconds, so changes
// apply without restarting anything.
const printerSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true },     // e.g. "Бар", "Кухня"
    computer: { type: String, required: true, trim: true }, // which print-agent prints to it ("computer" in its config.json)
    enabled: { type: Boolean, default: true },
    roles: [{ type: String, enum: ['kitchen', 'bar', 'bills'] }],
    paper: { type: String, enum: ['58', '80'], default: '80' },
    cut: { type: Boolean, default: true },
    connection: {
        type: { type: String, enum: ['tcp', 'windows-share', 'cups', 'file'], required: true },
        host: String,  // tcp: IP address; windows-share: computer holding the share (default localhost)
        port: Number,  // tcp: usually 9100
        share: String, // windows-share: shared printer name
        queue: String, // cups: system printer queue name
        dir: String,   // file: folder for test output
    },
    // Last print result, reported by the agent
    lastOkAt: Date,
    lastError: String,
    lastErrorAt: Date,
}, { timestamps: true });

module.exports = mongoose.model('Printer', printerSchema);
