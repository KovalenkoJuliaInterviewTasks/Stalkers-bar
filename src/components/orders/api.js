const API_URL = process.env.REACT_APP_API_URL || '';
const BASE = `${API_URL}/api/orders`;

const request = async (path, { method = 'GET', body } = {}) => {
    const res = await fetch(`${BASE}${path}`, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Ошибка ${res.status}`);
    return data;
};

export const ordersApi = {
    list: () => request(''),
    get: (id) => request(`/${id}`),
    create: (name, waiter = '') => request('', { method: 'POST', body: { name, waiter } }),
    update: (id, patch) => request(`/${id}`, { method: 'PATCH', body: patch }),
    remove: (id) => request(`/${id}`, { method: 'DELETE' }),
    addItem: (id, item) => request(`/${id}/items`, { method: 'POST', body: item }),
    updateItem: (id, lineId, patch) => request(`/${id}/items/${lineId}`, { method: 'PATCH', body: patch }),
    // cancel: true — send a cancellation of already sent units to the kitchen/bar
    removeItem: (id, lineId, cancel = false) =>
        request(`/${id}/items/${lineId}${cancel ? '?cancel=1' : ''}`, { method: 'DELETE' }),
    split: (id, name, items) => request(`/${id}/split`, { method: 'POST', body: { name, items } }),
    send: (id, station) => request(`/${id}/send`, { method: 'POST', body: { station } }),
    tickets: (station) => request(`/tickets?station=${station}`),
    setTicketDone: (id, ticketId, done = true) =>
        request(`/${id}/tickets/${ticketId}`, { method: 'PATCH', body: { done } }),
    close: (id, lang) => request(`/${id}/close`, { method: 'POST', body: { lang } }),
    // Print again — the job goes to the printer via print-agent
    printTicket: (id, ticketId) => request(`/${id}/tickets/${ticketId}/print`, { method: 'POST' }),
    printBill: (id) => request(`/${id}/bill/print`, { method: 'POST' }),
    reopen: (id) => request(`/${id}/reopen`, { method: 'POST' }),
};

export const billUrl = (id) => `${BASE}/${id}/bill?print=1`;
// The current menu as an A4 PDF, built by the server at the moment of download
export const menuPdfUrl = (lang, style = 'design', paper = 'A4') =>
    `${API_URL}/api/menu/pdf?lang=${lang}&style=${style}&paper=${paper}`;
export const ticketUrl = (id, ticketId) => `${BASE}/${id}/tickets/${ticketId}?print=1`;

// Waiters (admin "Waiters" tab). The name is for order only: no passwords.
const WAITERS_BASE = `${API_URL}/api/waiters`;
const waitersRequest = async (path = '', { method = 'GET', body } = {}) => {
    const res = await fetch(`${WAITERS_BASE}${path}`, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Ошибка ${res.status}`);
    return data;
};
export const waitersApi = {
    list: () => waitersRequest(),
    create: (name) => waitersRequest('', { method: 'POST', body: { name } }),
    rename: (id, name) => waitersRequest(`/${id}`, { method: 'PATCH', body: { name } }),
    remove: (id) => waitersRequest(`/${id}`, { method: 'DELETE' }),
};

// The waiter using this phone, remembered in the browser: new tables are marked
// with this name and "Мои" shows only their tables.
const MY_WAITER_KEY = 'stalkers-waiter';
export const getMyWaiter = () => {
    try { return localStorage.getItem(MY_WAITER_KEY) || ''; } catch { return ''; }
};
export const setMyWaiter = (name) => {
    try {
        if (name) localStorage.setItem(MY_WAITER_KEY, name);
        else localStorage.removeItem(MY_WAITER_KEY);
    } catch { /* private mode: just not remembered */ }
};

const PRINT_BASE = `${API_URL}/api/print`;
const printRequest = async (path, method = 'GET') => {
    const res = await fetch(`${PRINT_BASE}${path}`, { method });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Ошибка ${res.status}`);
    return data;
};

export const printApi = {
    status: () => printRequest('/status'),
    retry: (jobId) => printRequest(`/jobs/${jobId}/retry`, 'POST'),
    dismiss: (jobId) => printRequest(`/jobs/${jobId}`, 'DELETE'),
    // Sales of the current day, printed on the kitchen or bar printer
    report: (station) => printRequest(`/report/${station}`, 'POST'),
};

// Ticket counters of the current business day: { kitchen: { tickets, sum }, bar: { ... } }
export const fetchStationStats = async () => {
    const res = await fetch(`${API_URL}/api/sales/stations`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Ошибка ${res.status}`);
    return data;
};

// Russian plural: plural(5, ['заказ', 'заказа', 'заказов']) → 'заказов'
export const plural = (n, [one, few, many]) => {
    const n10 = n % 10;
    const n100 = n % 100;
    if (n10 === 1 && n100 !== 11) return one;
    if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return few;
    return many;
};

export const fetchMenu = async () => {
    const types = ['bar', 'food', 'dessert'];
    const results = await Promise.all(types.map(type =>
        fetch(`${API_URL}/api/menu/${type}`).then(r => {
            if (!r.ok) throw new Error('Не удалось загрузить меню');
            return r.json();
        })));
    return Object.fromEntries(types.map((type, i) => [type, results[i]]));
};

// Open a print page. Call directly from a click handler, otherwise
// the browser may block the new window.
export const openPrint = (url) => window.open(url, '_blank');

export const lineTotal = (line) => line.price * line.qty;
export const tableTotal = (table) => (table.items || []).reduce((s, l) => s + lineTotal(l), 0);
export const money = (n) => `${Math.round(n * 100) / 100} ₪`;

// How many units have not been sent to the station yet
export const pendingCount = (table, station) => (table.items || [])
    .filter(l => l.station === station)
    .reduce((s, l) => s + Math.max(0, l.qty - l.sentQty), 0);
