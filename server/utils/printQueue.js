const PrintJob = require('../models/PrintJob');

const STATION_LABEL = { kitchen: 'Кухня', bar: 'Бар' };

// What we know about the print-agent. Kept in memory: the agent polls the
// server every few seconds, so the state is restored almost immediately
// after a server restart.
const agentState = {
    lastSeen: null,
    printers: new Map(),  // printer id -> { name, roles, paper, lastSeen }
    computers: new Map(), // computer name -> last time its agent asked for settings
};

const AGENT_ONLINE_MS = 20 * 1000;

const touchComputer = (name) => {
    const now = new Date();
    agentState.lastSeen = now;
    if (name) agentState.computers.set(name, now);
};

const touchAgent = (printer) => {
    const now = new Date();
    agentState.lastSeen = now;
    if (printer?.name) {
        agentState.printers.set(String(printer.id), {
            name: printer.name,
            roles: Array.isArray(printer.roles) ? printer.roles : [],
            paper: printer.paper === '80' ? '80' : '58',
            lastSeen: now,
        });
    }
};

const isOnline = (lastSeen) => Boolean(lastSeen && Date.now() - lastSeen < AGENT_ONLINE_MS);

const onlinePrinters = () => [...agentState.printers.values()].filter(p => isOnline(p.lastSeen));

// Paper width of the printer serving this role. Online printers win, so that
// after switching a role to another printer the new printer's width is used.
const paperForRole = (role) => {
    const all = [...agentState.printers.values()].filter(pr => pr.roles.includes(role));
    const p = all.find(pr => isOnline(pr.lastSeen)) || all[0];
    return p?.paper || '58';
};

const enqueueTicket = (table, ticket) => PrintJob.create({
    role: ticket.station,
    kind: 'ticket',
    tableId: table._id,
    ticketId: ticket._id,
    label: `${ticket.cancel ? 'ОТМЕНА — ' : ''}${STATION_LABEL[ticket.station]} №${ticket.number} — стол ${table.name}`,
});

const enqueueBill = (table) => PrintJob.create({
    role: 'bills',
    kind: 'bill',
    tableId: table._id,
    label: `Счёт — стол ${table.name}`,
});

module.exports = {
    agentState, touchAgent, touchComputer, isOnline, onlinePrinters, paperForRole, enqueueTicket, enqueueBill,
    AGENT_ONLINE_MS,
};
