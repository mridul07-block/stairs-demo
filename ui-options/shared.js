/* Shared sample content, so the four options differ only in design. Every person is invented. */
const DATA = {
  date: 'Friday 18 December',
  branches: [
    { name: 'Koramangala', used: 352, have: 396, next: 'Today 5:15 pm' },
    { name: 'Indiranagar', used: 204, have: 252, next: 'Today 3:00 pm' },
    { name: 'Ulsoor', used: 219, have: 288, next: 'Today 2:30 pm' },
    { name: 'New BEL Road', used: 69, have: 108, next: 'Today 12:45 pm' },
    { name: 'Whitefield', used: 84, have: 144, next: 'Today 11:30 am' },
  ].map((b) => ({ ...b, full: Math.round((b.used / b.have) * 100) })),
  risks: [
    { key: 'quiet', title: 'Clients gone quiet', count: 23, unit: 'clients', amount: 241500, why: 'Paid sessions left, no visit in 14 days', action: 'Message 23 clients' },
    { key: 'expiring', title: 'Packages expiring', count: 14, unit: 'packages', amount: 186000, why: 'End within 14 days with sessions unused', action: 'Remind 14 clients' },
    { key: 'fees', title: 'Cancellation fees not collected', count: 19, unit: 'late cancellations', amount: 11400, why: 'Inside 24 hours this month, ₹600 each', action: 'Review 19 fees' },
    { key: 'leads', title: 'Leads waiting for a reply', count: 6, unit: 'people', amount: null, why: 'Asked to speak to a person', action: 'Open 6 chats' },
  ],
  today: { sessions: 142, done: 61, money: 124600, leads: 17, adLeads: 11 },
  client: {
    name: 'Ananya Rao', about: 'Runner, 34. Left knee pain since September', branch: 'Koramangala',
    plan: 'Fit2Run all-inclusive', until: '24 January', source: 'Instagram ad: knee pain',
    wallet: [
      { name: 'Physiotherapy', left: 4, total: 6 },
      { name: 'Deep tissue massage', left: 5, total: 6 },
      { name: 'Strength session', left: 3, total: 6 },
      { name: 'Nutrition plan', left: 2, total: 3 },
    ],
    pain: [8, 7, 5, 4, 3],
    visits: [
      ['Today, 10:00 am', 'Physiotherapy', 'Kavya N.'],
      ['Mon 21 Dec, 7:30 am', 'Strength session', 'Dev K.'],
      ['Wed 23 Dec, 6:00 pm', 'Deep tissue massage', 'Rohit B.'],
    ],
  },
  people: [
    ['Kavya N.', 'Physio'], ['Arun P.', 'Physio'], ['Meera S.', 'Physio'], ['Dev K.', 'Strength coach'], ['Rohit B.', 'Massage'],
  ],
  /* person, start hour, length in hours, client, service, status */
  appts: [
    [0, 9, 1, 'Vikram S.', 'Physiotherapy', 'done'], [0, 10, 1, 'Ananya Rao', 'Physiotherapy', 'now'], [0, 11.5, 1, 'Farah K.', 'First visit', 'booked'], [0, 13.5, 1, 'Joseph M.', 'Physiotherapy', 'booked'],
    [1, 9, 1, 'Leela R.', 'Physiotherapy', 'done'], [1, 10.5, 1, 'Nikhil T.', 'Post-surgery rehab', 'arrived'], [1, 12, 1, 'Sana Q.', 'First visit', 'whatsapp'], [1, 14, 1, 'Gopal V.', 'Physiotherapy', 'booked'],
    [2, 9.5, 1, 'Maya D.', 'Dry needling', 'done'], [2, 10.5, 1, 'Imran H.', 'Physiotherapy', 'late'], [2, 12, 1, 'Tara J.', 'Physiotherapy', 'booked'], [2, 13, 1, 'Neel C.', 'Physiotherapy', 'booked'],
    [3, 9, 1, 'Asha M.', 'Strength session', 'done'], [3, 10, 1, 'Karan B.', 'Strength session', 'now'], [3, 11, 1, 'Divya L.', 'Strength session', 'booked'], [3, 13, 1, 'Ritu P.', 'Strength session', 'booked'],
    [4, 9.5, 1, 'Suresh A.', 'Massage', 'done'], [4, 11, 1, 'Pooja N.', 'Massage', 'booked'], [4, 13.5, 1, 'Alok G.', 'Massage', 'booked'],
  ],
};
DATA.atRisk = DATA.risks.reduce((sum, r) => sum + (r.amount ?? 0), 0);

const STATUS = { done: 'Finished', now: 'In session', arrived: 'Arrived', booked: 'Booked', late: 'Running late', whatsapp: 'New, from WhatsApp' };
const rupees = (n) => '₹' + n.toLocaleString('en-IN');
const clock = (h) => `${((Math.floor(h) + 11) % 12) + 1}:${h % 1 ? '30' : '00'} ${h < 12 ? 'am' : 'pm'}`;
const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];

