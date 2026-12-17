/* A small working app shared by options E to H. Every person and figure is invented. */
const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const rupees = (n) => '₹' + n.toLocaleString('en-IN');
const clock = (h) => `${((Math.floor(h) + 11) % 12) + 1}:${h % 1 ? '30' : '00'} ${h < 12 ? 'am' : 'pm'}`;
const initials = (name) => name.split(' ').map((w) => w[0]).join('').slice(0, 2);
const NOW = 10.35;

const SERVICES = {
  phy: { name: 'Physiotherapy', price: 1500 }, str: { name: 'Strength', price: 1500 }, mas: { name: 'Massage', price: 2500 }, run: { name: 'Running', price: 0 },
};
const STATUS = { done: 'Finished', now: 'In session', here: 'Arrived', late: 'Late', booked: 'Booked', fresh: 'New on WhatsApp', missed: 'Cancelled' };
const BRANCHES = [
  { name: 'Koramangala', used: 352, have: 396, staff: [['Kavya N.', 'phy'], ['Arun P.', 'phy'], ['Meera S.', 'phy'], ['Dev K.', 'str'], ['Rohit B.', 'mas']] },
  { name: 'Indiranagar', used: 204, have: 252, staff: [['Nisha G.', 'phy'], ['Omar F.', 'phy'], ['Priya V.', 'phy'], ['Sahil J.', 'str']] },
  { name: 'Ulsoor', used: 219, have: 288, staff: [['Tanvi R.', 'phy'], ['Yash M.', 'phy'], ['Zoya A.', 'phy'], ['Ishan D.', 'str'], ['Lata C.', 'mas']] },
  { name: 'New BEL Road', used: 69, have: 108, staff: [['Hema W.', 'phy'], ['Jai S.', 'phy'], ['Uma T.', 'phy']] },
  { name: 'Whitefield', used: 84, have: 144, staff: [['Esha B.', 'phy'], ['Manoj L.', 'phy'], ['Pari K.', 'phy'], ['Varun H.', 'phy']] },
].map((b) => ({ ...b, full: Math.round((b.used / b.have) * 100) }));

const CLIENTS = [
  { name: 'Ananya Rao', need: 'Left knee pain, runner', plan: 'Fit2Run all-inclusive', until: '24 Jan', last: 'Today', next: 'Mon, 7:30 am', state: 'ok', pain: [8, 7, 5, 4, 3], wallet: [['phy', 'Physiotherapy', 4, 6], ['mas', 'Massage', 5, 6], ['str', 'Strength', 3, 6], ['run', 'Nutrition plan', 2, 3]] },
  { name: 'Nikhil Thomas', need: 'After knee surgery', plan: '10 physiotherapy sessions', until: '8 Feb', last: 'Wed', next: 'Today, 10:30 am', state: 'ok', pain: [7, 6, 6, 4], wallet: [['phy', 'Physiotherapy', 6, 10]] },
  { name: 'Imran Hussain', need: 'Lower back pain', plan: '10 physiotherapy sessions', until: '27 Dec', last: '9 Dec', next: 'Today, 10:30 am', state: 'ending', pain: [6, 5, 5], wallet: [['phy', 'Physiotherapy', 5, 10]] },
  { name: 'Farah Khan', need: 'Shoulder pain', plan: null, last: 'Never', next: 'Today, 11:30 am', state: 'new', pain: [], wallet: [] },
  { name: 'Joseph Mathew', need: 'Neck pain, desk job', plan: '6 physiotherapy sessions', until: '15 Jan', last: '28 Nov', next: 'Nothing booked', state: 'quiet', pain: [6, 4], wallet: [['phy', 'Physiotherapy', 3, 6]] },
  { name: 'Divya Lal', need: 'Strength training', plan: '12 strength sessions', until: '30 Jan', last: 'Tue', next: 'Today, 11:00 am', state: 'ok', pain: [], wallet: [['str', 'Strength', 7, 12]] },
  { name: 'Suresh Anand', need: 'Recovery after marathon', plan: '6 massage sessions', until: '22 Dec', last: 'Today', next: 'Nothing booked', state: 'ending', pain: [], wallet: [['mas', 'Massage', 2, 6]] },
  { name: 'Gopal Varma', need: 'Tennis elbow', plan: '6 physiotherapy sessions', until: '12 Feb', last: '24 Nov', next: 'Nothing booked', state: 'quiet', pain: [5, 5], wallet: [['phy', 'Physiotherapy', 4, 6]] },
];
const CLIENT_STATE = { ok: 'On track', ending: 'Ends soon', quiet: 'Gone quiet', new: 'First visit' };
const OTHERS = ['Vikram Shah', 'Leela Raman', 'Sana Qadir', 'Maya Dutta', 'Tara Jain', 'Neel Chandra', 'Asha Menon', 'Karan Bedi', 'Ritu Pal', 'Pooja Nair', 'Alok Ghosh', 'Reema Iyer', 'Sunil Kapoor', 'Bela Roy'];

