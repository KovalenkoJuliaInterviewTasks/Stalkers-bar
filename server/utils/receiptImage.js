// Receipts for thermal printers drawn as a PNG on the server, without a browser.
// The image is exactly as wide as the printable area (203 dpi: 384 dots on 58 mm
// paper, 576 on 80 mm); print-agent only turns it into ESC/POS commands.
// The look follows the HTML templates in receipts.js (those are still used to view
// and print a bill or a ticket from the site in a browser).
// Text direction (Hebrew, mixed Hebrew/Latin, numbers) is handled by Skia, the same
// text engine Chrome uses.
const fs = require('fs');
const path = require('path');
const { createCanvas, loadImage, GlobalFonts } = require('@napi-rs/canvas');
const {
    groupForBill, tableTotal, formatDate, money, TEXT, STATION_TITLE, ROLE_TITLE, REPORT_TITLE,
} = require('./receipts');

// DejaVu Sans Condensed: close to Arial in width, covers Latin, Cyrillic, Hebrew and ₪
const FONT_DIR = path.join(path.dirname(require.resolve('dejavu-fonts-ttf/package.json')), 'ttf');
// Each face under its own family name: under one name Skia picked the oblique face for everything
GlobalFonts.registerFromPath(path.join(FONT_DIR, 'DejaVuSansCondensed.ttf'), 'ReceiptSans');
GlobalFonts.registerFromPath(path.join(FONT_DIR, 'DejaVuSansCondensed-Bold.ttf'), 'ReceiptSansBold');
GlobalFonts.registerFromPath(path.join(FONT_DIR, 'DejaVuSansCondensed-Oblique.ttf'), 'ReceiptSansItalic');

const LOGO_FILE = path.join(__dirname, '..', 'assets', 'logo-receipt.png');
let logoPromise = null;
const getLogo = () => {
    if (!logoPromise) {
        logoPromise = fs.existsSync(LOGO_FILE)
            ? loadImage(fs.readFileSync(LOGO_FILE)).catch(() => null) // no logo — printed without it
            : Promise.resolve(null);
    }
    return logoPromise;
};

// The logo has large black areas and grey details. A thermal printer has only black
// dots, and print-agent turns every pixel darker than the middle into black, so the
// logo came out as a black blob. It is drawn here already as black-and-white dots
// (Floyd–Steinberg dithering), exactly at the printed size, and lighter: black
// areas become a dot pattern, and the curve keeps light details (skull, mask) clear.
const LOGO_INK = 0.62;   // how dark pure black prints, 0..1
const LOGO_CURVE = 1.8;  // > 1 lightens greys more than black, keeping details contrasted

const ditheredLogos = new Map(); // "w×h" -> canvas
const ditheredLogo = (logo, w, h) => {
    const key = `${w}x${h}`;
    if (ditheredLogos.has(key)) return ditheredLogos.get(key);
    const canvas = createCanvas(w, h);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(logo, 0, 0, w, h);
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    // Grey level of every pixel, lightened: 0 = white, 1 = black ink
    const ink = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) {
        const lum = (0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]) / 255;
        ink[i] = LOGO_INK * Math.pow(1 - lum, LOGO_CURVE);
    }
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const i = y * w + x;
            const on = ink[i] >= 0.5;
            const err = ink[i] - (on ? 1 : 0);
            if (x + 1 < w) ink[i + 1] += err * 7 / 16;
            if (y + 1 < h) {
                if (x > 0) ink[i + w - 1] += err * 3 / 16;
                ink[i + w] += err * 5 / 16;
                if (x + 1 < w) ink[i + w + 1] += err * 1 / 16;
            }
            const v = on ? 0 : 255;
            d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v;
            d[i * 4 + 3] = 255;
        }
    }
    ctx.putImageData(img, 0, 0);
    ditheredLogos.set(key, canvas);
    return canvas;
};

// 203 dpi printer: 8 dots per mm; CSS px of the HTML templates are 96 per inch
const MM = 8;
const PX = 203 / 96;
const PAPER = {
    '58': { width: 384, font: 12 * PX },
    '80': { width: 576, font: 13 * PX },
};
const LINE = 1.3; // line height, as in the HTML templates
// DejaVu vertical metrics (em): baseline position inside a line box
const ASCENT = 0.928;
const CONTENT = 1.164;

