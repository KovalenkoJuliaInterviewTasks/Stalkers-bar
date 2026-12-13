const mongoose = require('mongoose');

// Archive of paid bills for analytics. A copy is saved when a closed table is
// deleted as paid; titles and prices are frozen as they were at the moment of sale.
const soldLineSchema = new mongoose.Schema({
    menuItemId: { type: mongoose.Schema.Types.ObjectId, default: null }, // null — item not from the menu
    sectionType: { type: String, enum: ['food', 'bar', 'dessert', 'custom'] },
    station: { type: String, enum: ['kitchen', 'bar'] }, // kitchen — food and desserts, bar — everything else
    title: String,  // Russian title
    titleEn: String,
    // Items not from the menu are grouped by this lower-cased title in analytics.
    // Computed in JS: MongoDB's $toLower does not handle Cyrillic or Hebrew.
    customKey: { type: String, default: null },
    cap: { type: String, default: '' },
    price: Number,
    qty: Number,
    sum: Number,
}, { _id: false });

const salesBillSchema = new mongoose.Schema({
    dayId: { type: mongoose.Schema.Types.ObjectId, ref: 'SalesDay', required: true },
    tableName: String,
    lang: String,
    openedAt: Date, // table created
    closedAt: Date, // bill issued
    paidAt: { type: Date, default: Date.now },
    bar: Number,
    kitchen: Number,
    total: Number,
    items: [soldLineSchema],
});

salesBillSchema.index({ dayId: 1 });
salesBillSchema.index({ paidAt: -1 });

module.exports = mongoose.model('SalesBill', salesBillSchema);
