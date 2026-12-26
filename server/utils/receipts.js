// HTML templates for receipts (58 mm or 80 mm paper), used to view and print a bill
// or a ticket from the site in a browser: a page opened with ?print=1 calls
// window.print() itself; in the browser print dialog pick the thermal printer and
// margins "None". Printers served by print-agent get an image drawn on the server
// instead (receiptImage.js), with the same layout.

const fs = require('fs');
const path = require('path');

// Logo for the bill header: a small grayscale copy of public/images/logo.png,
// embedded into the bill file so it opens and prints without external links.
const LOGO_SRC = (() => {
    try {
        const file = fs.readFileSync(path.join(__dirname, '..', 'assets', 'logo-receipt.png'));
        return `data:image/png;base64,${file.toString('base64')}`;
    } catch {
        return null; // no file — the bill is printed without the logo
    }
})();

const PAPER = {
    '58': { page: '58mm', body: '48mm', font: '12px' },
    '80': { page: '80mm', body: '72mm', font: '13px' },
};

const TEXT = {
    RU: {
        bill: 'Счёт', table: 'Стол', date: 'Дата', qty: 'Кол-во', total: 'Итого',
        noService: 'Обслуживание не включено',
        thanks: 'Спасибо! Ждём вас снова', address: 'г. Беэр-Шева, ул. Бейт Эшель 17',
    },
    EN: {
        bill: 'Bill', table: 'Table', date: 'Date', qty: 'Qty', total: 'Total',
        noService: 'Service not included',
        thanks: 'Thank you! See you again', address: 'Beer-Sheva, Beit Eshel 17',
    },
    HE: {
        bill: 'חשבון', table: 'שולחן', date: 'תאריך', qty: 'כמות', total: 'סה"כ',
        noService: 'לא כולל שירות',
        thanks: 'תודה רבה! נשמח לראותכם שוב', address: 'באר שבע, רח\' בית אשל 17',
    },
};

const LOCALE = { RU: 'ru-RU', EN: 'en-GB', HE: 'he-IL' };
const STATION_TITLE = { kitchen: 'КУХНЯ', bar: 'БАР' };

const escapeHtml = (value) => String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const formatDate = (date, lang) => new Date(date).toLocaleString(LOCALE[lang] || 'ru-RU', {
    timeZone: 'Asia/Jerusalem',
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
});

const money = (n) => `${Math.round(n * 100) / 100} ₪`;

const lineTitle = (line, lang) => {
    const suffix = { RU: 'Ru', EN: 'En', HE: 'He' }[lang] || 'Ru';
    return line[`title${suffix}`] || line.titleRu || line.titleEn || line.titleHe || '';
};

const lineTotal = (line) => line.price * line.qty;
const tableTotal = (table) => table.items.reduce((sum, line) => sum + lineTotal(line), 0);

const page = ({ title, lang, paper, body }) => {
    const p = PAPER[paper] || PAPER['58'];
    const dir = lang === 'HE' ? 'rtl' : 'ltr';
    return `<!doctype html>
<html lang="${(lang || 'RU').toLowerCase()}" dir="${dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
  @page { size: ${p.page} auto; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #fff; color: #000; }
  body { width: ${p.body}; margin: 0 auto; padding: 2mm 0 6mm;
         font: ${p.font}/1.3 Arial, "Helvetica Neue", sans-serif; }
  h1 { font-size: 1.35em; margin: 0 0 1mm; text-align: center; }
  .logo { display: block; width: 60%; height: auto; margin: 0 auto 1.5mm; }
  .logo.small { width: 30%; } /* bill: half-size logo */
  .center { text-align: center; }
  .nw { white-space: nowrap; }
  .muted { font-size: .9em; }
  .big { font-size: 1.6em; font-weight: bold; }
  hr { border: 0; border-top: 1px dashed #000; margin: 2mm 0; }
  table { width: 100%; border-collapse: collapse; }
  td { vertical-align: top; padding: .6mm 0; }
  td.num { text-align: end; white-space: nowrap; padding-inline-start: 2mm; }
  .total td { font-weight: bold; font-size: 1.25em; padding-top: 1.5mm; }
  .note { font-size: .9em; font-style: italic; }
  .station { font-size: .8em; font-weight: bold; }
  .item td { font-size: 1.8em; }
  .item td.num { font-size: 2em; font-weight: bold; }
  .item .note { font-size: 1em; } /* comment as large as the item */
  .cancel { border: 1.2mm solid #000; padding: 1.5mm 2mm; }
  .cancel-title { font-size: 2.2em; font-weight: 900; letter-spacing: .12em; text-align: center; line-height: 1.1; }
  @media screen { body { margin: 8px auto; box-shadow: 0 0 0 1px #ccc; padding: 3mm; } }
</style>
<script>
  if (new URLSearchParams(location.search).has('print')) {
    window.addEventListener('load', function () { window.print(); });
  }
</script>
</head>
<body>
${body}
</body>
</html>
`;
};

