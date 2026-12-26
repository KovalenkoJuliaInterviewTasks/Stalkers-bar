const express = require('express');
const router = express.Router();
const SalesDay = require('../models/SalesDay');
const SalesBill = require('../models/SalesBill');
const StationSale = require('../models/StationSale');

const round = (n) => Math.round(n * 100) / 100;
const STATIONS = ['kitchen', 'bar'];

// Lines without a station (old custom items created with "send nowhere") count
// as bar, like all new custom items.
const stationOf = (line) => (line.station === 'kitchen' ? 'kitchen' : 'bar');

// Bar and kitchen sums of a paid table.
const tableSums = (table) => {
    let bar = 0;
    let kitchen = 0;
    for (const line of table.items) {
        const sum = line.price * line.qty;
        if (stationOf(line) === 'kitchen') kitchen += sum;
        else bar += sum;
    }
    return { bar: round(bar), kitchen: round(kitchen), total: round(bar + kitchen) };
};

// Apply $inc to the current (open) day; the day is created by its first event.
const incOpenDay = async (inc) => {
    const update = { $inc: inc, $setOnInsert: { openedAt: new Date() } };
    for (let attempt = 0; attempt < 2; attempt++) {
        try {
            return await SalesDay.findOneAndUpdate({ status: 'open' }, update, { upsert: true, new: true });
        } catch (err) {
            // two events created the open day at the same time — the second one just retries
            if (err.code !== 11000) throw err;
        }
    }
    return SalesDay.findOneAndUpdate({ status: 'open' }, update, { new: true });
};

// Add a paid table to the current day and archive the bill for analytics.
const addPaidTable = async (table) => {
    const { bar, kitchen, total } = tableSums(table);
    const day = await incOpenDay({ bar, kitchen, total, bills: 1 });
    try {
        await SalesBill.create({
            dayId: day._id,
            tableName: table.name,
            lang: table.lang,
            openedAt: table.createdAt,
            closedAt: table.closedAt,
            paidAt: new Date(),
            bar, kitchen, total,
            items: table.items.map(l => ({
                menuItemId: l.menuItemId || null,
                sectionType: l.sectionType,
                station: stationOf(l),
                title: l.titleRu || l.titleEn || l.titleHe,
                titleEn: l.titleEn,
                customKey: l.menuItemId ? null : String(l.titleRu || '').trim().toLowerCase().replace(/ё/g, 'е'),
                cap: l.cap || '',
                price: l.price,
                qty: l.qty,
                sum: round(l.price * l.qty),
            })),
        });
    } catch (err) {
        // Keep the day totals consistent with the archive
        await SalesDay.updateOne({ _id: day._id }, { $inc: { bar: -bar, kitchen: -kitchen, total: -total, bills: -1 } })
            .catch(e => console.error('Не удалось откатить итоги дня:', e));
        throw err;
    }
    return day;
};

// Count a ticket sent to the kitchen/bar in the current day: the counters on the
// kitchen/bar screens and the per-item sales for the day report. A cancellation
// subtracts its units.
// undo: true takes a ticket back out (a table deleted without payment).
// Silent tickets ("Не отправлять" lines) count in the sums but not as orders.
const addStationTicket = async (ticket, { undo = false } = {}) => {
    const sign = (ticket.cancel ? -1 : 1) * (undo ? -1 : 1);
    const sum = ticket.items.reduce((s, i) => s + (i.price || 0) * i.qty, 0) * sign;
    const day = await incOpenDay({
        [`stations.${ticket.station}.tickets`]: ticket.silent ? 0 : (undo ? -1 : 1),
        [`stations.${ticket.station}.sum`]: round(sum),
    });
    const ops = ticket.items.map(i => ({
        updateOne: {
            filter: { dayId: day._id, station: ticket.station, title: i.title || '', cap: i.cap || '', price: i.price || 0 },
            update: { $inc: { qty: sign * i.qty, sum: round(sign * (i.price || 0) * i.qty) } },
            upsert: true,
        },
    }));
    if (ops.length) await StationSale.bulkWrite(ops, { ordered: false });
    return day;
};

// A table deleted without payment: its kitchen/bar tickets (orders and cancellations)
// are taken back out of the current day. Tickets sent before the last «Закрыть день»
// belong to a closed day and stay there.
const removeStationTickets = async (table) => {
    const lastClosed = await SalesDay.findOne({ status: 'closed' }, 'closedAt').sort({ closedAt: -1 }).lean();
    const since = lastClosed?.closedAt || new Date(0);
    const tickets = (table.tickets || []).filter(tk => tk.createdAt && tk.createdAt > since);
    for (const ticket of tickets) await addStationTicket(ticket, { undo: true });
    return tickets.length;
};

