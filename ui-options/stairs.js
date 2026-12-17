/* The chosen design: option E, with F's coloured day, bigger text and charts. Sample data only. */

/* ---- Money: one amount per day, Sundays closed. Totals on every chart are added up from these. ---- */
const MONTHS = ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const receipts = (month, until, level) => {
  const days = [];
  let sum = 0;
  for (let d = 1; d <= until; d += 1) {
    const date = new Date(2026, month, d), weekday = date.getDay();
    const amount = weekday === 0 ? 0 : month === 11 && d === 18 ? 124600 : Math.round((level * (1 + [0, .16, .02, -.04, -.08, .04, .1][weekday] + (((d * 37 + month * 11) % 19) - 9) / 60)) / 100) * 100;
    sum += amount;
    days.push({ amount, sum, short: String(d), name: date.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }) });
  }
  return days;
};
const december = receipts(11, 18, 124000), november = receipts(10, 30, 115000);
const weekOf = (days, from, to) => { let sum = 0; return days.slice(from - 1, to).map((d) => ({ ...d, sum: (sum += d.amount), short: d.name.slice(0, 3) })); };
const MONEY = {
  week: { days: weekOf(december, 14, 18), before: weekOf(december, 7, 12) },
  month: { days: december, before: november },
};
const total = (days) => days.reduce((s, d) => s + d.amount, 0);
const halfYear = [2480000, 2560000, 2690000, 2740000, total(november), total(december)];
const SPLIT = { week: [.54, .13, .17, .16], month: [.52, .14, .18, .16], half: [.56, .15, .17, .12] };
const PARTS = [['Physiotherapy', HUE.phy], ['Massage', HUE.mas], ['Strength', HUE.str], ['Fit2Run', HUE.run]];

function money() {
  const switcher = `<div class="switch" role="group" aria-label="Period">${[['week', 'This week'], ['month', 'This month'], ['half', '6 months']].map(([k, t]) => `<button data-period="${k}" aria-pressed="${ui.period === k}">${t}</button>`).join('')}</div>`;
  const half = ui.period === 'half', { days, before } = half ? { days: [], before: [] } : MONEY[ui.period];
  const now = half ? halfYear.reduce((a, b) => a + b, 0) : total(days), same = half ? 0 : total(before.slice(0, days.length)), change = half ? 0 : Math.round((now / same - 1) * 100);
  const line = chart({
    id: 'money', cls: 'wide', title: `${lakh(now)} received`, side: switcher,
    note: half ? 'July to 18 December' : `${Math.abs(change)}% ${change >= 0 ? 'more' : 'less'} than the same days last ${ui.period}`,
    body: half ? columns({ items: halfYear.map((value, i) => ({ name: i === 5 ? 'Dec so far' : MONTHS[i], value, tone: i === 5 ? 'now' : '' })), format: (n) => `₹${(n / 100000).toFixed(1)} L` }) : steps({ id: 'money', days, before, label: `Money received this ${ui.period}: ${lakh(now)}` }),
    table: half ? [['Month', 'Received'], ...halfYear.map((v, i) => [i === 5 ? 'Dec so far' : MONTHS[i], rupees(v)])] : [['Day', 'Received', 'Total so far'], ...days.map((d) => [d.name, rupees(d.amount), rupees(d.sum)])],
  });
  const parts = PARTS.map(([name, color], i) => ({ name, color, value: Math.round((now * SPLIT[ui.period][i]) / 100) * 100 }));
  return `<div class="row money">${line}${chart({ id: 'split', title: 'Where it comes from', note: half ? 'Last 6 months' : `This ${ui.period}`, body: ring({ id: 'split', parts, format: lakh, total: [lakh(now), 'in total'], label: 'Money by service', inner: 0 }), table: [['Service', 'Received', 'Share'], ...parts.map((p, i) => [p.name, rupees(p.value), `${Math.round(SPLIT[ui.period][i] * 100)}%`])] })}</div>`;
}