// Identical lines (same title, variant and price) are merged into one bill row.
const groupForBill = (items, lang) => {
    const groups = new Map();
    for (const line of items) {
        const title = lineTitle(line, lang);
        const key = `${title}\u0000${line.cap || ''}\u0000${line.price}`;
        const g = groups.get(key);
        if (g) g.qty += line.qty;
        else groups.set(key, { title, cap: line.cap || '', price: line.price, qty: line.qty });
    }
    return [...groups.values()];
};

const renderBill = (table, lang = 'RU', paper = '58') => {
    const t = TEXT[lang] || TEXT.RU;
    const rows = groupForBill(table.items, lang).map(g => `
<tr>
  <td><bdi>${escapeHtml(g.title)}</bdi>${g.cap ? ` <bdi class="muted nw">${escapeHtml(g.cap)}</bdi>` : ''}<br>
      <bdi class="muted">${g.qty} × ${money(g.price)}</bdi></td>
  <td class="num"><bdi>${money(g.qty * g.price)}</bdi></td>
</tr>`).join('');

    // The whole bill is bold: thin regular text prints too pale on thermal paper
    const body = `<div style="font-weight: bold">${LOGO_SRC ? `
<img class="logo small" src="${LOGO_SRC}" alt="Stalkers Social Club">` : ''}
<h1>Stalkers Social Club</h1>
<div class="center muted">${escapeHtml(t.address)}<br>054-557-4713</div>
<hr>
<div class="center"><b>${escapeHtml(t.bill)}</b></div>
<div>${escapeHtml(t.table)}: <b><bdi>${escapeHtml(table.name)}</bdi></b></div>
<div class="muted">${escapeHtml(t.date)}: <bdi>${escapeHtml(formatDate(table.closedAt || new Date(), lang))}</bdi></div>
<hr>
<table>${rows}
  <tr><td colspan="2"><hr></td></tr>
  <tr class="total"><td>${escapeHtml(t.total)}</td><td class="num"><bdi>${money(tableTotal(table))}</bdi></td></tr>
</table>
<div class="center"><b>${escapeHtml(t.noService)}</b></div>
<hr>
<div class="center">${escapeHtml(t.thanks)}</div>
</div>`;

    return page({ title: `${t.bill} — ${table.name}`, lang, paper, body });
};

