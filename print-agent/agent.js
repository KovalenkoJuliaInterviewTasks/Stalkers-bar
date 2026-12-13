// Stalkers Social Club print-agent.
// Printers are set up on the orders page (/orders/printers). Every few seconds
// the agent fetches the printers assigned to this computer, asks the server for new
// jobs for each of them, renders the receipt and sends it to the printer.
// Settings changes apply on the fly, without restarting.
//
//   node agent.js                 — run
//   node agent.js --test          — print a test receipt on all printers of this computer
//   node agent.js --test Кухня    — test receipt on one printer only
//   node agent.js --config other.json
const fs = require('fs');
const os = require('os');
const path = require('path');
const { renderPng, closeBrowser } = require('./render');
const { buildJob } = require('./escpos');
const { send } = require('./transports');

const ROLE_LABEL = { kitchen: 'кухня', bar: 'бар', bills: 'счета' };
const SETTINGS_SECONDS = 5; // how often to re-read printer settings from the server

const args = process.argv.slice(2);
const argValue = (flag) => {
    const i = args.indexOf(flag);
    return i >= 0 ? args[i + 1] : undefined;
};

const log = (...msg) => console.log(new Date().toLocaleTimeString('ru-RU'), ...msg);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// ------------------------------------------------------------------ config

const loadConfig = () => {
    const file = path.resolve(argValue('--config') || path.join(__dirname, 'config.json'));
    if (!fs.existsSync(file)) {
        console.error(`Нет файла настроек ${file}.\nСкопируйте config.example.json в config.json и заполните его.`);
        process.exit(1);
    }
    const cfg = JSON.parse(fs.readFileSync(file, 'utf8'));
    const errors = [];
    if (!cfg.server) errors.push('server — адрес сервера сайта: https://stalkers-bar.onrender.com');
    if (!cfg.token) errors.push('token — тот же, что PRINT_AGENT_TOKEN на сервере');
    if (errors.length) {
        console.error(`Ошибки в ${file}:\n  - ${errors.join('\n  - ')}`);
        process.exit(1);
    }
    cfg.server = cfg.server.replace(/\/+$/, '');
    cfg.computer = String(cfg.computer || os.hostname()).trim();
    cfg.pollSeconds = Number(cfg.pollSeconds) > 0 ? Number(cfg.pollSeconds) : 3;
    return cfg;
};

// ------------------------------------------------------------------ printing

const printHtml = async (cfg, printer, html, name) => {
    const png = await renderPng(html, printer.paper, cfg.chromePath);
    const data = buildJob(png, { paper: printer.paper, cut: printer.cut !== false });
    await send(printer.connection, data, { png, name });
};

const api = async (cfg, urlPath, body) => {
    const res = await fetch(`${cfg.server}/api/print${urlPath}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Print-Token': cfg.token },
        body: JSON.stringify(body || {}),
        signal: AbortSignal.timeout(15000),
    });
    if (res.status === 204) return null;
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Сервер ответил ${res.status}`);
    return data;
};

const describe = (p) => {
    const c = p.connection || {};
    const where = { tcp: `${c.host}:${c.port || 9100}`, 'windows-share': c.share, cups: c.queue, file: c.dir }[c.type];
    const roles = p.roles.length ? p.roles.map(r => ROLE_LABEL[r]).join(', ') : 'ничего';
    return `${roles}, ${p.paper} мм, ${c.type} ${where || ''}`.trim();
};

// One loop per printer: printers work in parallel, and jobs of a single printer
// are printed strictly in order. entry.printer may be replaced by a settings
// update while the loop runs; entry.stopped ends the loop.
const printerLoop = async (cfg, entry) => {
    let offline = false;
    while (!entry.stopped) {
        const printer = entry.printer;
        let job = null;
        try {
            const claimed = await api(cfg, '/agent/claim', { printerId: printer._id });
            if (offline) { log('Связь с сервером восстановлена'); offline = false; }
            if (!claimed) { await sleep(cfg.pollSeconds * 1000); continue; }
            job = claimed.job;
            await printHtml(cfg, printer, claimed.html, job.kind);
            await api(cfg, `/agent/jobs/${job._id}/done`);
            log(`[${printer.name}] напечатано: ${job.label}`);
        } catch (err) {
            if (job) {
                log(`[${printer.name}] ошибка печати «${job.label}»: ${err.message}`);
                await api(cfg, `/agent/jobs/${job._id}/fail`, { error: err.message }).catch(() => {});
            } else if (!offline) {
                log(`Нет связи с сервером: ${err.message}`);
                offline = true;
            }
            await sleep(Math.max(cfg.pollSeconds, 5) * 1000);
        }
    }
};

