/* Charts for the chosen design. Plain SVG and HTML; every chart can also be read as a table. */
const HUE = { phy: '#2A6FDB', mas: '#B7791F', str: '#7B55C7', run: '#1D8A6B', ink: '#33475B', grey: '#B4BFCA' };
const lakh = (n) => (n >= 10000000 ? `₹${(n / 10000000).toFixed(2)} crore` : n >= 100000 ? `₹${(n / 100000).toFixed(n >= 1000000 ? 1 : 2).replace(/\.?0+$/, '')} lakh` : rupees(Math.round(n)));
const whole = (n) => Math.round(n).toLocaleString('en-IN');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/* Title, optional controls, the chart, and a button that shows the same numbers as a table. */
function chart({ id, title, note = '', side = '', body, table, cls = '' }) {
  const open = ui.tables.has(id), [heads, ...rows] = table;
  return `<section class="panel chart ${cls}" id="c-${id}"><div class="panel-head"><div><h2>${title}</h2>${note ? `<p>${note}</p>` : ''}</div>${side}</div>
    ${open ? `<div class="table-wrap"><table><thead><tr>${heads.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : body}
    <button class="as-table" data-table="${id}" aria-pressed="${open}">${open ? 'Show chart' : 'Show as table'}</button></section>`;
}
const ui = { tables: new Set(), period: 'month', part: {} };

/* ---- Ring and pie: parts of one total. Point at or tap a part to read it in the middle. ---- */
const point = (r, turn) => [100 + r * Math.sin(turn * 2 * Math.PI), 100 - r * Math.cos(turn * 2 * Math.PI)].map((n) => n.toFixed(2)).join(' ');
function ring({ id, parts, format = whole, total, label, inner = 62 }) {
  const sum = parts.reduce((s, p) => s + p.value, 0);
  let at = 0;
  const arcs = parts.map((p, i) => {
    const from = at, to = (at += p.value / sum), big = to - from > .5 ? 1 : 0, r = 96;
    const path = inner ? `M${point(r, from)}A${r} ${r} 0 ${big} 1 ${point(r, to)}L${point(inner, to)}A${inner} ${inner} 0 ${big} 0 ${point(inner, from)}Z` : `M100 100L${point(r, from)}A${r} ${r} 0 ${big} 1 ${point(r, to)}Z`;
    const mid = (from + to) / 2, share = Math.round((to - from) * 100);
    const text = !inner && share >= 9 ? `<text x="${point(62, mid).split(' ')[0]}" y="${point(62, mid).split(' ')[1]}">${share}%</text>` : '';
    return `<g class="slice" data-ring="${id}" data-i="${i}"><path d="${path}" fill="${p.color}"/>${text}</g>`;
  }).join('');
  return `<div class="ring" data-ring-box="${id}"><div class="ring-plot"><svg viewBox="0 0 200 200" role="img" aria-label="${esc(label)}: ${parts.map((p) => `${esc(p.name)} ${esc(format(p.value))}`).join(', ')}">${arcs}</svg>
    ${inner ? `<div class="ring-mid" aria-live="polite" data-rest="${esc(total[0])}|${esc(total[1])}"><b>${esc(total[0])}</b><span>${esc(total[1])}</span></div>` : ''}</div>
    <ul class="ring-key">${parts.map((p, i) => `<li><button data-ring="${id}" data-i="${i}" data-value="${esc(format(p.value))}" data-name="${esc(p.name)}" data-share="${Math.round((p.value / sum) * 100)}" ${p.go ? `data-go="${p.go}"` : ''}><i style="background:${p.color}"></i><span>${esc(p.name)}</span><b>${esc(format(p.value))}</b></button></li>`).join('')}</ul></div>`;
}

/* ---- Running total: each day's money is one step up. This period against the one before. ---- */
function steps({ id, days, before, label }) {
  const W = 720, H = 350, L = 64, R = 14, T = 16, B = 30, slots = Math.max(days.length, before.length, 1), top = Math.max(...days.map((d) => d.sum), ...before.map((d) => d.sum));
  const unit = top > 1600000 ? 500000 : top > 700000 ? 250000 : 200000, max = Math.ceil(top / unit) * unit;
  const x = (i) => L + (i / slots) * (W - L - R), y = (v) => T + (1 - v / max) * (H - T - B);
  const path = (list) => `M${x(0)} ${y(0)}` + list.map((d, i) => `V${y(d.sum).toFixed(1)}H${x(i + 1).toFixed(1)}`).join('');
  const ticks = Array.from({ length: Math.round(max / unit) + 1 }, (_, i) => i * unit);
  const every = slots > 12 ? 5 : 1, last = days.at(-1);
  return `<div class="steps" data-steps="${id}" tabindex="0" role="group" aria-label="${esc(label)}. Use the left and right arrow keys to read each day."><svg viewBox="0 0 ${W} ${H}" aria-hidden="true">
    ${ticks.map((t) => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/><text class="axis" x="${L - 10}" y="${y(t) + 5}" text-anchor="end">${t ? `₹${t / 100000} L` : '0'}</text>`).join('')}
    ${(days.length >= before.length ? days : before).map((d, i) => (i % every === 0 ? `<text class="axis" x="${(x(i) + x(i + 1)) / 2}" y="${H - 8}" text-anchor="middle">${d.short}</text>` : '')).join('')}
    <path class="before" d="${path(before)}"/><path class="fill" d="${path(days)}V${y(0)}Z"/><path class="now" d="${path(days)}"/>
    <circle class="end" cx="${x(days.length)}" cy="${y(last.sum)}" r="5"/><rect class="cursor" x="0" y="${T}" width="${(x(1) - x(0)).toFixed(1)}" height="${H - T - B}"/></svg></div>
    <p class="line-key"><span><i class="k-now"></i>This ${ui.period}</span><span><i class="k-before"></i>Last ${ui.period}</span></p>`;
}

/* ---- Columns, with an optional limit line. ---- */
function columns({ items, format = whole, limit, max }) {
  const top = max ?? Math.max(...items.map((d) => d.value), limit?.value ?? 0) * 1.12;
  return `<div class="cols ${limit ? 'limited' : ''}" style="--n:${items.length}"><div class="cols-plot">${limit ? `<div class="limit" style="bottom:${(limit.value / top) * 100}%"><span>${esc(limit.name)}</span></div>` : ''}${items.map((d) => `<button class="c ${d.tone ?? ''}" ${d.go ? `data-go="${d.go}" data-filter="${d.filter ?? ''}"` : ''} data-tip="${esc(d.tip ?? `${d.name}|${format(d.value)}`)}" aria-label="${esc(`${d.name}: ${format(d.value)}`)}"><b>${esc(format(d.value))}</b><i style="height:${(d.value / top) * 100}%"></i></button>`).join('')}</div><div class="cols-names">${items.map((d) => `<span>${esc(d.name)}</span>`).join('')}</div></div>`;
}

/* ---- Heat grid: how full each hour usually is. ---- */
const heatStep = (v) => (v >= 90 ? 5 : v >= 75 ? 4 : v >= 55 ? 3 : v >= 35 ? 2 : 1);
function heat({ rows, cols, value }) {
  return `<div class="heat" style="--n:${cols.length}"><span></span>${cols.map((c) => `<span class="heat-h">${c.replace(/ (am|pm)/, '<span class="ampm"> $1</span>')}</span>`).join('')}${rows.map((r, y) => `<span class="heat-d">${r}</span>${cols.map((c, x) => { const v = value(y, x); return `<button class="h${heatStep(v)}" data-tip="${r}, ${c}|${v}% full" aria-label="${r}, ${c}: ${v}% full">${v}</button>`; }).join('')}`).join('')}</div>
    <p class="heat-key"><span>Quiet</span>${[1, 2, 3, 4, 5].map((n) => `<i class="h${n}"></i>`).join('')}<span>Full</span></p>`;
}

/* ---- Funnel: how many people are left at each stage. ---- */
function funnel(stages) {
  const W = 720, H = 190, top = stages[0][1], slot = W / stages.length, half = (n) => Math.max((n / top) * (H / 2), 5);
  return `<div class="funnel-chart"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${stages.map(([name, n], i) => { const a = half(n), b = half(stages[i + 1]?.[1] ?? n), x = i * slot, mid = H / 2; return `<path class="f${i}" data-tip="${esc(name)}|${n} people${i ? `, ${Math.round((n / stages[i - 1][1]) * 100)}% of the step before` : ''}" d="M${x} ${mid - a}C${x + slot * .55} ${mid - a} ${x + slot * .45} ${mid - b} ${x + slot - 3} ${mid - b}V${mid + b}C${x + slot * .45} ${mid + b} ${x + slot * .55} ${mid + a} ${x} ${mid + a}Z"/>`; }).join('')}</svg><ul>${stages.map(([name, n], i) => `<li style="--w:${(n / top) * 100}%"><b>${n}</b><span>${name}</span>${i ? `<small>${Math.round((n / stages[i - 1][1]) * 100)}% go on</small>` : '<small>&nbsp;</small>'}</li>`).join('')}</ul></div>`;
}

/* ---- Two bars per row on one rupee scale. ---- */
function pairs(rows) {
  const top = Math.max(...rows.flatMap((r) => [r.a, r.b]));
  return `<ul class="pairs">${rows.map((r) => `<li data-tip="${esc(r.name)}|${rupees(r.a)} spent, ${rupees(r.b)} sold"><div class="who"><strong>${r.name}</strong><span>${r.say}</span></div><div><span class="p a"><i style="width:${(r.a / top) * 100}%"></i><em>${rupees(r.a)}</em></span><span class="p b"><i style="width:${(r.b / top) * 100}%"></i><em>${r.b ? rupees(r.b) : 'Nothing sold'}</em></span></div></li>`).join('')}</ul><p class="line-key"><span><i class="k-a"></i>Spent on the ad</span><span><i class="k-b"></i>Packages sold from it</span></p>`;
}

/* ---- Pointer, touch and keyboard ---- */
const tip = document.createElement('div');
tip.id = 'tip';
tip.hidden = true;
function showTip(text, x, y) {
  const [small, big] = text.split('|');
  tip.replaceChildren(Object.assign(document.createElement('b'), { textContent: big ?? small }), ...(big ? [Object.assign(document.createElement('span'), { textContent: small })] : []));
  tip.hidden = false;
  const w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = `${Math.min(Math.max(x - w / 2, 8), innerWidth - w - 8)}px`;
  tip.style.top = `${y - h - 14 < 8 ? y + 18 : y - h - 14}px`;
}
function lightRing(id, i) {
  const box = $(`[data-ring-box="${id}"]`);
  if (!box) return;
  box.classList.toggle('picked', i !== null);
  $$('[data-i]', box).forEach((el) => el.classList.toggle('on', el.dataset.i === String(i)));
  const mid = $('.ring-mid', box), b = i === null ? null : $(`button[data-i="${i}"]`, box);
  if (!mid) return;
  const [big, small] = b ? [b.dataset.value, `${b.dataset.name}, ${b.dataset.share}%`] : mid.dataset.rest.split('|');
  mid.firstElementChild.textContent = big;
  mid.lastElementChild.textContent = small;
}
function stepTo(box, i) {
  const { days, before } = box.series, n = Math.max(days.length, before.length), k = Math.min(Math.max(i, 0), n - 1), rect = box.getBoundingClientRect(), scale = rect.width / 720, width = (720 - 64 - 14) / n;
  box.at = k;
  const cursor = $('.cursor', box);
  cursor.setAttribute('x', 64 + k * width);
  cursor.classList.add('on');
  const d = days[k], p = before[k], text = [d && `This ${ui.period}: ${lakh(d.sum)}`, p && `Last ${ui.period}: ${lakh(p.sum)}`].filter(Boolean).join('. ');
  showTip(`${(d ?? p).name}|${text}`, rect.left + (64 + (k + .5) * width) * scale, rect.top + 60 * scale);
}
const leave = () => { tip.hidden = true; $$('.cursor.on').forEach((c) => c.classList.remove('on')); };
document.addEventListener('pointerover', (e) => { const el = e.target.closest?.('[data-ring]'); if (el) lightRing(el.dataset.ring, el.dataset.i); else $$('.ring.picked').forEach((b) => lightRing(b.dataset.ringBox, null)); });
document.addEventListener('pointermove', (e) => {
  const box = e.target.closest?.('[data-steps]'), el = e.target.closest?.('[data-tip]');
  if (box) { const r = box.getBoundingClientRect(), n = Math.max(box.series.days.length, box.series.before.length); stepTo(box, Math.floor(((e.clientX - r.left) / r.width * 720 - 64) / ((720 - 78) / n))); } else if (el) showTip(el.dataset.tip, e.clientX, e.clientY); else if (!tip.hidden) leave();
});
document.addEventListener('focusin', (e) => {
  const el = e.target;
  if (!el.matches(':focus-visible')) return;
  if (el.dataset.ring) lightRing(el.dataset.ring, el.dataset.i);
  else if (el.dataset.tip) { const r = el.getBoundingClientRect(); showTip(el.dataset.tip, r.left + r.width / 2, r.top); } else if ('steps' in el.dataset) stepTo(el, el.series.days.length - 1);
});
document.addEventListener('focusout', (e) => { leave(); if (e.target.dataset?.ring) lightRing(e.target.dataset.ring, null); });
document.addEventListener('keydown', (e) => { const box = e.target.closest?.('[data-steps]'); if (box && ['ArrowLeft', 'ArrowRight'].includes(e.key)) { e.preventDefault(); stepTo(box, (box.at ?? box.series.days.length - 1) + (e.key === 'ArrowRight' ? 1 : -1)); } });
addEventListener('scroll', leave, { passive: true });
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const { table, period } = b.dataset;
  if (table) { ui.tables.has(table) ? ui.tables.delete(table) : ui.tables.add(table); draw(); $(`[data-table="${table}"]`).focus(); }
  if (period) { ui.period = period; draw(); $(`[data-period="${period}"]`).focus(); }
});
