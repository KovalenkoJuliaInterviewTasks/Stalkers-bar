const express = require('express');
const crypto = require('crypto');
const mongoose = require('mongoose');
const router = express.Router();
const PrintJob = require('../models/PrintJob');
const Printer = require('../models/Printer');
const Table = require('../models/Table');
const { renderBill, renderTicket, renderTest, renderReport, REPORT_TITLE } = require('../utils/receipts');
const { billPng, ticketPng, testPng, reportPng } = require('../utils/receiptImage');
const { stationReport, openDayId } = require('./sales');
const {
    agentState, touchAgent, touchComputer, isOnline, onlinePrinters,
} = require('../utils/printQueue');

const ROLES = ['kitchen', 'bar', 'bills'];
const CONNECTION_TYPES = ['tcp', 'windows-share', 'cups', 'file'];
const JOB_TTL_MS = 30 * 60 * 1000;   // older than 30 minutes is not printed — the order is no longer relevant
const STALE_CLAIM_MS = 2 * 60 * 1000; // the agent claimed a job and vanished — hand it out again
const MAX_ATTEMPTS = 5;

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

const text = (value, max = 100) => String(value ?? '').trim().slice(0, max);

// ------------------------------------------------------------------ print-agent API

// Access only with the PRINT_AGENT_TOKEN from .env (X-Print-Token header).
const requireAgent = (req, res, next) => {
    const expected = process.env.PRINT_AGENT_TOKEN;
    if (!expected) return res.status(503).json({ error: 'PRINT_AGENT_TOKEN не задан на сервере' });
    const given = String(req.get('X-Print-Token') || '');
    const a = Buffer.from(given);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return res.status(401).json({ error: 'Неверный токен' });
    }
    next();
};

// Settings of a printer as the agent needs them
const agentView = (p) => ({
    _id: p._id, name: p.name, roles: p.roles, paper: p.paper, cut: p.cut, connection: p.connection,
});

// Build a job's receipt: png — the image drawn on the server, printed by the agent
// as is (no browser needed); html — the same receipt for print-agent versions that
// still render it with Chrome. null — the job is no longer needed (table deleted,
// bill withdrawn).
const renderJob = async (job, printer, paper) => {
    const both = async (png, html) => ({ png: (await png).toString('base64'), html });
    if (job.kind === 'test') return both(testPng(printer, paper), renderTest(printer, paper));
    if (job.kind === 'report') {
        // Built at print time, so it has the latest figures and the real print time
        const report = await stationReport(job.dayId, job.role);
        const now = new Date();
        return both(reportPng(job.role, report, now, paper), renderReport(job.role, report, now, paper));
    }
    const table = await Table.findById(job.tableId);
    if (!table) return null;
    if (job.kind === 'bill') {
        if (table.status !== 'closed') return null;
        return both(billPng(table, table.lang, paper), renderBill(table, table.lang, paper));
    }
    const ticket = table.tickets.id(job.ticketId);
    return ticket ? both(ticketPng(table, ticket, paper), renderTicket(table, ticket, paper)) : null;
};

// POST /agent/config { computer } — printers this computer must serve.
// The agent asks every few seconds, so changes on the printers page apply without restarts.
router.post('/agent/config', requireAgent, handle(async (req, res) => {
    const computer = text(req.body?.computer, 60);
    if (!computer) throw new HttpError(400, 'Не указано имя компьютера (computer в config.json)');
    touchComputer(computer);
    const printers = await Printer.find({ computer, enabled: true }).sort({ name: 1 }).lean();
    res.json({ printers: printers.map(agentView) });
}));

// The printer asking for a job; its settings are always taken from the database.
// null — unknown, deleted or turned off.
const resolvePrinter = async (body) => {
    if (!mongoose.isValidObjectId(body?.printerId)) return null;
    const p = await Printer.findById(body.printerId).lean();
    if (!p || !p.enabled) return null;
    return { id: p._id, name: p.name, roles: p.roles, paper: p.paper, computer: p.computer };
};