const RISKS = [
  { key: 'quiet', title: '23 clients have stopped coming', why: 'They still have paid sessions left', amount: 241500, action: 'Message them', go: 'clients' },
  { key: 'ending', title: '14 packages end within 2 weeks', why: 'Sessions are still unused', amount: 186000, action: 'Remind them', go: 'packages' },
  { key: 'fees', title: '19 late cancellations not charged', why: '₹600 each, this month', amount: 11400, action: 'Review fees', go: 'packages' },
  { key: 'leads', title: '6 people are waiting for a reply', why: 'They asked to talk to a person', amount: null, action: 'Open chats', go: 'leads' },
];
const WEEKS = [['26 Oct', 6.1], ['2 Nov', 6.4], ['9 Nov', 6.2], ['16 Nov', 6.8], ['23 Nov', 7.1], ['30 Nov', 6.9], ['7 Dec', 7.3], ['14 Dec', 7.5]];
const LEADS = {
  'New': [['Rhea P.', 'Knee pain when running', 'Instagram ad', '4 min'], ['Amit S.', 'Back pain, sits all day', 'WhatsApp', '12 min'], ['Kiran J.', 'Asked for prices', 'Instagram ad', '26 min'], ['Mohit D.', 'Ankle sprain from football', 'Google', '41 min'], ['Swati N.', 'Wants Saturday times', 'WhatsApp', '1 hr'], ['Paul A.', 'Strength training', 'Instagram ad', '2 hrs']],
  'Good fit': [['Sneha B.', 'Shoulder pain, 3 weeks', 'Google', 'Today'], ['Farid M.', 'Wants Fit2Run', 'Instagram ad', 'Today']],
  'Booked': [['Sana Q.', 'First visit today, 12 pm', 'WhatsApp', 'Today'], ['Varsha K.', 'First visit on Monday', 'Friend', 'Yesterday']],
  'Came in': [['Nitin R.', 'Physio suggested 10 sessions', 'Instagram ad', 'Wed']],
  'Bought': [['Ananya Rao', 'Fit2Run all-inclusive', 'Instagram ad', '₹45,000'], ['Ravi T.', '10 physiotherapy sessions', 'Doctor', '₹13,500']],
};
const ADS = [
  { name: 'Knee pain when you run?', spend: 28000, chats: 168, paid: 24, value: 396000, say: 'Best ad. Put more here.' },
  { name: 'Fit2Run: new season', spend: 22000, chats: 121, paid: 12, value: 205000, say: 'Good. Keep it.' },
  { name: 'Back pain at your desk', spend: 16000, chats: 77, paid: 5, value: 73000, say: 'Average. Try a new picture.' },
  { name: 'Massage offer', spend: 18000, chats: 46, paid: 0, value: 0, say: 'No paying clients. Stop it.' },
];
const FUNNEL = [['Started a chat', 412], ['Good fit', 188], ['Booked', 96], ['Came in', 78], ['Paid', 41]];
const TEAM = [['Kavya N.', 'phy', 33, 94, 78, 100], ['Arun P.', 'phy', 32, 91, 74, 96], ['Meera S.', 'phy', 30, 96, 81, 100], ['Dev K.', 'str', 29, 93, 85, 92], ['Rohit B.', 'mas', 25, 90, 66, 88]];
const PACKAGES = [
  { name: 'Fit2Run all-inclusive, 3 months', has: '6 physio, 6 massage, 6 strength, 3 nutrition, running plan', price: 45000, active: 38 },
  { name: 'Fit2Run all-inclusive, 6 months', has: 'The same services for 6 months', price: 91600, active: 9, warn: 'Costs ₹1,600 more than buying 3 months twice' },
  { name: 'Running plan, 3 months', has: 'Tuesday, Thursday, Saturday at Kanteerava', price: 4200, active: 64 },
  { name: 'Online strength, 36 sessions', has: 'Valid for 3 months', price: 12500, active: 27 },
];