// ------------------------------------------------------------------ layout
//
// A receipt is a list of blocks:
//   { type: 'logo', size }                             — size: share of the paper width (default 0.6)
//   { type: 'text', runs, align: 'start'|'center', dir }  — wraps by words; dir 'rtl' for
//                                                      one right-to-left line in a Russian receipt
//   { type: 'hr' }                                     — dashed line
//   { type: 'row', left: [runs, runs…], right: run, padTop }  — text + amount at the end
//   { type: 'table', rows: [{ cells: [runs, run, run…], padTop } | { hr: true }] }
//                                                      — columns: the first one wraps, the others
//                                                      are as wide as their widest cell, aligned to the end
//   { type: 'frame', blocks }                          — thick frame (cancellations)
//   { type: 'space', h }
// A run is { text, scale, bold, italic, nowrap, spacing }; scale is relative to the base size.

const run = (text, opts = {}) => ({ text: String(text ?? ''), scale: 1, ...opts });

// fontScale shrinks or enlarges all text of the receipt at once;
// allBold draws every run in the bold face
const renderBlocks = async (blocks, { paper = '58', rtl = false, fontScale = 1, allBold = false } = {}) => {
    const p = PAPER[paper] || PAPER['58'];
    const base = p.font * fontScale;
    const W = p.width;
    const logo = await getLogo();
    const measure = createCanvas(1, 1).getContext('2d');

    const fontOf = (r) => `${base * r.scale}px ${r.bold || allBold ? 'ReceiptSansBold' : r.italic ? 'ReceiptSansItalic' : 'ReceiptSans'}`;
    const widthOf = (ctx, r, text = r.text) => {
        ctx.font = fontOf(r);
        ctx.letterSpacing = r.spacing ? `${r.spacing * base * r.scale}px` : '0px';
        return ctx.measureText(text).width;
    };

    // Words of the runs laid into lines of at most `width`; nowrap runs stay whole
    const wrap = (runs, width) => {
        const lines = [];
        let line = [];
        let used = 0;
        const flush = () => {
            while (line.length && !line[line.length - 1].text.trim()) used -= line.pop().w; // trailing spaces
            lines.push(line);
            line = [];
            used = 0;
        };
        runs.forEach((r, rid) => {
            const parts = r.nowrap ? [r.text] : r.text.split(/(\s+)/).filter(Boolean);
            for (const text of parts) {
                const piece = { ...r, rid, text, w: widthOf(measure, r, text) };
                const space = !text.trim();
                if (space && !line.length) continue; // no spaces at the start of a line
                if (!space && line.length && used + piece.w > width) flush();
                line.push(piece);
                used += piece.w;
            }
        });
        if (line.length || !lines.length) flush();
        // Words of one run are joined back, so each run is drawn as a whole and
        // Skia orders mixed Hebrew/Latin text inside it correctly
        return lines.map(l => l.reduce((segs, piece) => {
            const last = segs[segs.length - 1];
            if (last && last.rid === piece.rid) {
                last.text += piece.text;
                last.w = widthOf(measure, last);
            } else segs.push({ ...piece });
            return segs;
        }, []));
    };

    // Direction of a run, like <bdi> in the HTML templates: by its first strong
    // letter; numbers, prices and signs alone read left to right
    const runDir = (text) => {
        const m = String(text).match(/[\u0590-\u05FF\u0600-\u06FF]|[A-Za-z\u00C0-\u024F\u0400-\u04FF]/);
        return m && /[\u0590-\u06FF]/.test(m[0]) ? 'rtl' : 'ltr';
    };

    const lineHeight = (line) => base * LINE * Math.max(1, ...line.map(r => r.scale));

    // Lay out to a list of draw calls with absolute positions; returns the bottom y
    const ops = [];
    const layout = (list, x0, x1, y) => {
        const width = x1 - x0;
        for (const b of list) {
            if (b.type === 'space') {
                y += b.h;
            } else if (b.type === 'logo') {
                if (!logo) continue;
                // Whole pixels: the dithered dots must land on printer dots one to one
                const w = Math.round(width * (b.size || 0.6));
                const h = Math.round(w * (logo.height / logo.width));
                ops.push({ kind: 'image', x: Math.round(x0 + (width - w) / 2), y: Math.round(y), w, h });
                y += h + 1.5 * MM;
            } else if (b.type === 'hr') {
                y += 2 * MM;
                ops.push({ kind: 'dash', x0, x1, y });
                y += 2 * MM;
            } else if (b.type === 'text') {
                for (const line of wrap(b.runs, width)) {
                    const lh = lineHeight(line);
                    ops.push({ kind: 'line', line, x0, x1, y, lh, align: b.align || 'start', rtl: b.dir ? b.dir === 'rtl' : rtl });
                    y += lh;
                }
            } else if (b.type === 'row') {
                // Amount column: no wrapping, 2 mm gap before it
                const right = b.right ? [{ ...b.right, w: widthOf(measure, b.right) }] : null;
                const rightW = right ? right[0].w + 2 * MM : 0;
                y += (b.padTop ?? 0.6) * MM;
                const top = y;
                let leftH = 0;
                for (const runs of b.left) {
                    for (const line of wrap(runs, width - rightW)) {
                        const lh = lineHeight(line);
                        ops.push({ kind: 'line', line, x0: rtl ? x0 + rightW : x0, x1: rtl ? x1 : x1 - rightW, y: top + leftH, lh, align: 'start', rtl });
                        leftH += lh;
                    }
                }
                let rightH = 0;
                if (right) {
                    rightH = lineHeight(right);
                    ops.push({ kind: 'line', line: right, x0, x1, y: top, lh: rightH, align: 'end', rtl });
                }
                y = top + Math.max(leftH, rightH) + 0.6 * MM;
            } else if (b.type === 'table') {
                const gap = 2 * MM;
                const cells = (row) => row.cells.slice(1).map(c => (c ? [{ ...c, w: widthOf(measure, c) }] : []));
                const cols = Math.max(...b.rows.filter(r => r.cells).map(r => r.cells.length));
                const widths = Array.from({ length: cols - 1 }, (_, i) => Math.max(0, ...b.rows
                    .filter(r => r.cells && r.cells[i + 1])
                    .map(r => widthOf(measure, r.cells[i + 1]))));
                const firstW = width - widths.reduce((s, w) => s + w + gap, 0);
                for (const row of b.rows) {
                    if (row.hr) {
                        y += 1.5 * MM;
                        ops.push({ kind: 'dash', x0, x1, y });
                        y += 1.5 * MM;
                        continue;
                    }
                    y += (row.padTop ?? 0.6) * MM;
                    const top = y;
                    let h = 0;
                    for (const line of wrap(row.cells[0], firstW)) {
                        const lh = lineHeight(line);
                        ops.push({ kind: 'line', line, x0, x1: x0 + firstW, y: top + h, lh, align: 'start', rtl: false });
                        h += lh;
                    }
                    let cx = x0 + firstW;
                    cells(row).forEach((line, i) => {
                        cx += gap + widths[i];
                        if (!line.length) return;
                        const lh = lineHeight(line);
                        ops.push({ kind: 'line', line, x0: cx - widths[i], x1: cx, y: top, lh, align: 'end', rtl: false });
                        h = Math.max(h, lh);
                    });
                    y = top + h + 0.6 * MM;
                }
            } else if (b.type === 'frame') {
                const border = 1.2 * MM;
                const top = y;
                const bottom = layout(b.blocks, x0 + border + 2 * MM, x1 - border - 2 * MM, y + border + 1.5 * MM)
                    + 1.5 * MM + border;
                ops.push({ kind: 'frame', x0, x1, y0: top, y1: bottom, border });
                y = bottom;
            }
        }
        return y;
    };

    const top = 2 * MM;
    const height = Math.ceil(layout(blocks, 0, W, top) + 6 * MM);

    const canvas = createCanvas(W, height);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, height);
    ctx.fillStyle = '#000000';
    ctx.strokeStyle = '#000000';
    ctx.textBaseline = 'alphabetic';

    for (const op of ops) {
        if (op.kind === 'image') {
            ctx.drawImage(ditheredLogo(logo, op.w, op.h), op.x, op.y);
        } else if (op.kind === 'dash') {
            ctx.save();
            ctx.lineWidth = 2;
            ctx.setLineDash([6, 5]);
            ctx.beginPath();
            ctx.moveTo(op.x0, op.y);
            ctx.lineTo(op.x1, op.y);
            ctx.stroke();
            ctx.restore();
        } else if (op.kind === 'frame') {
            const half = op.border / 2;
            ctx.lineWidth = op.border;
            ctx.strokeRect(op.x0 + half, op.y0 + half, op.x1 - op.x0 - op.border, op.y1 - op.y0 - op.border);
        } else if (op.kind === 'line') {
            // Runs are drawn one after another from the start edge (right in Hebrew);
            // each run is isolated, like <bdi> in the HTML templates
            const total = op.line.reduce((s, r) => s + r.w, 0);
            const free = op.x1 - op.x0 - total;
            let offset = op.align === 'center' ? free / 2 : op.align === 'end' ? free : 0;
            for (const r of op.line) {
                ctx.font = fontOf(r);
                ctx.letterSpacing = r.spacing ? `${r.spacing * base * r.scale}px` : '0px';
                const size = base * r.scale;
                const baseline = op.y + (op.lh - size * CONTENT) / 2 + size * ASCENT;
                ctx.direction = runDir(r.text);
                // textAlign 'left' with the run's own direction: x is always the left edge
                ctx.textAlign = 'left';
                const x = op.rtl ? op.x1 - offset - r.w : op.x0 + offset;
                ctx.fillText(r.text, x, baseline);
                offset += r.w;
            }
        }
    }
    return canvas.toBuffer('image/png');
};

