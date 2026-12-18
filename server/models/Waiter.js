const mongoose = require('mongoose');

// Waiter, for marking whose table it is. Names only, no passwords: the name is for order,
// not access control. Tables and tickets keep a copy of the name, so renaming or
// deleting a waiter does not change tables that are already open.
const waiterSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true, maxlength: 40 },
}, { timestamps: true });

module.exports = mongoose.model('Waiter', waiterSchema);
