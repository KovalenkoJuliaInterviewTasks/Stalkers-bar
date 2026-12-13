const mongoose = require('mongoose');

// No defaults here on purpose: the counters are created by $inc on upsert,
// and a default for the same path would conflict with it. Missing means 0.
const stationStats = {
    tickets: Number, // tickets sent, cancellations included
    sum: Number,     // value of sent units minus cancelled ones
};

// Sales totals for one business day. Paid bills themselves are archived in SalesBill.
// There is a single open day: every paid bill and every kitchen/bar ticket is added
// to it until someone presses "Close day" in the admin panel.
const salesDaySchema = new mongoose.Schema({
    status: { type: String, enum: ['open', 'closed'], default: 'open' },
    openedAt: { type: Date, default: Date.now }, // first paid bill or first ticket of the day
    closedAt: Date,
    bar: { type: Number, default: 0 },     // drinks and items not from the menu
    kitchen: { type: Number, default: 0 }, // solid and sweet fuel (food and desserts)
    total: { type: Number, default: 0 },
    bills: { type: Number, default: 0 },   // number of paid bills
    stations: {
        kitchen: stationStats,
        bar: stationStats,
    },
}, { timestamps: true });

// At most one open day at a time
salesDaySchema.index({ status: 1 }, { unique: true, partialFilterExpression: { status: 'open' } });
salesDaySchema.index({ closedAt: -1 });
salesDaySchema.index({ openedAt: -1 });

module.exports = mongoose.model('SalesDay', salesDaySchema);