/* ---- Calendar: columns on a wide screen, a list on a phone ---- */
function calendar() {
  const from = 9, hours = 6, pos = (h) => ((h - from) / hours) * 100;
  const card = ([, start, , who, what, status]) =>
    `<span class="appt-time">${clock(start)}</span><strong>${who}</strong><span>${what}</span><span class="tag tag-${status}">${STATUS[status]}</span>`;
  const columns = DATA.people.map(([name, role], i) => `
    <div class="cal-col"><div class="cal-who"><strong>${name}</strong><span>${role}</span></div>
      <div class="cal-day">${DATA.appts.filter((a) => a[0] === i).map((a) =>
        `<button class="appt is-${a[5]}" style="top:${pos(a[1])}%;height:calc(${(a[2] / hours) * 100}% - 4px)" ${a[3] === DATA.client.name ? 'data-go="client"' : ''}>${card(a)}</button>`).join('')}
        <div class="cal-now" style="top:${pos(10.35)}%"></div>
      </div></div>`).join('');
  const ticks = Array.from({ length: hours }, (_, i) => `<span style="top:${(i / hours) * 100}%">${clock(from + i).replace(':00', '')}</span>`).join('');
  const list = [...DATA.appts].filter((a) => a[5] !== 'done').sort((a, b) => a[1] - b[1]).map((a) =>
    `<li><button class="row is-${a[5]}" ${a[3] === DATA.client.name ? 'data-go="client"' : ''}>${card(a)}<span class="row-with">with ${DATA.people[a[0]][0]}</span></button></li>`).join('');
  return `<div class="cal"><div class="cal-hours"><div class="cal-who"></div><div class="cal-day">${ticks}<b class="cal-clock" style="top:${pos(10.35)}%">10:20</b></div></div>${columns}</div><ul class="cal-list">${list}</ul>`;
}

/* ---- Pain line: one series, labelled at its two ends ---- */
function painLine() {
  const p = DATA.client.pain, w = 320, h = 150, x = (i) => 14 + (i * (w - 28)) / (p.length - 1), y = (v) => 14 + ((10 - v) / 10) * (h - 34);
  return `<figure class="pain"><svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Pain over 5 visits: ${p.join(', ')} out of 10">
    ${[0, 5, 10].map((v) => `<line class="grid" x1="0" x2="${w}" y1="${y(v)}" y2="${y(v)}"/>`).join('')}
    <polyline class="line" points="${p.map((v, i) => `${x(i)},${y(v)}`).join(' ')}"/>
    ${p.map((v, i) => `<circle class="dot" cx="${x(i)}" cy="${y(v)}" r="5"><title>Visit ${i + 1}: ${v} out of 10</title></circle>`).join('')}
    <text x="${x(0) - 4}" y="${y(p[0]) - 11}">${p[0]}</text><text x="${x(p.length - 1) - 4}" y="${y(p.at(-1)) - 12}">${p.at(-1)}</text>
    <text class="axis" x="0" y="${h - 1}">Visit 1</text><text class="axis" x="${w}" y="${h - 1}" text-anchor="end">Visit ${p.length}</text>
  </svg></figure>`;
}

/* ---- Client page; each option draws the wallet its own way ---- */
function client(wallet) {
  const c = DATA.client;
  return `<header class="client-head"><div><h1>${c.name}</h1><p>${c.about}</p></div>
      <div class="actions"><button class="btn" data-say="Session started for ${c.name}">Start session</button><button class="btn quiet" data-say="Booking form would open here">Book next visit</button></div></header>
    <div class="client-grid">
      <section class="panel wallet"><div class="panel-head"><h2>${c.plan}</h2><p>Sessions left. Valid until ${c.until}</p></div>${c.wallet.map(wallet).join('')}</section>
      <section class="panel"><div class="panel-head"><h2>Pain, out of 10</h2><p>Down from 8 to 3 in 5 visits</p></div>${painLine()}</section>
      <section class="panel"><div class="panel-head"><h2>Next visits</h2></div><ul class="visits">${c.visits.map(([when, what, who]) => `<li><strong>${when}</strong><span>${what}, ${who}</span></li>`).join('')}</ul></section>
      <section class="panel"><div class="panel-head"><h2>From the health form</h2></div><dl class="facts"><dt>Worse with</dt><dd>Downhill running, stairs</dd><dt>Goal</dt><dd>10 km race in April</dd><dt>Warning signs</dt><dd>None reported</dd><dt>Came from</dt><dd>${c.source}</dd></dl></section>
    </div>`;
}

/* ---- Screens, navigation and preview-only buttons ---- */
function start({ home, wallet }) {
  $('[data-screen="home"]').innerHTML = home();
  $('[data-screen="calendar"]').innerHTML =
    `<header class="page-head"><div><h1>Calendar</h1><p>Koramangala, ${DATA.date}</p></div><div class="actions"><button class="btn" data-say="Booking form would open here">Book a visit</button></div></header>${calendar()}`;
  $('[data-screen="client"]').innerHTML = client(wallet);
  const go = (name) => {
    $$('[data-screen]').forEach((s) => (s.hidden = s.dataset.screen !== name));
    $$('nav [data-go]').forEach((b) => (b.dataset.go === name ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
    scrollTo(0, 0);
  };
  const toast = Object.assign(document.createElement('div'), { className: 'toast' });
  toast.setAttribute('role', 'status');
  document.body.append(toast);
  let timer;
  document.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.go) { location.hash = button.dataset.go; return; }
    if (button.dataset.say) {
      toast.textContent = `${button.dataset.say}. Preview only, nothing was sent.`;
      toast.classList.add('show');
      clearTimeout(timer);
      timer = setTimeout(() => toast.classList.remove('show'), 3200);
    }
  });
  const fromHash = () => go(['home', 'calendar', 'client'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'home');
  addEventListener('hashchange', fromHash);
  fromHash();
}
const nav = () => [['home', 'Home'], ['calendar', 'Calendar'], ['client', 'Client']].map(([key, label]) => `<button data-go="${key}">${label}</button>`).join('');