// Sales of one station for the day report: items sent minus cancelled, sorted by title.
// dayId null — no open day yet, the report is empty.
const ruCollator = new Intl.Collator('ru');
const stationReport = async (dayId, station) => {
    const lines = dayId ? await StationSale.find({ dayId, station, qty: { $ne: 0 } }).lean() : [];
    const rows = lines
        .map(l => ({ title: l.title, cap: l.cap, price: l.price, qty: l.qty, sum: round(l.sum) }))
        .sort((a, b) => ruCollator.compare(a.title, b.title) || ruCollator.compare(a.cap, b.cap) || a.price - b.price);
    return {
        rows,
        qty: rows.reduce((s, r) => s + r.qty, 0),
        total: round(rows.reduce((s, r) => s + r.sum, 0)),
    };
};

const openDayId = async () => (await SalesDay.findOne({ status: 'open' }, '_id').lean())?._id || null;

// Period [from, to) from ISO query parameters; the client sends its local midnights.
const parsePeriod = (query) => {
    const from = new Date(query.from);
    const to = new Date(query.to);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from >= to) return null;
    return { from, to };
};

// Business days are matched by the moment they were opened, so a day that runs
// past midnight belongs to the date it started on.
const daysInPeriod = (period) => SalesDay
    .find({ openedAt: { $gte: period.from, $lt: period.to } })
    .sort({ openedAt: 1 })
    .lean();

// GET / — current day and closed days (newest first)
router.get('/', async (req, res) => {
    try {
        const [current, days] = await Promise.all([
            SalesDay.findOne({ status: 'open' }).lean(),
            SalesDay.find({ status: 'closed' }).sort({ closedAt: -1 }).limit(1000).lean(),
        ]);
        res.json({ current, days });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// GET /stations — ticket counters of the current day for the kitchen and bar screens
router.get('/stations', async (req, res) => {
    try {
        const day = await SalesDay.findOne({ status: 'open' }, 'stations').lean();
        const result = {};
        for (const s of STATIONS) {
            const st = day?.stations?.[s] || {};
            result[s] = { tickets: st.tickets || 0, sum: round(st.sum || 0) };
        }
        res.json(result);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// GET /report?from=&to= — business days opened in the period (oldest first)
router.get('/report', async (req, res) => {
    try {
        const period = parsePeriod(req.query);
        if (!period) return res.status(400).json({ error: 'Неверный период' });
        res.json(await daysInPeriod(period));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// GET /items?from=&to= — units sold in the business days of the period, per item and variant
router.get('/items', async (req, res) => {
    try {
        const period = parsePeriod(req.query);
        if (!period) return res.status(400).json({ error: 'Неверный период' });
        const dayIds = (await daysInPeriod(period)).map(d => d._id);
        const items = await SalesBill.aggregate([
            { $match: { dayId: { $in: dayIds } } },
            { $sort: { paidAt: 1 } },
            { $unwind: '$items' },
            {
                $group: {
                    // Menu items by id and variant; items not from the menu by their title
                    _id: {
                        menuItemId: '$items.menuItemId',
                        cap: '$items.cap',
                        custom: { $ifNull: ['$items.customKey', null] },
                    },
                    title: { $last: '$items.title' }, // the latest title, if the item was renamed
                    sectionType: { $last: '$items.sectionType' },
                    station: { $last: '$items.station' },
                    qty: { $sum: '$items.qty' },
                    sum: { $sum: '$items.sum' },
                },
            },
            { $sort: { qty: -1, sum: -1 } },
        ]);
        res.json(items.map(({ _id, ...i }) => ({
            ...i, menuItemId: _id.menuItemId, cap: _id.cap, sum: round(i.sum),
        })));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// POST /close-day — close the current day and keep its totals
router.post('/close-day', async (req, res) => {
    try {
        const day = await SalesDay.findOneAndUpdate(
            { status: 'open' },
            { $set: { status: 'closed', closedAt: new Date() } },
            { new: true },
        );
        if (!day) return res.status(400).json({ error: 'С момента закрытия прошлого дня не было ни счетов, ни заказов' });
        res.json(day);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
module.exports.addPaidTable = addPaidTable;
module.exports.addStationTicket = addStationTicket;
module.exports.removeStationTickets = removeStationTickets;
module.exports.stationReport = stationReport;
module.exports.openDayId = openDayId;