/* ---- Today ---- */
const DAY = [{ name: 'Finished', value: 61, color: HUE.ink, go: 'today' }, { name: 'Here now', value: 14, color: HUE.phy, go: 'today' }, { name: 'Still to come', value: 62, color: HUE.grey, go: 'today' }, { name: 'Cancelled', value: 5, color: '#C9772B', go: 'today' }];
const dayRing = () => chart({ id: 'visits', title: 'Visits today', note: 'All five branches', body: ring({ id: 'visits', parts: DAY, total: ['61 of 142', 'finished'], label: 'Visits today' }), table: [['Visits', 'How many'], ...DAY.map((d) => [d.name, d.value])] });
const serviceKey = (b) => `<div class="key">${[...new Set(b.staff.map((s) => s[1]))].map((s) => `<span class="${s}">${SERVICES[s].name}</span>`).join('')}</div>`;
function dayStrip() {
  const b = BRANCHES[state.branch], left = (h) => ((h - 9) / 9) * 100;
  return `<section class="panel day"><div class="panel-head"><div><h2>${b.name} today</h2><p>Click a name to open the visit</p></div>${serviceKey(b)}</div><div class="strip"><div class="strip-hours"><span></span><div>${Array.from({ length: 9 }, (_, i) => `<span>${clock(9 + i).replace(':00', '')}</span>`).join('')}</div></div>${b.staff.map(([name, s], who) => `<div class="strip-row"><strong>${name}</strong><div class="strip-line">${visitsHere().filter((v) => v.who === who).map((v) => `<button class="${s} ${v.status}" data-visit="${v.id}" data-tip="${clock(v.at)}, ${STATUS[v.status].toLowerCase()}|${esc(v.client)}" style="left:${left(v.at)}%" aria-label="${clock(v.at)}, ${esc(v.client)}, ${STATUS[v.status]}">${v.client}</button>`).join('')}</div></div>`).join('')}</div></section>`;
}

/* ---- Branches and busy hours ---- */
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], HOURS = Array.from({ length: 9 }, (_, i) => clock(9 + i).replace(':00', ''));
const busy = (y, x) => Math.max(8, Math.min(100, Math.round(BRANCHES[state.branch].full + [4, -4, -8, -2, 5, 8][y] + [4, 12, 8, -8, -26, -16, -4, 10, 12][x] + (((x * 7 + y * 5 + state.branch * 3) % 9) - 4))));
const busyHours = () => chart({ id: 'busy', title: `Busy hours at ${BRANCHES[state.branch].name}`, note: 'How full each hour usually is, in %. Last 4 weeks', body: heat({ rows: DAYS, cols: HOURS, value: busy }), table: [['Day', ...HOURS], ...DAYS.map((d, y) => [d, ...HOURS.map((_, x) => `${busy(y, x)}%`)])] });
const fullness = () => chart({
  id: 'full', title: 'How full each branch is', note: 'Physio hours booked this week', side: state.screen === 'team' ? '' : more('team', 'See team'),
  body: `<ul class="full">${BRANCHES.map((b) => `<li data-tip="${b.name}|${b.used} of ${b.have} hours booked"><span>${b.name}</span><div class="track ${b.full > 85 ? 'high' : ''}"><i style="width:${b.full}%"></i></div><b>${b.full}%</b></li>`).join('')}<li class="aim"><span></span><div><em>Aim for 80%</em></div><b></b></li></ul><p class="say"><strong>Move one physio from Whitefield to Koramangala.</strong> Koramangala is one short this week and Whitefield has one to spare.</p>`,
  table: [['Branch', 'Hours booked', 'Hours available', 'Full'], ...BRANCHES.map((b) => [b.name, b.used, b.have, `${b.full}%`])],
});

