// Menu as an A4 PDF, in two styles:
//  - 'design': the site's style — dark leather header with the emblem, red accents,
//    headings in Rye, the Wild West "saloon" face closest to the logo lettering. The page itself stays white,
//    so a colour print doesn't use a lot of ink.
//  - 'plain': for staff use — black-and-white, compact: one continuous table per
//    group (Fluids, Solid Fuel…) with its sections as grey rows, no descriptions.
// No item pictures in either.
// Built on every request from the current menu, so the file is always up to date.
const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const bidiFactory = require('bidi-js');

const bidi = bidiFactory();
const LANGS = ['RU', 'EN', 'HE'];
const STYLES = ['design', 'plain'];
// Paper: A3 is the same layout as A4, enlarged √2 times (exactly A4 → A3), on as many sheets
const PAPERS = { A4: { size: 'A4', scale: 1 }, A3: { size: 'A3', scale: Math.SQRT2 } };

// DejaVu Sans covers Latin, Cyrillic, Hebrew and the ₪ sign in one font
const FONT_DIR = path.dirname(require.resolve('dejavu-fonts-ttf/package.json'));
const FONT = path.join(FONT_DIR, 'ttf', 'DejaVuSans.ttf');
const FONT_BOLD = path.join(FONT_DIR, 'ttf', 'DejaVuSans-Bold.ttf');
// Heading fonts. Rye (saloon style, like the logo) has Latin letters only, so Cyrillic
// headings fall back to Kelly Slab (slab serifs, the closest free Cyrillic face) and
// Hebrew ones to DejaVu Sans Bold.
const ASSETS = path.join(__dirname, '..', 'assets');
const FONT_WESTERN = path.join(ASSETS, 'fonts', 'Rye-Regular.ttf');
const FONT_SLAB = path.join(ASSETS, 'fonts', 'KellySlab-Regular.ttf');
// Item names, descriptions, volumes and prices of the design style: Rubik, a rounder,
// heavier face that reads better in a dim bar; it has Latin, Cyrillic and Hebrew.
// Static weights cut from the variable Google Fonts file (OFL-Rubik.txt).
const FONT_ITEM = path.join(ASSETS, 'fonts', 'Rubik-Medium.ttf');
const FONT_BODY = path.join(ASSETS, 'fonts', 'Rubik-Regular.ttf');
const FONT_PRICE = path.join(ASSETS, 'fonts', 'Rubik-SemiBold.ttf');
// Relative sizes, so headings in different fonts look about the same size
const HEAD_SCALE = { western: 0.82, slab: 1, bold: 0.78 };
// Small copies of public/images/logo.png and the site's leather texture
const LOGO = fs.readFileSync(path.join(ASSETS, 'logo-menu.png'));
const TEXTURE = fs.readFileSync(path.join(ASSETS, 'texture-menu.jpg'));

const TYPES = [
    { type: 'bar', RU: 'Жидкое топливо', EN: 'Fluids', HE: 'נוזלים' },
    { type: 'food', RU: 'Твердое топливо', EN: 'Solid Fuel', HE: 'דלק מוצק' },
    { type: 'dessert', RU: 'Сладкое топливо', EN: 'Sweet Fuel', HE: 'דלק מתוק' },
];

const TEXT = {
    RU: { title: 'Меню', price: 'Цена', more: 'продолжение', empty: 'В меню нет позиций' },
    EN: { title: 'Menu', price: 'Price', more: 'continued', empty: 'The menu is empty' },
    HE: { title: 'תפריט', price: 'מחיר', more: 'המשך', empty: 'התפריט ריק' },
};
const SUFFIX = { RU: 'Ru', EN: 'En', HE: 'He' };
const CLUB = 'Stalkers Social Club';

