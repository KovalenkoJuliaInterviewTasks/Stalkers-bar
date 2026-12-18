const mongoose = require('mongoose');

// Units sent to the kitchen or bar during one business day, per item, variant and price.
// Every ticket adds its units, every cancellation subtracts them. Used for the
// "sales of the day" report printed from the kitchen and bar screens. Kept apart
// from the tables because tables are deleted once paid.
const stationSaleSchema = new mongoose.Schema({
    dayId: { type: mongoose.Schema.Types.ObjectId, ref: 'SalesDay', required: true },
    station: { type: String, enum: ['kitchen', 'bar'], required: true },
    title: { type: String, default: '' }, // Russian title as printed on the ticket
    cap: { type: String, default: '' },   // volume / variant, e.g. "1/2 L"
    price: { type: Number, default: 0 },
    qty: { type: Number, default: 0 },    // sent minus cancelled
    sum: { type: Number, default: 0 },
});

stationSaleSchema.index({ dayId: 1, station: 1, title: 1, cap: 1, price: 1 }, { unique: true });

module.exports = mongoose.model('StationSale', stationSaleSchema);