// Kitchen/bar tickets are always in Russian — an internal document for staff.
// A cancellation is printed in a thick frame with a large "ОТМЕНА" and minus quantities.
const renderTicket = (table, ticket, paper = '58') => {
    const cancel = Boolean(ticket.cancel);
    const rows = ticket.items.map(i => `
<tr class="item">
  <td><b>${escapeHtml(i.title)}</b>${i.cap ? ` <b class="nw">${escapeHtml(i.cap)}</b>` : ''}
      ${i.ice ? '<br>+ ЛЁД' : ''}
      ${i.comment ? `<br><span class="note">${escapeHtml(i.comment)}</span>` : ''}</td>
  <td class="num">${cancel ? '− ' : '× '}${i.qty}</td>
</tr>`).join('');

    const inner = `${cancel ? '<div class="cancel-title">ОТМЕНА</div>' : ''}
<div class="center station">${STATION_TITLE[ticket.station]}</div>
<div class="center">${cancel ? 'Отмена' : 'Заказ'} №${ticket.number}</div>
<hr>
<div style="font-size: 1.2em"><b>Стол: ${escapeHtml(table.name)}${(ticket.waiter || table.waiter) ? ` · ${escapeHtml(ticket.waiter || table.waiter)}` : ''}</b></div>
<div class="muted">${escapeHtml(formatDate(ticket.createdAt || new Date(), 'RU'))}</div>
<hr>
<table>${rows}</table>
<hr>${cancel ? '\n<div class="cancel-title">ОТМЕНА</div>' : ''}`;

    const body = cancel ? `<div class="cancel">${inner}</div>` : inner;
    const title = `${cancel ? 'ОТМЕНА — ' : ''}${STATION_TITLE[ticket.station]} — ${table.name}`;
    return page({ title, lang: 'RU', paper, body });
};

const ROLE_TITLE = { kitchen: 'кухня', bar: 'бар', bills: 'счета' };

// Test receipt from /orders/printers: checks the connection, paper width,
// Cyrillic, Hebrew, the logo and the cutter.
const renderTest = (printer, paper = '58') => {
    const roles = (printer.roles || []).map(r => ROLE_TITLE[r]).join(', ') || 'ничего (роли не выбраны)';
    const body = `${LOGO_SRC ? `<div class="center"><img class="logo" src="${LOGO_SRC}" alt=""></div>` : ''}
<div class="center big">Пробная печать</div>
<hr>
<div>Принтер: <b>${escapeHtml(printer.name)}</b></div>
<div>Компьютер: ${escapeHtml(printer.computer || '—')}</div>
<div>Печатает: ${escapeHtml(roles)}</div>
<div>Лента: ${escapeHtml(paper)} мм</div>
<div class="muted">${escapeHtml(formatDate(new Date(), 'RU'))}</div>
<hr>
<div>English: Stalkers Social Club</div>
<div dir="rtl">עברית: תודה רבה!</div>
<div>Кириллица: Ёжик съел щи ₪</div>
<hr>`;
    return page({ title: `Пробная печать — ${printer.name}`, lang: 'RU', paper, body });
};

// Sales of the day for the kitchen or bar: items sent minus cancelled, with the
// print time only. report — { rows: [{ title, cap, price, qty, sum }], qty, total }.
const REPORT_TITLE = { kitchen: 'Кухня', bar: 'Бар' };
const renderReport = (station, report, printedAt, paper = '80') => {
    const rows = report.rows.map(r => `
<tr>
  <td>${escapeHtml(r.title)}${r.cap ? ` <span class="nw">${escapeHtml(r.cap)}</span>` : ''}</td>
  <td class="num">${money(r.price)}</td>
  <td class="num">${r.qty}</td>
  <td class="num">${money(r.sum)}</td>
</tr>`).join('');
    const body = `<div class="center"><b>${REPORT_TITLE[station]}</b></div>
<div class="center muted">Напечатано: ${escapeHtml(formatDate(printedAt, 'RU'))}</div>
<hr>
<table>
  <tr class="muted"><th align="start">Название</th><th class="num">Цена</th><th class="num">Кол-во</th><th class="num">Сумма</th></tr>
  <tr><td colspan="4"><hr></td></tr>${rows || '\n  <tr><td colspan="4">Продаж нет</td></tr>'}
  <tr><td colspan="4"><hr></td></tr>
  <tr class="total"><td>Итого</td><td></td><td class="num">${report.qty}</td><td class="num">${money(report.total)}</td></tr>
</table>
<hr>`;
    return page({ title: `Продажи за день — ${REPORT_TITLE[station]}`, lang: 'RU', paper, body });
};

module.exports = {
    renderBill, renderTicket, renderTest, renderReport, REPORT_TITLE, tableTotal, PAPER,
    // shared with receiptImage.js
    groupForBill, formatDate, money, TEXT, STATION_TITLE, ROLE_TITLE,
};