// Printers from the site: start, update and stop printer loops as the
// settings change. If the server is unreachable, the last known settings stay.
const runManaged = async (cfg) => {
    const running = new Map(); // printer id -> { printer, stopped, key }
    let warned = false;
    for (;;) {
        try {
            const { printers } = await api(cfg, '/agent/config', { computer: cfg.computer });
            if (warned) { log('Настройки принтеров снова получены'); warned = false; }
            const seen = new Set();
            for (const p of printers) {
                const id = String(p._id);
                seen.add(id);
                const key = JSON.stringify(p);
                const entry = running.get(id);
                if (!entry) {
                    const fresh = { printer: p, stopped: false, key };
                    running.set(id, fresh);
                    log(`Принтер «${p.name}» подключён: ${describe(p)}`);
                    printerLoop(cfg, fresh);
                } else if (entry.key !== key) {
                    entry.printer = p;
                    entry.key = key;
                    log(`Принтер «${p.name}» — новые настройки: ${describe(p)}`);
                }
            }
            for (const [id, entry] of running) {
                if (seen.has(id)) continue;
                entry.stopped = true;
                running.delete(id);
                log(`Принтер «${entry.printer.name}» отключён на сайте`);
            }
            if (!printers.length && !running.size && !cfg.emptyWarned) {
                log(`Для компьютера «${cfg.computer}» нет принтеров. Добавьте их на сайте: /orders/printers`);
                cfg.emptyWarned = true;
            }
            if (printers.length) cfg.emptyWarned = false;
        } catch (err) {
            if (!warned) {
                log(`Не удалось получить настройки принтеров: ${err.message}`);
                warned = true;
            }
        }
        await sleep(SETTINGS_SECONDS * 1000);
    }
};

// ------------------------------------------------------------------ test print

const testHtml = (printer) => `<!doctype html><html lang="ru"><head><meta charset="utf-8"><style>
  body { width: ${printer.paper === '80' ? '72mm' : '48mm'}; margin: 0 auto; padding: 2mm 0 4mm;
         font: ${printer.paper === '80' ? '13px' : '12px'}/1.35 Arial, sans-serif; color: #000; background: #fff; }
  h1 { font-size: 1.5em; text-align: center; margin: 0 0 2mm; } hr { border: 0; border-top: 1px dashed #000; }
  .bar { height: 4mm; background: repeating-linear-gradient(90deg, #000 0 2mm, #fff 2mm 4mm); }
</style></head><body>
  <h1>Пробная печать</h1>
  <div>Принтер: <b>${printer.name}</b></div>
  <div>Печатает: ${printer.roles.map(r => ROLE_LABEL[r]).join(', ') || 'ничего'}</div>
  <div>Лента: ${printer.paper} мм</div>
  <div>${new Date().toLocaleString('ru-RU')}</div>
  <hr><div>English: Stalkers Social Club</div><div dir="rtl">עברית: תודה רבה!</div>
  <div>Кириллица: Ёжик съел щи ₪</div><hr><div class="bar"></div>
</body></html>`;

const runTest = async (cfg, only) => {
    const { printers: all } = await api(cfg, '/agent/config', { computer: cfg.computer });
    const printers = all.filter(p => !only || p.name === only);
    if (!printers.length) {
        console.error(only ? `Принтер «${only}» не найден` : `Для компьютера «${cfg.computer}» нет принтеров`);
        process.exitCode = 1;
        return;
    }
    for (const p of printers) {
        try {
            await printHtml(cfg, p, testHtml(p), 'test');
            log(`[${p.name}] пробный чек отправлен`);
        } catch (err) {
            log(`[${p.name}] ошибка: ${err.message}`);
            process.exitCode = 1;
        }
    }
    await closeBrowser();
};

// ------------------------------------------------------------------ startup

const main = async () => {
    const cfg = loadConfig();
    if (args.includes('--test')) {
        const only = argValue('--test');
        return runTest(cfg, only && !only.startsWith('--') ? only : undefined);
    }
    log(`Сервер: ${cfg.server}`);
    log(`Компьютер: «${cfg.computer}». Принтеры настраиваются на сайте: /orders/printers`);
    log('Жду заданий… (Ctrl+C — выход)');
    await runManaged(cfg);
};

const shutdown = async () => {
    await closeBrowser();
    process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

main().catch(err => {
    console.error(err);
    process.exit(1);
});