// POST /agent/claim { printerId } — take the next job for a printer.
// Response: { job, png, html } (png in base64), or 204 when there is nothing to print.
router.post('/agent/claim', requireAgent, handle(async (req, res) => {
    const printer = await resolvePrinter(req.body);
    if (!printer) return res.status(204).end(); // deleted or turned off — the agent drops it on the next settings check
    touchAgent(printer);

    const now = new Date();
    await PrintJob.updateMany(
        { status: 'pending', queuedAt: { $lt: new Date(now - JOB_TTL_MS) } },
        { $set: { status: 'expired' } },
    );
    await PrintJob.updateMany(
        { status: 'printing', claimedAt: { $lt: new Date(now - STALE_CLAIM_MS) } },
        { $set: { status: 'pending', nextTryAt: now } },
    );

    // Jobs for its roles, plus test receipts addressed to this very printer
    const mine = [{ printerId: null, role: { $in: printer.roles } }, { printerId: printer.id }];

    for (let i = 0; i < 5; i++) {
        // Atomic: a job goes to exactly one agent/printer.
        const job = await PrintJob.findOneAndUpdate(
            { $or: mine, status: 'pending', nextTryAt: { $lte: now } },
            {
                $set: { status: 'printing', claimedAt: now, printerName: printer.name, claimedBy: printer.id },
                $inc: { attempts: 1 },
            },
            { sort: { queuedAt: 1 }, new: true },
        );
        if (!job) return res.status(204).end();

        const receipt = await renderJob(job, printer, printer.paper);
        if (receipt) return res.json({ job: { _id: job._id, label: job.label, kind: job.kind }, ...receipt });

        job.status = 'cancelled';
        await job.save();
    }
    res.status(204).end();
}));

// POST /agent/test { printerId } — a test receipt for `node agent.js --test`:
// printed right away by the agent, without the job queue. Response: { png }.
router.post('/agent/test', requireAgent, handle(async (req, res) => {
    const printer = await resolvePrinter(req.body);
    if (!printer) throw new HttpError(404, 'Принтер не найден или выключен на сайте');
    const png = await testPng(printer, printer.paper);
    res.json({ png: png.toString('base64') });
}));

// POST /agent/jobs/:id/done
router.post('/agent/jobs/:id/done', requireAgent, handle(async (req, res) => {
    touchAgent();
    const job = await PrintJob.findOneAndUpdate(
        { _id: req.params.id, status: 'printing' },
        { $set: { status: 'done', printedAt: new Date(), error: null } },
        { new: true },
    );
    if (job?.claimedBy) {
        await Printer.updateOne({ _id: job.claimedBy }, { $set: { lastOkAt: new Date(), lastError: null } });
    }
    res.json({ ok: true });
}));

// POST /agent/jobs/:id/fail { error } — retry after a pause; after MAX_ATTEMPTS mark as error
router.post('/agent/jobs/:id/fail', requireAgent, handle(async (req, res) => {
    touchAgent();
    const job = await PrintJob.findOne({ _id: req.params.id, status: 'printing' });
    if (job) {
        job.error = String(req.body?.error || 'Ошибка печати').slice(0, 300);
        // A test receipt is not retried: the result is shown right away on the printers page
        if (job.attempts >= MAX_ATTEMPTS || job.kind === 'test') {
            job.status = 'error';
        } else {
            job.status = 'pending';
            job.nextTryAt = new Date(Date.now() + 10000 * job.attempts);
        }
        await job.save();
        if (job.claimedBy) {
            await Printer.updateOne({ _id: job.claimedBy }, { $set: { lastError: job.error, lastErrorAt: new Date() } });
        }
    }
    res.json({ ok: true });
}));

// ------------------------------------------------------------------ orders page API