// ------------------------------------------------------------------ receipts

const MUTED = 0.9; // ".muted" in the HTML templates is a smaller size, not grey

const billPng = (table, lang = 'RU', paper = '58') => {
    const t = TEXT[lang] || TEXT.RU;
    const rows = groupForBill(table.items, lang).map(g => ({
        type: 'row',
        left: [
            [run(g.title), ...(g.cap ? [run(' '), run(g.cap, { scale: MUTED, nowrap: true })] : [])],
            [run(`${g.qty} × ${money(g.price)}`, { scale: MUTED })],
        ],
        right: run(money(g.qty * g.price)),
    }));
    return renderBlocks([
        { type: 'logo', size: 0.3 },
        { type: 'text', align: 'center', runs: [run('Stalkers Social Club', { scale: 1.35, bold: true })] },
        { type: 'text', align: 'center', runs: [run(t.address, { scale: MUTED })] },
        { type: 'text', align: 'center', runs: [run('054-557-4713', { scale: MUTED })] },
        { type: 'hr' },
        { type: 'text', align: 'center', runs: [run(t.bill, { bold: true })] },
        { type: 'text', runs: [run(`${t.table}: `), run(table.name, { bold: true })] },
        { type: 'text', runs: [run(`${t.date}: `, { scale: MUTED }), run(formatDate(table.closedAt || new Date(), lang), { scale: MUTED })] },
        { type: 'hr' },
        ...rows,
        { type: 'hr' },
        { type: 'row', padTop: 1.5, left: [[run(t.total, { bold: true, scale: 1.25 })]], right: run(money(tableTotal(table)), { bold: true, scale: 1.25 }) },
        { type: 'text', align: 'center', runs: [run(t.noService, { bold: true })] },
        { type: 'hr' },
        { type: 'text', align: 'center', runs: [run(t.thanks)] },
    ], { paper, rtl: lang === 'HE', allBold: true }); // thin regular text prints too pale for guests
};