const state = { screen: 'home', branch: 0, filter: 'all', client: 0, query: '', visits: [] };

/* Visits for every branch. Koramangala is written out; the others are filled in a fixed pattern. */
(() => {
  const k = [
    [0, 9, 'Vikram Shah', 'done'], [0, 10, 'Ananya Rao', 'now'], [0, 11.5, 'Farah Khan', 'booked', 'First visit'], [0, 13.5, 'Joseph Mathew', 'booked'], [0, 15, 'Reema Iyer', 'booked'], [0, 16, 'Sunil Kapoor', 'booked'],
    [1, 9, 'Leela Raman', 'done'], [1, 10.5, 'Nikhil Thomas', 'here'], [1, 12, 'Sana Qadir', 'fresh', 'First visit'], [1, 14, 'Gopal Varma', 'booked'], [1, 15.5, 'Bela Roy', 'booked'],
    [2, 9.5, 'Maya Dutta', 'done'], [2, 10.5, 'Imran Hussain', 'late'], [2, 12, 'Tara Jain', 'booked'], [2, 13, 'Neel Chandra', 'booked'], [2, 15, 'Alok Ghosh', 'booked'],
    [3, 9, 'Asha Menon', 'done'], [3, 10, 'Karan Bedi', 'now'], [3, 11, 'Divya Lal', 'booked'], [3, 13, 'Ritu Pal', 'booked'], [3, 16, 'Vikram Shah', 'booked'],
    [4, 9.5, 'Suresh Anand', 'done'], [4, 11, 'Pooja Nair', 'booked'], [4, 13.5, 'Alok Ghosh', 'booked'], [4, 16, 'Maya Dutta', 'booked'],
  ];
  state.visits = k.map(([who, at, client, status, kind]) => ({ branch: 0, who, at, client, status, kind }));
  BRANCHES.slice(1).forEach((b, n) => b.staff.forEach((_, who) => [9, 10, 11.5, 13, 14.5, 16].forEach((at, i) => {
    if ((who * 3 + i * 2 + n) % 4 === 0) return;
    state.visits.push({ branch: n + 1, who, at, client: OTHERS[(who * 5 + i * 3 + n * 7) % OTHERS.length], status: at < 10 ? 'done' : at === 10 ? 'now' : 'booked' });
  })));
  state.visits.forEach((v, i) => (v.id = i));
})();
const visitsHere = () => state.visits.filter((v) => v.branch === state.branch && v.status !== 'missed').sort((a, b) => a.at - b.at || a.who - b.who);
const staffOf = (v) => BRANCHES[v.branch].staff[v.who];
const serviceOf = (v) => staffOf(v)[1];

/* ---- Small pieces ---- */
const face = (name, tone = '') => `<span class="face ${tone}" aria-hidden="true">${initials(name)}</span>`;
const tag = (status) => `<span class="tag t-${status}">${STATUS[status]}</span>`;
const bar = (value, tone = '') => `<span class="bar ${tone}" aria-hidden="true"><i style="width:${value}%"></i></span>`;
const head = (title, sub = '', side = '') => `<header class="head"><div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${side ? `<div class="side">${side}</div>` : ''}</header>`;
const panel = (title, body, link = '', cls = '') => `<section class="panel ${cls}"><div class="panel-head"><h2>${title}</h2>${link}</div>${body}</section>`;
const more = (go, text) => `<button class="link" data-go="${go}">${text}</button>`;
const nextStep = (v) => ({ booked: 'Check in', fresh: 'Check in', late: 'Check in', here: 'Start', now: 'Finish' })[v.status];