// Page geometry, in points (A4 = 595.28 × 841.89)
const MARGIN = 36;
const PAGE_W = 595.28;
const PAGE_H = 841.89;
const BOTTOM = PAGE_H - MARGIN; // no footer
const CONTENT_W = PAGE_W - 2 * MARGIN;
const ROW_H = 19;
const HEAD_H = 22;       // section head row
const PAD = 6;
const PRICE_COL_W = 92;
const FONT_SIZE = 10.5;
const MIN_FONT_SIZE = 8;
const DESC_SIZE = 8.5;   // item description under the name
const DESC_LINE_H = 11;
const BAND_H = 118;      // header band on the first page
const STRIP_H = 30;      // header strip on the next pages
const GROUP_H = 36;      // group title ("Fluids", "Solid Fuel"…) with the gap under it

// Site colours
const COLOR = {
    text: '#1a1a1a',
    muted: '#666666',
    line: '#dddddd',
    zebra: '#f5f3f1',
    grid: '#999999',     // plain style: table borders
    plainHead: '#e6e6e6',
    dark: '#2a2a2a',
    accent: '#e53935',
    onDark: '#f5f5f5',
    onDarkMuted: '#bdbdbd',
};

// Visual order for right-to-left text: pdfkit draws characters left to right,
// so Hebrew runs are reversed here (numbers and Latin words stay readable).
// Brackets inside right-to-left runs are drawn mirrored, "(" ↔ ")".
const MIRROR = { '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '<': '>', '>': '<', '«': '»', '»': '«' };

const toVisual = (text, rtl) => {
    const s = String(text ?? '');
    if (!rtl || !s) return s;
    const levels = bidi.getEmbeddingLevels(s, 'rtl');
    // Mirroring is done here by level: bidi-js's getMirroredCharactersMap returned
    // nothing for plain parentheses in tests.
    const chars = s.split('').map((ch, i) => ((levels.levels[i] & 1) && MIRROR[ch]) || ch);
    for (const [start, end] of bidi.getReorderSegments(s, levels)) {
        const part = chars.slice(start, end + 1).reverse();
        chars.splice(start, part.length, ...part);
    }
    return chars.join('');
};

const pick = (obj, field, lang) => obj[`${field}${SUFFIX[lang]}`]
    || obj[`${field}Ru`] || obj[`${field}En`] || obj[`${field}He`] || '';

const hasPrice = (v) => v !== null && v !== undefined && v !== '';

// Variants of an item with a price: [{ cap, cost }]
const variantsOf = (item) => [1, 2, 3]
    .filter(n => hasPrice(item[`cost${n}`]))
    .map(n => ({ cap: String(item[`cap${n}`] || '').replace(/\s+/g, ' ').trim(), cost: item[`cost${n}`] }));

// Sizes of the item rows (points): row height, name, description, the description's
// line height and the top of its first line inside the row.
// BASE is the original size; the design style tries the larger steps, from the largest,
// and keeps the first one that needs no more pages than BASE (see buildMenuPdf).
// The current menu fills 4 pages: taller rows add a page, so the steps that fit it
// keep the 19 pt row and only enlarge the text.
const BASE_SIZES = { rowH: ROW_H, name: FONT_SIZE, desc: DESC_SIZE, descLine: DESC_LINE_H, descTop: ROW_H - 3 };
const SIZE_STEPS = [
    { rowH: 22, name: 12.5, desc: 10, descLine: 12.5, descTop: 19 },
    { rowH: 19, name: 12, desc: 9.5, descLine: 12, descTop: 17.5 },
    { rowH: 19, name: 11.5, desc: 9.5, descLine: 11.5, descTop: 17 },
    { rowH: 19, name: 11, desc: 9, descLine: 11, descTop: 16.5 },
];

// Draw the menu with the given item row sizes; returns the document and its page count
const renderMenuPdf = (sectionsByType, lang, style, sizes, paper = 'A4') => {
    const plain = style === 'plain';
    // Section head row: lower in the compact plain style
    const headH = plain ? ROW_H : HEAD_H;
    const rtl = lang === 'HE';
    const t = TEXT[lang];
    const v = (s) => toVisual(s, rtl);

    const doc = new PDFDocument({
        size: PAPERS[paper].size, margin: MARGIN,
        info: { Title: `${CLUB} — ${t.title}`, Author: CLUB },
    });
    // Everything is laid out in A4 points; on A3 every page is drawn enlarged
    const { scale } = PAPERS[paper];
    if (scale !== 1) {
        doc.scale(scale);
        doc.on('pageAdded', () => doc.scale(scale));
    }
    // Images are opened once per document: pdfkit embeds a Buffer again on every
    // doc.image() call, which made the file 4× bigger with a strip on every page.
    const logo = doc.openImage(LOGO);
    const texture = doc.openImage(TEXTURE);
    doc.registerFont('regular', FONT);
    doc.registerFont('bold', FONT_BOLD);
    doc.registerFont('slab', FONT_SLAB);
    doc.registerFont('western', FONT_WESTERN);
    doc.registerFont('item', FONT_ITEM);
    doc.registerFont('body', FONT_BODY);
    doc.registerFont('price', FONT_PRICE);
    // Fonts of the item rows: Rubik in the design style, DejaVu in the plain one
    const F = plain
        ? { name: 'regular', desc: 'regular', price: 'bold', soft: COLOR.muted }
        : { name: 'item', desc: 'body', price: 'price', soft: '#444444' };
    // Item row sizes: the plain style always uses the base ones
    const R = plain ? BASE_SIZES : sizes;
    let pages = 1;
    // fontkit reverses whole strings it detects as Hebrew, which breaks Latin words
    // and numbers inside them. Text is put into visual order by toVisual() instead,
    // so fontkit is told to lay every string out left to right as given.
    const fonts = {};
    for (const name of ['regular', 'bold', 'slab', 'western', 'item', 'body', 'price']) {
        doc.font(name);
        const fk = doc._font.font;
        const layout = fk.layout.bind(fk);
        fk.layout = (text, features) => layout(text, features, 'latn', undefined, 'ltr');
        fonts[name] = fk;
    }
    const covers = (name, text) => [...text].every(ch => /\s/.test(ch) || fonts[name].hasGlyphForCodePoint(ch.codePointAt(0)));

    // Heading font for a given text: Rye when it has all the letters, else Kelly Slab
    // (Cyrillic), else DejaVu Sans Bold (Hebrew). The plain style uses only DejaVu.
    const headFont = (text) => {
        if (plain) return 'bold';
        if (covers('western', text)) return 'western';
        if (covers('slab', text)) return 'slab';
        return 'bold';
    };
    // Headings are set in capitals (no effect on Hebrew)
    const caps = (text) => (plain ? text : text.toUpperCase());
    // Set the heading font for text at a base size; returns the font name
    const useHead = (text, base) => {
        const f = headFont(text);
        doc.font(f).fontSize(base * (plain ? 1 : HEAD_SCALE[f]));
        return f;
    };

    // Draw one line of text inside [left, right], vertically centred in a row of
    // height h; align is 'start' or 'end' in reading direction. Too long text is
    // shrunk, then cut with "…". ltr: true keeps the text left to right even in
    // Hebrew (volumes and prices: "50 ml", "30 ₪").
    const cellText = (text, left, right, y0, {
        font = 'regular', size = FONT_SIZE, color = COLOR.text, align = 'start', ltr = false, h = ROW_H,
    } = {}) => {
        const vis0 = ltr ? (s) => s : v;
        const avail = right - left - 2 * PAD;
        let s = String(text ?? '');
        let fs = size;
        doc.font(font).fontSize(fs);
        while (doc.widthOfString(vis0(s)) > avail && fs > MIN_FONT_SIZE) doc.fontSize(fs -= 0.5);
        while (doc.widthOfString(vis0(s)) > avail && s.length > 1) s = `${s.slice(0, -2)}…`;
        const vis = vis0(s);
        const w = doc.widthOfString(vis);
        const atLeft = (align === 'start') !== rtl;
        const x = atLeft ? left + PAD : right - PAD - w;
        doc.fillColor(color).text(vis, x, y0 + (h - doc.currentLineHeight()) / 2, { lineBreak: false });
        return w;
    };

    // Text centred horizontally around cx, its top at y0
    const centered = (text, cx, y0, font, size, color) => {
        doc.font(font).fontSize(size);
        const w = doc.widthOfString(text);
        doc.fillColor(color).text(text, cx - w / 2, y0, { lineBreak: false });
        return w;
    };

    // Dark leather panel, like the site's background
    const leather = (x, y0, w, h, radius) => {
        doc.save();
        doc.roundedRect(x, y0, w, h, radius).clip();
        doc.image(texture, x, y0, { cover: [w, h], align: 'center', valign: 'center' });
        doc.rect(x, y0, w, h).fillOpacity(0.35).fillColor('#000000').fill();
        doc.restore();
        doc.fillOpacity(1);
    };

    let y = MARGIN;

    // ---- plain style: one line "Stalkers Social Club — Menu" with a black rule
    const plainHeader = () => {
        doc.font('bold').fontSize(16);
        const title = v(`${CLUB} — ${t.title}`);
        const w = doc.widthOfString(title);
        doc.fillColor('#000000').text(title, rtl ? PAGE_W - MARGIN - w : MARGIN, y, { lineBreak: false });
        y += doc.currentLineHeight() + 4;
        doc.moveTo(MARGIN, y).lineTo(PAGE_W - MARGIN, y).lineWidth(1.5).strokeColor('#000000').stroke();
        y += 12;
    };

    // ---- first page: leather band with the emblem, club name and "Menu"
    const header = () => {
        if (plain) return plainHeader();
        const x = MARGIN;
        leather(x, y, CONTENT_W, BAND_H, 8);
        // the emblem on the start side, the text centred in the rest of the band
        const logoH = BAND_H - 16;
        const logoW = logoH * (1983 / 2048); // logo.png proportions
        const logoX = rtl ? x + CONTENT_W - 12 - logoW : x + 12;
        doc.image(logo, logoX, y + 8, { height: logoH });
        const textL = rtl ? x + 16 : logoX + logoW + 12;
        const textR = rtl ? logoX - 12 : x + CONTENT_W - 16;
        const cx = (textL + textR) / 2;
        // Club name, shrunk if it doesn't fit next to the emblem
        const club = CLUB.toUpperCase();
        let size = 32 * HEAD_SCALE.western;
        doc.font('western').fontSize(size);
        while (doc.widthOfString(club) > textR - textL - 10 && size > 12) doc.fontSize(size -= 0.5);
        centered(club, cx, y + 24, 'western', size, COLOR.onDark);
        // "Menu" in light letters between two red rules
        const title = v(caps(t.title));
        useHead(title, 24);
        const tw = doc.widthOfString(title);
        const ty = y + 68;
        doc.fillColor(COLOR.onDark).text(title, cx - tw / 2, ty, { lineBreak: false });
        const ry = ty + doc.currentLineHeight() / 2;
        doc.lineWidth(1.2).strokeColor(COLOR.accent);
        doc.moveTo(textL + 10, ry).lineTo(cx - tw / 2 - 12, ry).stroke();
        doc.moveTo(cx + tw / 2 + 12, ry).lineTo(textR - 10, ry).stroke();
        y += BAND_H;
        // red edge under the band
        doc.rect(x + 8, y - 3, CONTENT_W - 16, 3).fillColor(COLOR.accent).fill();
        y += 16;
    };

    // ---- next pages: a thin leather strip with a small emblem
    const strip = () => {
        leather(MARGIN, y, CONTENT_W, STRIP_H, 5);
        const logoH = STRIP_H - 6;
        const logoW = logoH * (1983 / 2048);
        const logoX = rtl ? MARGIN + CONTENT_W - 8 - logoW : MARGIN + 8;
        doc.image(logo, logoX, y + 3, { height: logoH });
        doc.font('western').fontSize(14 * HEAD_SCALE.western);
        const club = CLUB.toUpperCase();
        const cw = doc.widthOfString(club);
        const tx = rtl ? logoX - 10 - cw : logoX + logoW + 10;
        doc.fillColor(COLOR.onDark).text(club, tx, y + (STRIP_H - doc.currentLineHeight()) / 2, { lineBreak: false });
        const title = v(caps(t.title));
        useHead(title, 13);
        const tw = doc.widthOfString(title);
        const mx = rtl ? MARGIN + 12 : MARGIN + CONTENT_W - 12 - tw;
        doc.fillColor(COLOR.onDark).text(title, mx, y + (STRIP_H - doc.currentLineHeight()) / 2, { lineBreak: false });
        y += STRIP_H + 14;
    };

    // Group whose sections are being drawn: its title is repeated at the top of
    // every page the group continues on
    let currentGroup = null;

    // groupTitle is defined below; it's only called after the whole setup is done
    const newPage = (repeatGroup = true) => {
        doc.addPage();
        pages++;
        y = MARGIN;
        if (!plain) strip();
        if (repeatGroup && currentGroup) groupTitle(currentGroup);
    };

    // Column x ranges: the name column plus `cols` price columns, mirrored for Hebrew
    const columnsFor = (cols) => {
        const nameW = CONTENT_W - cols * PRICE_COL_W;
        const ltr = [[MARGIN, MARGIN + nameW]];
        for (let k = 0; k < cols; k++) ltr.push([MARGIN + nameW + k * PRICE_COL_W, MARGIN + nameW + (k + 1) * PRICE_COL_W]);
        if (!rtl) return ltr;
        return ltr.map(([l, r]) => [PAGE_W - r, PAGE_W - l]);
    };

    // Split a description into lines that fit the width. Wrapping is done on the
    // logical text word by word, and only then each line is put into visual order,
    // so Hebrew lines stay in the right order. Line breaks in the text are kept.
    const wrapLines = (text, width) => {
        doc.font(F.desc).fontSize(R.desc);
        const lines = [];
        for (const para of String(text || '').split(/\r?\n/)) {
            const words = para.trim().split(/\s+/).filter(Boolean);
            let line = '';
            for (const word of words) {
                const next = line ? `${line} ${word}` : word;
                if (!line || doc.widthOfString(next) <= width) line = next;
                else {
                    lines.push(line);
                    line = word;
                }
            }
            if (line) lines.push(line);
        }
        return lines;
    };

    // Plain style: bordered row with column separators. The head row separates only
    // the name column, because "Price" spans all price columns.
    const gridBox = (cells, h, head) => {
        doc.lineWidth(0.5).strokeColor(COLOR.grid);
        doc.rect(MARGIN, y, CONTENT_W, h).stroke();
        for (const [l] of (head ? cells.slice(1, 2) : cells.slice(1))) {
            const x = rtl ? l + PRICE_COL_W : l;
            doc.moveTo(x, y).lineTo(x, y + h).stroke();
        }
    };

    // Section head: dark with a red stripe on the start side, or grey in the plain style
    const sectionHead = (title, cells, continued) => {
        if (plain) {
            doc.rect(MARGIN, y, CONTENT_W, headH).fillColor(COLOR.plainHead).fill();
            gridBox(cells, headH, true);
        } else {
            doc.roundedRect(MARGIN, y, CONTENT_W, headH, 3).fillColor(COLOR.dark).fill();
            doc.rect(rtl ? MARGIN + CONTENT_W - 4 : MARGIN, y, 4, headH).fillColor(COLOR.accent).fill();
        }
        const full = caps(continued ? `${title} (${t.more})` : title);
        const inset = plain ? 0 : 4; // room for the red stripe
        const font = headFont(full);
        cellText(full, cells[0][0] + (rtl ? 0 : inset), cells[0][1] - (rtl ? inset : 0), y, {
            font, size: plain ? 10.5 : 13 * HEAD_SCALE[font],
            color: plain ? '#000000' : COLOR.onDark, h: headH,
        });
        // "Price" spans all price columns
        const pl = Math.min(...cells.slice(1).map(c => c[0]));
        const pr = Math.max(...cells.slice(1).map(c => c[1]));
        doc.font(plain ? 'bold' : 'regular').fontSize(plain ? 10 : 8.5);
        const p = v(t.price);
        doc.fillColor(plain ? '#000000' : COLOR.onDarkMuted)
            .text(p, (pl + pr - doc.widthOfString(p)) / 2, y + (headH - doc.currentLineHeight()) / 2, { lineBreak: false });
        y += headH;
    };

    // Price cell: variant (muted) and price (bold black), aligned to the end of the cell
    const priceCell = (variant, left, right) => {
        if (!variant) return;
        const price = `${variant.cost} ₪`;
        const pw = cellText(price, left, right, y, {
            font: F.price, color: '#000000', align: 'end', ltr: true, h: R.rowH,
        });
        if (variant.cap) {
            const opts = { font: F.desc, color: F.soft, align: 'end', size: 9.5, ltr: true, h: R.rowH };
            if (rtl) cellText(variant.cap, left + pw + 4, right, y, opts);
            else cellText(variant.cap, left, right - pw - 4, y, opts);
        }
    };

    // Section layout: visible items, columns and every row's description lines and height
    // groupCols: the plain style uses one set of price columns for the whole group,
    // so all its sections form one table
    const visibleItems = (s) => (s.items || []).filter(i => !i.hidden && variantsOf(i).length);
    const colsOf = (s) => Math.max(...visibleItems(s).map(i => variantsOf(i).length));
    const layoutSection = (s, groupCols) => {
        const items = visibleItems(s);
        if (!items.length) return null;
        const cells = columnsFor(groupCols || colsOf(s));
        const [nameL, nameR] = cells[0];
        const rows = items.map(item => {
            // No descriptions in the compact plain style
            const desc = plain ? [] : wrapLines(pick(item, 'desc', lang), nameR - nameL - 2 * PAD);
            return { item, desc, h: R.rowH + (desc.length ? desc.length * R.descLine - 1 : 0) };
        });
        const height = headH + rows.reduce((sum, r) => sum + r.h, 0);
        return { title: pick(s, 'title', lang), cells, rows, height };
    };

    // Free height on a new page, under the header strip and the repeated group title
    const PAGE_ROOM = BOTTOM - (MARGIN + STRIP_H + 14) - GROUP_H;

    const section = (s, groupCols) => {
        const layout = layoutSection(s, groupCols);
        if (!layout) return;
        const { title, cells, rows, height } = layout;
        // A section is never split: if it doesn't fit, it moves to the next page whole.
        // Only a section taller than a whole page is continued on the next one.
        if (y + height > BOTTOM && height <= PAGE_ROOM) newPage();
        else if (y + headH + R.rowH * 2 > BOTTOM) newPage();
        sectionHead(title, cells, false);
        const [nameL, nameR] = cells[0];
        rows.forEach(({ item, desc, h }, idx) => {
            // Name on the first line, the description below it in small grey text
            if (y + h > BOTTOM) {
                newPage();
                sectionHead(title, cells, true);
            }
            if (plain) gridBox(cells, h, false);
            else {
                if (idx % 2) doc.rect(MARGIN, y, CONTENT_W, h).fillColor(COLOR.zebra).fill();
                doc.moveTo(MARGIN, y + h).lineTo(MARGIN + CONTENT_W, y + h).lineWidth(0.5).strokeColor(COLOR.line).stroke();
            }
            cellText(pick(item, 'title', lang), nameL, nameR, y, { font: F.name, color: plain ? COLOR.text : '#000000', size: R.name, h: R.rowH });
            doc.font(F.desc).fontSize(R.desc).fillColor(F.soft);
            desc.forEach((line, i) => {
                const vis = v(line);
                const w = doc.widthOfString(vis);
                const x = rtl ? nameR - PAD - w : nameL + PAD;
                doc.text(vis, x, y + R.descTop + i * R.descLine, { lineBreak: false });
            });
            // Fewer prices than columns: they take the far columns, so a single price
            // lines up with the last price of the multi-price rows
            const vs = variantsOf(item);
            const skip = cells.length - 1 - vs.length;
            cells.slice(1).forEach(([l, r], k) => priceCell(vs[k - skip], l, r));
            y += h;
        });
        // Plain: the next section continues the same table
        if (!plain) y += 12;
    };

    // Group title ("Fluids", "Solid Fuel"…) on the end side of the page — right in
    // Russian and English, left in Hebrew — with a red rule running to the other edge
    const groupTitle = (text) => {
        const gt = v(text.toUpperCase());
        useHead(gt, plain ? 13 : 21);
        const gw = doc.widthOfString(gt);
        const lh = doc.currentLineHeight();
        const gx = rtl ? MARGIN : PAGE_W - MARGIN - gw;
        doc.fillColor(COLOR.text).text(gt, gx, y + (plain ? 6 : 0), { lineBreak: false });
        if (plain) {
            y += GROUP_H - 10;
            return;
        }
        const ry = y + lh / 2;
        doc.lineWidth(1.5).strokeColor(COLOR.accent);
        if (rtl) doc.moveTo(gx + gw + 10, ry).lineTo(PAGE_W - MARGIN, ry).stroke();
        else doc.moveTo(MARGIN, ry).lineTo(gx - 10, ry).stroke();
        y += GROUP_H;
    };

    header();
    let any = false;
    for (const g of TYPES) {
        const sections = (sectionsByType[g.type] || [])
            .filter(s => (s.items || []).some(i => !i.hidden && variantsOf(i).length));
        if (!sections.length) continue;
        any = true;
        const groupCols = plain ? Math.max(...sections.map(colsOf)) : null;
        // Keep the group title on the same page as its first section
        const first = Math.min(layoutSection(sections[0], groupCols).height, PAGE_ROOM);
        if (y + GROUP_H + first > BOTTOM) newPage(false);
        currentGroup = g[lang];
        groupTitle(currentGroup);
        sections.forEach(sec => section(sec, groupCols));
        if (plain) y += 12;
    }
    if (!any) {
        doc.font('regular').fontSize(12);
        const e = v(t.empty);
        doc.fillColor(COLOR.muted).text(e, (PAGE_W - doc.widthOfString(e)) / 2, y + 30, { lineBreak: false });
    }

    doc.end();
    const kind = plain ? '-plain' : '';
    const sheet = paper === 'A4' ? '' : `-${paper}`;
    return { doc, pages, sizes: R, fileName: `stalkers-menu${kind}${sheet}-${lang}-${new Date().toISOString().slice(0, 10)}.pdf` };
};

// The menu as an A4 PDF. The design style uses names and descriptions as large as
// possible (easier to read in a dim bar) without adding pages: the largest size step
// that fits into as many pages as the base size. Discarded tries are never read.
const buildMenuPdf = (sectionsByType, lang = 'RU', style = 'design', paper = 'A4') => {
    if (!LANGS.includes(lang)) lang = 'RU';
    if (!STYLES.includes(style)) style = 'design';
    if (!PAPERS[paper]) paper = 'A4';
    const base = renderMenuPdf(sectionsByType, lang, style, BASE_SIZES, paper);
    if (style === 'plain') return base;
    for (const sizes of SIZE_STEPS) {
        const tried = renderMenuPdf(sectionsByType, lang, style, sizes, paper);
        if (tried.pages <= base.pages) return tried;
    }
    return base;
};

module.exports = { buildMenuPdf, LANGS, STYLES, PAPERS };