/* ---- The other screens, with charts where a picture helps ---- */
const ENDING = [['This week', 8], ['21 Dec', 6], ['28 Dec', 17], ['4 Jan', 22], ['11 Jan', 19], ['18 Jan', 25]];
const SOURCES = [{ name: 'Meta ads', value: 412, color: HUE.phy }, { name: 'Google', value: 96, color: HUE.mas }, { name: 'WhatsApp', value: 74, color: HUE.str }, { name: 'Friend or doctor', value: 58, color: HUE.run }];
const basePackages = SCREENS.packages, baseLeads = SCREENS.leads;
SCREENS.packages = () => {
  const old = document.createElement('div');
  old.innerHTML = basePackages();
  const [title, list] = [$('.head', old).outerHTML, $('.table-wrap', old).outerHTML], used = 2960, left = 1184;
  const parts = [{ name: 'Used', value: used, color: HUE.ink }, { name: 'Still to give', value: left, color: HUE.phy }];
  return `${title}<div class="row even">${chart({ id: 'ending', title: 'Packages ending each week', note: '14 end within 2 weeks', body: columns({ items: ENDING.map(([name, value], i) => ({ name, value, tone: i < 2 ? 'now' : '', go: 'clients', filter: 'ending', tip: `Week of ${name}|${value} packages end` })) }), table: [['Week', 'Packages ending'], ...ENDING] })}${chart({ id: 'owed', title: 'Sessions clients have paid for', note: `${rupees(1840000)} of sessions still to give`, body: ring({ id: 'owed', parts, total: [whole(left), 'still to give'], label: 'Paid sessions' }), table: [['Sessions', 'How many'], ['Used', whole(used)], ['Still to give', whole(left)]] })}</div>${list}`;
};
SCREENS.leads = () => baseLeads().replace('<div class="board">', `<div class="row even">${chart({ id: 'sources', title: 'Where leads come from', note: 'Last 30 days', body: ring({ id: 'sources', parts: SOURCES, total: [whole(SOURCES.reduce((s, p) => s + p.value, 0)), 'leads'], label: 'Leads by source' }), table: [['Source', 'Leads'], ...SOURCES.map((s) => [s.name, s.value])] })}${chart({ id: 'reply', title: 'How fast leads get a reply', note: 'Average minutes, by the hour they wrote', body: columns({ items: [['Before 9 am', 3], ['9 am to 1 pm', 6], ['1 to 5 pm', 9], ['5 to 9 pm', 4], ['After 9 pm', 3]].map(([name, value]) => ({ name, value })), format: (n) => `${n} min` }), table: [['Time', 'Minutes'], ['Before 9 am', 3], ['9 am to 1 pm', 6], ['1 to 5 pm', 9], ['5 to 9 pm', 4], ['After 9 pm', 3]] })}</div><div class="board">`);
SCREENS.marketing = () => head('Marketing', 'Meta ads, last 30 days') + `<p class="sum"><b>${rupees(84000)}</b> spent on ads brought <b>41 paying clients</b> and <b>${rupees(674000)}</b> of packages. Each new client cost <b>${rupees(2049)}</b>.</p>
  ${chart({ id: 'funnel', title: 'From first chat to paid', body: funnel(FUNNEL), table: [['Step', 'People'], ...FUNNEL] })}
  ${chart({ id: 'ads', title: 'What each ad cost and what it sold', body: pairs(ADS.map((a) => ({ name: a.name, a: a.spend, b: a.value, say: a.say }))), table: [['Ad', 'Spent', 'Chats', 'Paying clients', 'Sold'], ...ADS.map((a) => [a.name, rupees(a.spend), a.chats, a.paid, rupees(a.value)])] })}`;
SCREENS.team = () => {
  const b = BRANCHES[state.branch], need = [1, 1.02, 1.05, 1.08].map((g) => Math.round(b.used * g)), weeks = ['This week', '21 Dec', '28 Dec', '4 Jan'], people = state.branch === 0 ? TEAM : b.staff.map(([n, s], i) => [n, s, Math.round(36 * (b.full / 100)) + ((i * 5) % 7) - 3, 90 + ((i * 3) % 8), 70 + ((i * 5) % 14), 92 + ((i * 3) % 9)]);
  return head('Team', `${b.name} and all branches`) + `<div class="row even">${fullness()}${chart({ id: 'need', title: `Physio hours needed at ${b.name}`, note: 'Next 4 weeks, from bookings and packages', body: columns({ items: need.map((value, i) => ({ name: weeks[i], value, tone: value > b.have * .85 ? 'high' : '', tip: `${weeks[i]}|${value} of ${b.have} hours needed` })), limit: { value: b.have, name: `All ${b.have} hours we have` } }), table: [['Week', 'Hours needed', 'Hours we have'], ...need.map((v, i) => [weeks[i], v, b.have])] })}</div>
    ${panel(`${b.name} team this week`, `<div class="table-wrap"><table class="people"><thead><tr><th>Person</th><th>Hours booked, of 36</th><th>Clients who came</th><th>Booked again</th><th>Notes on time</th></tr></thead><tbody>${people.map(([name, s, h, came, again, notes]) => `<tr><td><strong>${name}</strong><span>${SERVICES[s].name}</span></td><td><div class="cell-bar"><div class="track"><i style="width:${Math.min(100, (h / 36) * 100)}%;background:${HUE[s]}"></i></div><b>${h}</b></div></td><td>${came}%</td><td>${again}%</td><td>${notes}%</td></tr>`).join('')}</tbody></table></div>`)}`;
};

startApp({
  name: 'Stairs',
  home: () => head('Good morning', 'Friday 18 December') + `<div class="row first">${dayRing()}${panel('Needs your attention', riskRows())}</div>${dayStrip()}${money()}<div class="row even">${fullness()}${busyHours()}</div>`,
  after: () => {
    tip.hidden = true;
    const box = $('[data-steps]');
    if (box) box.series = MONEY[ui.period];
  },
});
document.body.append(tip);