// GET /status — whether printers are online and which jobs are stuck
router.get('/status', handle(async (req, res) => {
    const since = new Date(Date.now() - 3 * 60 * 60 * 1000);
    const problems = await PrintJob.find({
        updatedAt: { $gte: since },
        kind: { $ne: 'test' }, // test receipts are shown on the printers page only
        $or: [
            { status: { $in: ['error', 'expired'] } },
            { status: { $in: ['pending', 'printing'] }, queuedAt: { $lt: new Date(Date.now() - 60 * 1000) } },
        ],
    }).sort({ queuedAt: -1 }).limit(30).lean();

    res.json({
        configured: Boolean(process.env.PRINT_AGENT_TOKEN),
        online: isOnline(agentState.lastSeen),
        lastSeen: agentState.lastSeen,
        printers: onlinePrinters().map(({ name, roles, paper }) => ({ name, roles, paper })),
        problems: problems.map(j => ({
            _id: j._id, label: j.label, status: j.status, error: j.error, attempts: j.attempts, queuedAt: j.queuedAt,
        })),
    });
}));

// POST /report/:station — print the sales of the current day on the kitchen or bar printer
router.post('/report/:station', handle(async (req, res) => {
    const { station } = req.params;
    if (!REPORT_TITLE[station]) throw new HttpError(400, 'station должен быть kitchen или bar');
    await PrintJob.create({
        role: station,
        kind: 'report',
        dayId: await openDayId(),
        label: `Продажи за день — ${REPORT_TITLE[station]}`,
    });
    res.status(201).json({ ok: true });
}));

// POST /jobs/:id/retry — put a job back in the queue
router.post('/jobs/:id/retry', handle(async (req, res) => {
    const now = new Date();
    const job = await PrintJob.findByIdAndUpdate(req.params.id, {
        $set: { status: 'pending', attempts: 0, queuedAt: now, nextTryAt: now, error: null },
    }, { new: true });
    if (!job) return res.status(404).json({ error: 'Задание не найдено' });
    res.json({ ok: true });
}));

// DELETE /jobs/:id — remove a job from the problems list
router.delete('/jobs/:id', handle(async (req, res) => {
    await PrintJob.updateOne({ _id: req.params.id }, { $set: { status: 'cancelled' } });
    res.json({ ok: true });
}));

// ------------------------------------------------------------------ admin: printers

// Validate and normalise printer settings from the admin form
const parsePrinterBody = (body) => {
    const name = text(body.name, 40);
    const computer = text(body.computer, 60);
    if (!name) throw new HttpError(400, 'Введите название принтера');
    if (!computer) throw new HttpError(400, 'Укажите компьютер, к которому подключён принтер');

    const roles = [...new Set((Array.isArray(body.roles) ? body.roles : []).filter(r => ROLES.includes(r)))];
    const c = body.connection || {};
    if (!CONNECTION_TYPES.includes(c.type)) throw new HttpError(400, 'Выберите способ подключения');
    const connection = { type: c.type };
    if (c.type === 'tcp') {
        connection.host = text(c.host, 100);
        if (!connection.host) throw new HttpError(400, 'Введите IP-адрес принтера');
        const port = c.port === '' || c.port === undefined || c.port === null ? 9100 : Number(c.port);
        if (!Number.isInteger(port) || port < 1 || port > 65535) throw new HttpError(400, 'Порт — число от 1 до 65535');
        connection.port = port;
    } else if (c.type === 'windows-share') {
        connection.share = text(c.share, 100);
        if (!connection.share) throw new HttpError(400, 'Введите сетевое имя принтера в Windows');
        if (text(c.host, 100)) connection.host = text(c.host, 100);
    } else if (c.type === 'cups') {
        connection.queue = text(c.queue, 100);
        if (!connection.queue) throw new HttpError(400, 'Введите имя принтера в системе (lpstat -p)');
    } else {
        connection.dir = text(c.dir, 200) || './printed';
    }

    return {
        name, computer, roles, connection,
        enabled: body.enabled !== false,
        paper: String(body.paper) === '58' ? '58' : '80',
        cut: body.cut !== false,
    };
};

const ensureUniquePrinterName = async (name, exceptId) => {
    const all = await Printer.find({}, 'name').lean();
    const clash = all.find(p => String(p._id) !== String(exceptId) && p.name.toLowerCase() === name.toLowerCase());
    if (clash) throw new HttpError(409, `Принтер «${name}» уже есть`);
};