// Kitchen/bar tickets are always in Russian. A cancellation is in a thick frame
// with a large "ОТМЕНА" and minus quantities.
// Waiter printed next to the table: the one saved with the ticket, else the table's current one
const waiterOf = (table, ticket) => ticket.waiter || table.waiter || '';

const ticketPng = (table, ticket, paper = '58') => {
    const cancel = Boolean(ticket.cancel);
    // Lines are large so the cook/bartender reads them from a distance; the volume
    // is in the same font as the title. The station name is small.
    const ITEM = 1.8;
    const rows = ticket.items.map(i => ({
        type: 'row',
        left: [
            [run(i.title, { bold: true, scale: ITEM }), ...(i.cap ? [run(' ', { scale: ITEM }), run(i.cap, { bold: true, scale: ITEM, nowrap: true })] : [])],
            ...(i.ice ? [[run('+ ЛЁД', { scale: ITEM })]] : []),
            ...(i.comment ? [[run(i.comment, { scale: 1.8, italic: true })]] : []),
        ],
        right: run(`${cancel ? '− ' : '× '}${i.qty}`, { scale: 2, bold: true }),
    }));
    const cancelTitle = { type: 'text', align: 'center', runs: [run('ОТМЕНА', { scale: 2.2, bold: true, spacing: 0.12 })] };
    const inner = [
        ...(cancel ? [cancelTitle] : []),
        { type: 'text', align: 'center', runs: [run(STATION_TITLE[ticket.station], { scale: 0.8, bold: true })] },
        { type: 'text', align: 'center', runs: [run(`${cancel ? 'Отмена' : 'Заказ'} №${ticket.number}`)] },
        { type: 'hr' },
        { type: 'text', runs: [run(`Стол: ${table.name}${waiterOf(table, ticket) ? ` · ${waiterOf(table, ticket)}` : ''}`, { scale: 1.2, bold: true })] },
        { type: 'text', runs: [run(formatDate(ticket.createdAt || new Date(), 'RU'), { scale: MUTED })] },
        { type: 'hr' },
        ...rows,
        { type: 'hr' },
        ...(cancel ? [cancelTitle] : []),
    ];
    return renderBlocks(cancel ? [{ type: 'frame', blocks: inner }] : inner, { paper });
};

