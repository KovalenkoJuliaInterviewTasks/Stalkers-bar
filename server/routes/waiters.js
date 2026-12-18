const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const Waiter = require('../models/Waiter');

const collator = new Intl.Collator('ru', { sensitivity: 'base' });

class HttpError extends Error {
    constructor(status, message) { super(message); this.status = status; }
}

const handle = (fn) => async (req, res) => {
    try {
        await fn(req, res);
    } catch (err) {
        if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
        if (err instanceof mongoose.Error.ValidationError || err instanceof mongoose.Error.CastError) {
            return res.status(400).json({ error: err.message });
        }
        console.error(err);
        res.status(500).json({ error: err.message });
    }
};

const cleanName = (value) => {
    const name = String(value ?? '').trim().slice(0, 40);
    if (!name) throw new HttpError(400, 'Введите имя официанта');
    return name;
};

const ensureUnique = async (name, exceptId) => {
    const all = await Waiter.find({}, 'name').lean();
    if (all.some(w => String(w._id) !== String(exceptId) && collator.compare(w.name, name) === 0)) {
        throw new HttpError(409, `Официант «${name}» уже есть`);
    }
};

// GET / — all waiters, sorted by name
router.get('/', handle(async (req, res) => {
    const waiters = await Waiter.find().lean();
    res.json(waiters.sort((a, b) => collator.compare(a.name, b.name)));
}));

// POST / { name }
router.post('/', handle(async (req, res) => {
    const name = cleanName(req.body.name);
    await ensureUnique(name);
    res.status(201).json(await Waiter.create({ name }));
}));

// PATCH /:id { name } — open tables keep the old name until they are passed on
router.patch('/:id', handle(async (req, res) => {
    const name = cleanName(req.body.name);
    await ensureUnique(name, req.params.id);
    const waiter = await Waiter.findByIdAndUpdate(req.params.id, { name }, { new: true, runValidators: true });
    if (!waiter) throw new HttpError(404, 'Официант не найден');
    res.json(waiter);
}));

// DELETE /:id — tables already marked with this name keep it
router.delete('/:id', handle(async (req, res) => {
    const waiter = await Waiter.findByIdAndDelete(req.params.id);
    if (!waiter) throw new HttpError(404, 'Официант не найден');
    res.json({ success: true });
}));

module.exports = router;