// GET /printers — printers with their live state, and computers running the print program
router.get('/printers', handle(async (req, res) => {
    const printers = await Printer.find().sort({ createdAt: 1 }).lean();
    const lastTests = await PrintJob.aggregate([
        { $match: { kind: 'test', printerId: { $in: printers.map(p => p._id) } } },
        { $sort: { queuedAt: -1 } },
        { $group: { _id: '$printerId', status: { $first: '$status' }, error: { $first: '$error' }, queuedAt: { $first: '$queuedAt' } } },
    ]);
    const testOf = new Map(lastTests.map(t => [String(t._id), t]));
    const computers = [...agentState.computers.entries()]
        .map(([name, lastSeen]) => ({ name, lastSeen, online: isOnline(lastSeen) }))
        .sort((a, b) => a.name.localeCompare(b.name, 'ru'));

    res.json({
        tokenConfigured: Boolean(process.env.PRINT_AGENT_TOKEN),
        computers,
        printers: printers.map(p => {
            const live = agentState.printers.get(String(p._id));
            const test = testOf.get(String(p._id));
            return {
                ...p,
                online: p.enabled && isOnline(live?.lastSeen),
                lastSeen: live?.lastSeen || null,
                lastTest: test ? { status: test.status, error: test.error, queuedAt: test.queuedAt } : null,
            };
        }),
    });
}));

// POST /printers — add a printer
router.post('/printers', handle(async (req, res) => {
    const data = parsePrinterBody(req.body || {});
    await ensureUniquePrinterName(data.name);
    res.status(201).json(await Printer.create(data));
}));

// Apply a settings change to the live printer state right away, so the orders page
// indicator and the paper width do not wait for the printer's next request.
const syncLive = (printer) => {
    const key = String(printer._id);
    const live = agentState.printers.get(key);
    if (!live) return;
    if (!printer.enabled) {
        agentState.printers.delete(key);
        return;
    }
    Object.assign(live, { name: printer.name, roles: printer.roles, paper: printer.paper });
};

// PUT /printers/:id — change a printer (all fields)
router.put('/printers/:id', handle(async (req, res) => {
    const data = parsePrinterBody(req.body || {});
    await ensureUniquePrinterName(data.name, req.params.id);
    const printer = await Printer.findByIdAndUpdate(req.params.id, { $set: data }, { new: true, runValidators: true });
    if (!printer) throw new HttpError(404, 'Принтер не найден');
    syncLive(printer);
    res.json(printer);
}));

// PATCH /printers/:id { roles?, enabled? } — quick switches on the printer card
router.patch('/printers/:id', handle(async (req, res) => {
    const set = {};
    if (req.body.roles !== undefined) {
        set.roles = [...new Set((Array.isArray(req.body.roles) ? req.body.roles : []).filter(r => ROLES.includes(r)))];
    }
    if (req.body.enabled !== undefined) set.enabled = Boolean(req.body.enabled);
    const printer = await Printer.findByIdAndUpdate(req.params.id, { $set: set }, { new: true });
    if (!printer) throw new HttpError(404, 'Принтер не найден');
    syncLive(printer);
    res.json(printer);
}));

// DELETE /printers/:id
router.delete('/printers/:id', handle(async (req, res) => {
    const printer = await Printer.findByIdAndDelete(req.params.id);
    if (!printer) throw new HttpError(404, 'Принтер не найден');
    agentState.printers.delete(String(printer._id));
    await PrintJob.updateMany({ printerId: printer._id, status: 'pending' }, { $set: { status: 'cancelled' } });
    res.json({ ok: true });
}));

// POST /printers/:id/test — test receipt on this printer
router.post('/printers/:id/test', handle(async (req, res) => {
    const printer = await Printer.findById(req.params.id);
    if (!printer) throw new HttpError(404, 'Принтер не найден');
    if (!printer.enabled) throw new HttpError(409, 'Принтер выключен — включите его, чтобы напечатать пробный чек');
    // Only the latest test matters: older unprinted ones are dropped
    await PrintJob.updateMany({ printerId: printer._id, kind: 'test', status: 'pending' }, { $set: { status: 'cancelled' } });
    await PrintJob.create({ kind: 'test', printerId: printer._id, label: `Пробная печать — ${printer.name}` });
    res.status(201).json({ ok: true });
}));

module.exports = router;