const visitRow = (v) => `<li class="visit"><button class="visit-main" data-visit="${v.id}"><span class="when">${clock(v.at)}</span>${face(v.client, serviceOf(v))}<span class="who"><strong>${v.client}</strong><span>${v.kind ?? SERVICES[serviceOf(v)].name} with ${staffOf(v)[0]}</span></span>${tag(v.status)}</button>${nextStep(v) ? `<button class="btn small" data-step="${v.id}" aria-label="${nextStep(v)} ${v.client}">${nextStep(v)}</button>` : '<span class="btn-gap"></span>'}</li>`;
const riskRows = () => `<ul class="risks">${RISKS.map((r) => `<li><span class="who"><strong>${r.title}</strong><span>${r.why}</span></span>${r.amount ? `<b class="money">${rupees(r.amount)}</b>` : '<b class="money"></b>'}<button class="btn small" data-go="${r.go}" data-filter="${r.key}">${r.action}</button></li>`).join('')}</ul>`;
const branchRows = () => `<ul class="branches">${BRANCHES.map((b) => `<li><span>${b.name}</span>${bar(b.full, b.full > 85 ? 'high' : '')}<b>${b.full}%</b><small>${b.full > 85 ? 'Too full' : b.full < 70 ? 'Has space' : 'Good'}</small></li>`).join('')}</ul>`;
const advice = () => `<div class="advice"><p><strong>Move one physio from Whitefield to Koramangala.</strong> Koramangala is one short this week and Whitefield has one to spare.</p></div>`;
const weekChart = () => `<figure class="weeks"><div class="plot">${WEEKS.map(([week, v], i) => `<button class="col ${i === WEEKS.length - 1 ? 'last' : ''}" aria-label="Week of ${week}: ₹${v} lakh"><span class="tip">Week of ${week}<b>₹${v} lakh</b></span><i style="height:${(v / 8) * 100}%"></i>${i === 0 || i === WEEKS.length - 1 ? `<em>₹${v} L</em>` : ''}</button>`).join('')}</div><figcaption><span>${WEEKS[0][0]}</span><span>This week</span></figcaption></figure>`;
const walletRows = (c) => c.wallet.length ? `<ul class="wallet">${c.wallet.map(([key, name, left, total]) => `<li><span>${name}</span><b>${left} of ${total} left</b><span class="pips ${key}" aria-hidden="true">${Array.from({ length: total }, (_, i) => `<i class="${i < left ? 'on' : ''}"></i>`).join('')}</span></li>`).join('')}</ul><p class="note">Use before ${c.until}</p>` : '<p class="note">No package yet.</p>';
const painLine = (p) => {
  if (p.length < 2) return '';
  const w = 300, h = 110, x = (i) => 12 + (i * (w - 24)) / (p.length - 1), y = (v) => 18 + ((10 - v) / 10) * (h - 40);
  return `<h3>Pain, out of 10</h3><svg class="pain" viewBox="0 0 ${w} ${h}" role="img" aria-label="Pain at each visit: ${p.join(', ')}">${[0, 10].map((v) => `<line x1="0" x2="${w}" y1="${y(v)}" y2="${y(v)}"/>`).join('')}<polyline points="${p.map((v, i) => `${x(i)},${y(v)}`).join(' ')}"/>${p.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="5"><title>Visit ${i + 1}: ${v}</title></circle>`).join('')}<text x="${x(0) - 4}" y="${y(p[0]) - 10}">${p[0]}</text><text x="${x(p.length - 1) - 4}" y="${y(p.at(-1)) - 10}">${p.at(-1)}</text><text class="axis" x="0" y="${h - 2}">First visit</text><text class="axis" x="${w}" y="${h - 2}" text-anchor="end">Last visit</text></svg>`;
};
const clientCard = (c) => `<div class="client-top">${face(c.name, 'big')}<div><h2>${c.name}</h2><p>${c.need}</p></div></div>
  <div class="actions"><button class="btn" data-book="${c.name}">${icon('calendar')}Book</button><button class="btn quiet" data-say="WhatsApp chat with ${c.name} would open">${icon('leads')}WhatsApp</button><button class="btn quiet" data-say="Payment screen for ${c.name} would open">${icon('pay')}Take payment</button></div>
  <dl class="facts"><dt>Last visit</dt><dd>${c.last}</dd><dt>Next visit</dt><dd>${c.next}</dd></dl><h3>${c.plan ?? 'Package'}</h3>${walletRows(c)}${painLine(c.pain)}`;

/* ---- Screens ---- */
const SCREENS = {
  today: () => {
    const list = visitsHere(), part = (title, statuses) => { const rows = list.filter((v) => statuses.includes(v.status)); return rows.length ? panel(`${title} <span class="count">${rows.length}</span>`, `<ul class="visits">${rows.map(visitRow).join('')}</ul>`) : ''; };
    return head('Today', `${BRANCHES[state.branch].name}, Friday 18 December`) + `<div class="stack">${part('Here now', ['here', 'now'])}${part('Coming next', ['late', 'fresh', 'booked'])}${part('Finished', ['done'])}</div>`;
  },
  calendar: () => {
    const b = BRANCHES[state.branch], from = 9, hours = 9, pos = (h) => ((h - from) / hours) * 100;
    return head('Calendar', `${b.name}, Friday 18 December`, `<div class="key">${[...new Set(b.staff.map((s) => s[1]))].map((s) => `<span class="${s}">${SERVICES[s].name}</span>`).join('')}</div>`) +
      `<div class="cal" style="--n:${b.staff.length}"><div class="cal-hours"><div class="cal-who"></div><div class="cal-day">${Array.from({ length: hours }, (_, i) => Math.abs(from + i - NOW) < .5 ? '' : `<span style="top:${pos(from + i)}%">${clock(from + i).replace(':00', '')}</span>`).join('')}<b style="top:${pos(NOW)}%">Now</b></div></div>
      ${b.staff.map(([name, s], who) => `<div class="cal-col"><div class="cal-who">${face(name, s)}<span><strong>${name}</strong><span>${SERVICES[s].name}</span></span></div><div class="cal-day"><hr style="top:${pos(NOW)}%">${visitsHere().filter((v) => v.who === who).map((v) => `<button class="appt ${s} a-${v.status}" data-visit="${v.id}" style="top:${pos(v.at)}%"><strong>${v.client}</strong><span>${clock(v.at)}${v.kind ? `, ${v.kind.toLowerCase()}` : ''}</span>${v.status === 'booked' ? '' : tag(v.status)}</button>`).join('')}
      ${Array.from({ length: hours }, (_, i) => from + i).filter((h) => h > NOW && !visitsHere().some((v) => v.who === who && Math.abs(v.at - h) < 1)).map((h) => `<button class="free" data-book="" data-who="${who}" data-at="${h}" style="top:${pos(h)}%" aria-label="Book ${name} at ${clock(h)}">${icon('plus')}${clock(h)}</button>`).join('')}</div></div>`).join('')}</div>
      <ul class="visits cal-list panel">${visitsHere().filter((v) => v.status !== 'done').map(visitRow).join('')}</ul>`;
  },
  clients: () => {
    const rows = CLIENTS.filter((c) => state.filter === 'all' || c.state === state.filter);
    const shown = rows.includes(CLIENTS[state.client]) ? CLIENTS[state.client] : rows[0];
    return head('Clients', 'Click a name to see everything about them') +
      `<div class="chips" role="group" aria-label="Show">${[['all', 'Everyone'], ['quiet', 'Gone quiet'], ['ending', 'Package ends soon'], ['new', 'First visit']].map(([k, t]) => `<button data-chip="${k}" aria-pressed="${state.filter === k}">${t}</button>`).join('')}</div>
      <div class="with-detail"><div class="panel table-wrap"><table><thead><tr><th>Client</th><th>Package</th><th>Sessions left</th><th>Next visit</th><th>Status</th></tr></thead><tbody>${rows.map((c) => { const left = c.wallet.reduce((s, w) => s + w[2], 0), total = c.wallet.reduce((s, w) => s + w[3], 0); return `<tr class="${c === shown ? 'on' : ''}"><td><button class="name" data-client="${CLIENTS.indexOf(c)}">${face(c.name)}<span><strong>${c.name}</strong><span>${c.need}</span></span></button></td><td>${c.plan ?? 'None yet'}</td><td>${total ? `${left} of ${total}` : '–'}</td><td>${c.next}</td><td><span class="tag c-${c.state}">${CLIENT_STATE[c.state]}</span></td></tr>`; }).join('')}</tbody></table></div><section class="panel detail">${clientCard(shown)}</section></div>`;
  },
  packages: () => head('Packages', 'What clients have bought, and what you sell', `<button class="btn" data-say="Sell a package would open">${icon('sell')}Sell a package</button>`) +
    `<div class="numbers"><div><b>412</b><span>active packages</span></div><div><b>14</b><span>end within 2 weeks</span></div><div><b>${rupees(1840000)}</b><span>paid for, sessions not given yet</span></div></div>
    <div class="panel table-wrap"><table><thead><tr><th>Package</th><th>Price</th><th>Clients now</th><th></th></tr></thead><tbody>${PACKAGES.map((p) => `<tr><td><strong>${p.name}</strong><span>${p.has}</span>${p.warn ? `<span class="warning">${icon('warn')}${p.warn}</span>` : ''}</td><td>${rupees(p.price)}</td><td>${p.active}</td><td><button class="btn small quiet" data-say="${p.name} would open for editing">Edit</button></td></tr>`).join('')}</tbody></table></div>`,
  leads: () => head('Leads', 'People who asked about Stairs but have not bought yet') +
    `<div class="board">${Object.entries(LEADS).map(([stage, people]) => `<section><h2>${stage} <span class="count">${people.length}</span></h2>${people.map(([name, need, from, when]) => `<button class="lead" data-say="Chat with ${name} would open"><span class="lead-top">${face(name)}<strong>${name}</strong></span><span>${need}</span><span class="lead-foot"><span>${from}</span><span>${when}</span></span></button>`).join('')}</section>`).join('')}</div>`,
  marketing: () => head('Marketing', 'Last 30 days, from Meta ads') +
    `<div class="numbers"><div><b>${rupees(84000)}</b><span>spent on ads</span></div><div><b>41</b><span>paying clients</span></div><div><b>${rupees(2049)}</b><span>to win one client</span></div><div><b>${rupees(674000)}</b><span>packages sold from ads</span></div></div>
    <div class="two">${panel('From chat to paid', `<ul class="funnel">${FUNNEL.map(([name, n]) => `<li><span>${name}</span>${bar((n / 412) * 100)}<b>${n}</b></li>`).join('')}</ul>`)}${panel('Which ads work', `<ul class="ads">${ADS.map((a) => `<li><span class="who"><strong>${a.name}</strong><span>${rupees(a.spend)} spent, ${a.chats} chats</span></span><span class="who end"><strong>${a.paid ? `${rupees(Math.round(a.spend / a.paid))} a client` : 'No clients'}</strong><span>${a.say}</span></span></li>`).join('')}</ul>`)}</div>`,
  team: () => head('Team', 'Physio hours booked this week') +
    `<div class="two team">${panel('How full each branch is', branchRows() + advice())}${panel('Koramangala team', `<div class="table-wrap"><table><thead><tr><th>Person</th><th>Hours booked</th><th>Clients who came</th><th>Booked again</th><th>Notes on time</th></tr></thead><tbody>${TEAM.map(([name, s, h, came, again, notes]) => `<tr><td><span class="name">${face(name, s)}<span><strong>${name}</strong><span>${SERVICES[s].name}</span></span></span></td><td>${h} of 36</td><td>${came}%</td><td>${again}%</td><td>${notes}%</td></tr>`).join('')}</tbody></table></div>`)}</div>`,
};

/* ---- Side panel: details and booking ---- */
let returnTo = null;
function openPanel(title, body) {
  const box = $('#panel');
  if (box.hidden) returnTo = document.activeElement;
  box.innerHTML = `<div class="sheet-head"><h2>${title}</h2><button class="round" data-close aria-label="Close">${icon('close')}</button></div><div class="sheet-body">${body}</div>`;
  box.hidden = false;
  $('[data-close]', box).focus();
}
function closePanel() { if ($('#panel').hidden) return; $('#panel').hidden = true; if (returnTo?.isConnected) returnTo.focus(); }
function showVisit(v) {
  const [staff, s] = staffOf(v), c = CLIENTS.find((x) => x.name === v.client);
  openPanel(v.client, `<div class="visit-sum"><span class="svc ${s}">${v.kind ?? SERVICES[s].name}</span>${tag(v.status)}</div>
    <dl class="facts"><dt>Time</dt><dd>${clock(v.at)} to ${clock(v.at + 1)}</dd><dt>With</dt><dd>${staff}</dd><dt>Branch</dt><dd>${BRANCHES[v.branch].name}</dd></dl>
    <div class="actions">${nextStep(v) ? `<button class="btn" data-step="${v.id}">${icon('check')}${nextStep(v)}</button>` : ''}${['booked', 'fresh', 'late'].includes(v.status) ? `<button class="btn quiet" data-say="New time for ${v.client} would be chosen here">Move</button><button class="btn quiet" data-cancel="${v.id}">Cancel visit</button>` : ''}</div>
    ${c ? `<h3>${c.plan ?? 'Package'}</h3>${walletRows(c)}${painLine(c.pain)}` : ''}`);
}
function showBooking({ client = '', who = '', at = '' } = {}) {
  const b = BRANCHES[state.branch], names = [...new Set([...CLIENTS.map((c) => c.name), ...OTHERS])].sort();
  const times = Array.from({ length: 16 }, (_, i) => 9 + i / 2).filter((h) => h > NOW && h <= 17);
  openPanel('New booking', `<form id="book"><label>Client<input name="client" list="names" value="${client}" placeholder="Type a name" required autocomplete="off"></label><datalist id="names">${names.map((n) => `<option value="${n}">`).join('')}</datalist>
    <label>With<select name="who">${b.staff.map(([n, s], i) => `<option value="${i}" ${String(i) === String(who) ? 'selected' : ''}>${n}, ${SERVICES[s].name}</option>`).join('')}</select></label>
    <label>Time today<select name="at"></select></label><p class="note" id="free-note"></p><button class="btn wide">${icon('check')}Book it</button><p class="note">The client gets a WhatsApp message.</p></form>`);
  const form = $('#book');
  const fill = () => {
    const taken = visitsHere().filter((v) => v.who === Number(form.who.value)).map((v) => v.at), open = times.filter((h) => !taken.some((t) => Math.abs(t - h) < 1));
    const keep = form.at.value || String(at);
    form.at.innerHTML = open.map((h) => `<option value="${h}" ${String(h) === keep ? 'selected' : ''}>${clock(h)}</option>`).join('');
    $('#free-note').textContent = open.length ? 'Only free times are shown.' : 'No free time left today. Choose someone else.';
    $('button.wide', form).disabled = !open.length;
  };
  form.who.addEventListener('change', fill);
  fill();
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const v = { id: state.visits.length, branch: state.branch, who: Number(form.who.value), at: Number(form.at.value), client: form.client.value.replace(/[<>&"]/g, '').trim(), status: 'booked' };
    if (!v.client) return;
    state.visits.push(v);
    closePanel(); draw();
    toast(`${v.client} is booked at ${clock(v.at)} with ${staffOf(v)[0].replace('.', '')}.`, () => { v.status = 'missed'; draw(); });
  });
  (client ? form.who : form.client).focus();
}
let timer;
function toast(text, undo) {
  const box = $('#toast');
  box.innerHTML = `<span>${text.replace(/[<>&]/g, '')}</span>${undo ? '<button>Undo</button>' : ''}`;
  box.classList.add('show');
  if (undo) $('button', box).onclick = () => { undo(); box.classList.remove('show'); };
  clearTimeout(timer);
  timer = setTimeout(() => box.classList.remove('show'), 6000);
}

/* ---- The frame ---- */
const SECTIONS = [['home', 'Home'], ['today', 'Today'], ['calendar', 'Calendar'], ['clients', 'Clients'], ['packages', 'Packages'], ['leads', 'Leads', 6], ['marketing', 'Marketing'], ['team', 'Team']];
let option;
function draw() {
  $('#screen').innerHTML = state.screen === 'home' ? option.home() : SCREENS[state.screen]();
  $$('[data-nav]').forEach((b) => (b.dataset.nav === state.screen ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  option.after?.();
  document.title = `${SECTIONS.find((s) => s[0] === state.screen)[1]}: ${option.name}`;
}
function startApp(config) {
  option = config;
  document.body.insertAdjacentHTML('afterbegin', `<div class="sidebar"><div class="logo"><img src="https://www.stairsphysiotherapy.in/logo.png" alt="Stairs"></div><nav aria-label="Main">${SECTIONS.map(([key, label, n]) => `<button data-nav="${key}" class="n-${key}">${icon(key)}<span>${label}</span>${n ? `<em aria-label="${n} waiting">${n}</em>` : ''}</button>`).join('')}</nav><p class="sample">Sample data</p></div>
    <div class="page"><div class="topbar"><label class="branch">${icon('pin')}<span class="sr">Branch</span><select id="branch">${BRANCHES.map((b, i) => `<option value="${i}">${b.name}</option>`).join('')}</select></label>
      <div class="search">${icon('search')}<input id="search" type="search" placeholder="Find a client" aria-label="Find a client" autocomplete="off"><div id="found" hidden></div></div>
      <button class="textsize" id="textsize" aria-pressed="false">${icon('text')}<span>Bigger text</span></button><button class="btn new" data-book="">${icon('plus')}<span class="long">New booking</span><span class="short">Book</span></button></div><main id="screen"></main></div>
    <aside id="panel" role="dialog" aria-label="Details" hidden></aside><div id="toast" role="status"></div>
    <div class="tabs" role="navigation" aria-label="Main, phone">${[['home', 'Home'], ['today', 'Today'], ['calendar', 'Calendar'], ['clients', 'Clients']].map(([k, l]) => `<button data-nav="${k}">${icon(k)}<span>${l}</span></button>`).join('')}<button id="more">${icon('more')}<span>More</span></button></div>`);
  const go = () => { const key = location.hash.slice(1); state.screen = SECTIONS.some((s) => s[0] === key) ? key : 'home'; closePanel(); draw(); scrollTo(0, 0); };
  addEventListener('hashchange', go);
  $('#branch').addEventListener('change', (e) => { state.branch = Number(e.target.value); closePanel(); draw(); });
  $('#search').addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase(), hits = q ? CLIENTS.filter((c) => `${c.name} ${c.need}`.toLowerCase().includes(q)) : [];
    $('#found').hidden = !q;
    $('#found').innerHTML = hits.map((c) => `<button data-client="${CLIENTS.indexOf(c)}" data-open>${face(c.name)}<span><strong>${c.name}</strong><span>${c.need}</span></span></button>`).join('') || '<p>No client with that name.</p>';
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closePanel(); $('#found').hidden = true; } });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!e.target.closest('.search')) $('#found').hidden = true;
    if (!b) return;
    const d = b.dataset;
    if (b.id === 'textsize') { const on = document.documentElement.classList.toggle('bigger'); b.setAttribute('aria-pressed', on); }
    else if (b.id === 'more') openPanel('All sections', `<div class="all">${SECTIONS.map(([k, l]) => `<button data-nav="${k}">${icon(k)}<span>${l}</span></button>`).join('')}</div>`);
    else if (d.nav || d.go) { state.filter = ['quiet', 'ending'].includes(d.filter) ? d.filter : 'all'; const key = d.nav ?? d.go; if (location.hash.slice(1) === key) go(); else location.hash = key; }
    else if ('close' in d) closePanel();
    else if (d.chip) { state.filter = d.chip; draw(); $(`[data-chip="${d.chip}"]`).focus(); }
    else if (d.client) { state.client = Number(d.client); state.filter = 'all'; $('#found').hidden = true; $('#search').value = ''; if (innerWidth < 1100 || 'open' in d && state.screen !== 'clients') openPanel(CLIENTS[state.client].name, clientCard(CLIENTS[state.client])); else draw(); }
    else if (d.step) { const v = state.visits[d.step], was = v.status; v.status = { booked: 'here', fresh: 'here', late: 'here', here: 'now', now: 'done' }[was]; closePanel(); draw(); toast(`${v.client}: ${STATUS[v.status].toLowerCase()}.`, () => { v.status = was; draw(); }); }
    else if (d.cancel) { const v = state.visits[d.cancel]; openPanel('Cancel this visit?', `<p>${v.client}, ${clock(v.at)} with ${staffOf(v)[0]}</p><div class="advice"><p><strong>It starts in less than 24 hours.</strong> The ₹600 fee applies unless you waive it.</p></div><div class="actions"><button class="btn" data-gone="${v.id}" data-fee="1">Cancel and charge ₹600</button><button class="btn quiet" data-gone="${v.id}">Cancel without a fee</button></div>`); }
    else if (d.gone) { const v = state.visits[d.gone], was = v.status; v.status = 'missed'; closePanel(); draw(); toast(`Visit cancelled${d.fee ? ', ₹600 added' : ', no fee'}.`, () => { v.status = was; draw(); }); }
    else if (d.visit) (state.screen === 'home' && option.onVisit ? option.onVisit : showVisit)(state.visits[d.visit]);
    else if ('book' in d) showBooking({ client: d.book, who: d.who, at: d.at });
    else if (d.say) toast(`${d.say}. This is a preview.`);
  });
  go();
}
