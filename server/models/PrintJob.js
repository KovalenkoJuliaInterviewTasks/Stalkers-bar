const mongoose = require('mongoose');

// Print job for the print-agent.
// role — which printer must print it: kitchen, bar or bills.
// printerId — set only for test receipts that go to one specific printer.
const printJobSchema = new mongoose.Schema({
    role: { type: String, enum: ['kitchen', 'bar', 'bills', null], default: null },
    kind: { type: String, enum: ['ticket', 'bill', 'test', 'report'], required: true }, // report — sales of the day for role's station
    tableId: { type: mongoose.Schema.Types.ObjectId, default: null, index: true },
    ticketId: { type: mongoose.Schema.Types.ObjectId, default: null },
    dayId: { type: mongoose.Schema.Types.ObjectId, default: null }, // report: the business day it covers
    printerId: { type: mongoose.Schema.Types.ObjectId, default: null },
    label: String, // shown in the problems list, e.g. "Кухня №2 — стол 5"
    status: {
        type: String,
        enum: ['pending', 'printing', 'done', 'error', 'expired', 'cancelled'],
        default: 'pending',
        index: true,
    },
    attempts: { type: Number, default: 0 },
    queuedAt: { type: Date, default: Date.now },   // job expiry is counted from this time
    nextTryAt: { type: Date, default: Date.now },
    claimedAt: Date,
    claimedBy: { type: mongoose.Schema.Types.ObjectId, default: null }, // printer that took the job
    printedAt: Date,
    printerName: String,
    error: String,
}, { timestamps: true });

module.exports = mongoose.model('PrintJob', printJobSchema);