// Test receipt from /orders/printers: checks the connection, paper width,
// Cyrillic, Hebrew, the logo and the cutter.
const testPng = (printer, paper = '58') => {
    const roles = (printer.roles || []).map(r => ROLE_TITLE[r]).join(', ') || 'ничего (роли не выбраны)';
    return renderBlocks([
        { type: 'logo' },
        { type: 'text', align: 'center', runs: [run('Пробная печать', { scale: 1.6, bold: true })] },
        { type: 'hr' },
        { type: 'text', runs: [run('Принтер: '), run(printer.name, { bold: true })] },
        { type: 'text', runs: [run(`Компьютер: ${printer.computer || '—'}`)] },
        { type: 'text', runs: [run(`Печатает: ${roles}`)] },
        { type: 'text', runs: [run(`Лента: ${paper} мм`)] },
        { type: 'text', runs: [run(formatDate(new Date(), 'RU'), { scale: MUTED })] },
        { type: 'hr' },
        { type: 'text', runs: [run('English: Stalkers Social Club')] },
        { type: 'text', dir: 'rtl', runs: [run('עברית: תודה רבה!')] },
        { type: 'text', runs: [run('Кириллица: Ёжик съел щи ₪')] },
        { type: 'hr' },
    ], { paper });
};

// Sales of the day for the kitchen or bar: no logo, only the print time.
// report — { rows: [{ title, cap, price, qty, sum }], qty, total } (see stationReport).
const reportPng = (station, report, printedAt, paper = '80') => {
    // Columns: name — price — quantity — sum
    const head = (text) => run(text, { bold: true, scale: MUTED });
    const rows = report.rows.map(r => ({
        cells: [
            [run(r.title), ...(r.cap ? [run(' '), run(r.cap, { nowrap: true })] : [])],
            run(money(r.price)),
            run(String(r.qty)),
            run(money(r.sum)),
        ],
    }));
    const big = { bold: true, scale: 1.15 };
    return renderBlocks([
        { type: 'text', align: 'center', runs: [run(REPORT_TITLE[station], { bold: true })] },
        { type: 'text', align: 'center', runs: [run(`Напечатано: ${formatDate(printedAt, 'RU')}`, { scale: MUTED })] },
        { type: 'hr' },
        {
            type: 'table',
            rows: [
                { cells: [[head('Название')], head('Цена'), head('Кол-во'), head('Сумма')], padTop: 0 },
                { hr: true },
                ...(rows.length ? rows : [{ cells: [[run('Продаж нет')]] }]),
                { hr: true },
                { cells: [[run('Итого', big)], null, run(String(report.qty), big), run(money(report.total), big)], padTop: 0.8 },
            ],
        },
        { type: 'hr' },
    ], { paper });
};

module.exports = { billPng, ticketPng, testPng, reportPng };
