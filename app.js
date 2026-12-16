{
const C = window.LucaCore, TZ = C.TZ;
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = u => /^https:\/\//.test(String(u || '')) ? u : '#';
const KIND = { opdracht: 'Opdracht', toets: 'Toets', examen: 'Examen', jury: 'Jury', fysiek: 'Fysiek indienen', moment: 'Moment', eigen: 'Eigen' };
const MON = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
const LEADS = [{ id: 'd3', ms: 3 * 864e5, label: '3 dagen vooraf' }, { id: 'd1', ms: 864e5, label: '1 dag vooraf' }, { id: 'h3', ms: 3 * 36e5, label: '3 uur vooraf' }];
const EMPTY_T = { items: {}, courses: [], announcements: [], meta: { sources: [] } };
const DEF_U = { done: {}, own: [], off: {}, seenAnn: {}, view: 'list', dayW: 0, leads: { d3: true, d1: true, h3: true }, sent: {} };
let T = null, U = Object.assign({}, DEF_U), uReady = true;
const canNotify = () => 'Notification' in window;
let perm = canNotify() ? Notification.permission : 'unavailable', installEv = null, lastLoad = 0;
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
try { const c = JSON.parse(localStorage.getItem('luca.cache.v2')); if (c && c.items) T = c; } catch (e) {}

const todayKey = () => C.dayKey(new Date().toISOString());
const fmtStamp = iso => iso ? new Intl.DateTimeFormat('nl-BE', { timeZone: TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : 'nog nooit';
const optDone = () => $('optDone').checked, optPast = () => $('optPast').checked;

// ---------- gegevens ----------
function courseOf(it) { return (T.courses || []).find(c => c.id === it.courseId || (it.courseCode && c.code === it.courseCode)); }
function colorOf(it) { if (it.part && C.DS_PARTS[it.part]) return C.DS_PARTS[it.part]; const c = courseOf(it); return c ? c.color : '#8e8e93'; }
function allItems() {
  if (!T) return [];
  let list = Object.values(T.items).filter(i => (i.kind !== 'moment' || /pitch|deadline/i.test(i.title)));
  list = list.map(i => (i.checks || []).some(c => /vóór dit academiejaar/.test(c)) ? Object.assign({}, i, { date: null, time: '', due: null }) : i);
  (U.own || []).forEach(o => {
    const p = o.parent && T.items[o.parent];
    list.push({ key: 'own:' + o.id, own: true, kind: 'eigen', title: o.title, date: o.date, time: o.time || '', due: o.date ? C.brussels(o.date + 'T' + (o.time || '23:59')) : null,
      courseId: p ? p.courseId : null, courseCode: p ? p.courseCode : null, courseName: p ? p.courseName : 'Eigen', part: p && p.part, parentTitle: p && p.title, checks: [], sources: [], links: [] });
  });
  return list;
}
const isDone = it => !!U.done[it.key] || it.toledoStatus === 'beoordeeld' || it.toledoStatus === 'ingediend';
function visible(it, ignorePast) {
  const c = courseOf(it);
  if (c && U.off[c.id]) return false;
  if (!optDone() && isDone(it)) return false;
  if (!ignorePast && !optPast() && it.date && it.date < todayKey()) return false;
  return true;
}
const sortItems = (a, b) => (a.due || '9999').localeCompare(b.due || '9999') || a.title.localeCompare(b.title);
function dayDiff(k) { return Math.round((new Date(k + 'T12:00:00Z') - new Date(todayKey() + 'T12:00:00Z')) / 864e5); }
function rel(it) {
  if (!it.date) return 'Geen datum';
  const d = dayDiff(it.date);
  return d === 0 ? 'vandaag' : d === 1 ? 'morgen' : d < 0 ? (-d) + ' d geleden' : 'over ' + d + ' d';
}
function whenText(it) {
  if (!it.date) return 'Geen datum';
  const wd = new Intl.DateTimeFormat('nl-BE', { timeZone: 'UTC', weekday: 'long' }).format(new Date(it.date + 'T12:00:00Z'));
  let t = it.time && it.time !== '00:00' ? ' ' + it.time : '';
  if (it.end && C.dayKey(it.end) === it.date && C.timeStr(it.end) !== it.time) t += '–' + C.timeStr(it.end);
  return wd + ' ' + (+it.date.slice(8, 10)) + ' ' + MON[+it.date.slice(5, 7) - 1] + t;
}
function upcoming() { const now = new Date().toISOString(); return allItems().filter(i => i.due && i.due > now && !isDone(i) && !(courseOf(i) && U.off[courseOf(i).id])).sort(sortItems); }

// ---------- weergave ----------
function renderChips() {
  $('chips').innerHTML = (T.courses || []).map(c => '<button class="chip' + (U.off[c.id] ? ' off' : '') + '" data-c="' + esc(c.id) + '"><span class="dot" style="background:' + esc(c.color) + '"></span>' + esc(c.name.replace(/ Digital experience$/, '')) + '</button>').join('');
}
function renderBanner() {
  const m = T.meta || {}, h = [];
  const age = m.lastSuccess ? (Date.now() - new Date(m.lastSuccess)) / 36e5 : 999;
  if (m.loginNeeded) h.push('<div class="banner glass"><span class="grow"><b>Toledo vraagt je opnieuw in te loggen.</b> Open Claude op je Mac en log zelf in bij Toledo in de ingebouwde browser. Daarna werkt de dagelijkse update weer.</span></div>');
  else if (age > 36) h.push('<div class="banner glass"><span class="grow"><b>Niet recent bijgewerkt.</b> Laatste update uit Toledo: ' + esc(fmtStamp(m.lastSuccess)) + '. Log in Claude zelf opnieuw in bij Toledo als dat gevraagd wordt; de dagelijkse update doet de rest.</span></div>');
  if (canNotify() && perm === 'default') h.push('<div class="banner glass"><span class="grow"><b>Meldingen staan uit.</b> Zet ze aan en je krijgt een seintje 3 dagen, 1 dag en 3 uur voor elke deadline.</span><button class="btn blue" id="bnNotif">Zet meldingen aan</button></div>');
  if (!standalone() && !U.hideInstall) h.push('<div class="banner glass"><span class="grow"><b>Zet Deadlines als app.</b> ' + (installEv ? 'Klik op Installeer.' : installHint()) + '</span><span class="btns">' + (installEv ? '<button class="btn blue" id="bnInstall">Installeer</button>' : '') + '<button class="btn" id="bnHide">Later</button></span></div>');
  $('banner').innerHTML = h.join('');
}
function renderHero() {
  const n = upcoming()[0];
  if (!n) { $('hero').innerHTML = ''; return; }
  const ms = new Date(n.due) - Date.now(), days = ms / 864e5;
  const big = days < 1 ? Math.max(1, Math.round(ms / 36e5)) : Math.round(days);
  const unit = days < 1 ? (big === 1 ? 'uur' : 'uur') : (big === 1 ? 'dag' : 'dagen');
  const p = Math.max(4, Math.min(100, 100 - days / 14 * 100));
  $('hero').innerHTML = '<div class="hero glass" style="--c:' + esc(colorOf(n)) + ';--p:' + p.toFixed(0) + '" data-jump="' + esc(n.key) + '">' +
    '<div class="ring"><div><b>' + big + '</b><small>' + unit + '</small></div></div>' +
    '<div class="ht"><div class="k">Eerstvolgende · ' + esc(n.courseName) + (n.part ? ' · ' + esc(n.part) : '') + '</div><h2>' + esc(n.title) + '</h2><div class="w">' + esc(whenText(n)) + (n.location ? ' · ' + esc(n.location) : '') + '</div></div></div>';
}
function taskHtml(it) {
  const done = !!U.done[it.key], col = colorOf(it);
  const dbox = it.date ? '<b>' + (+it.date.slice(8, 10)) + '</b><small>' + MON[+it.date.slice(5, 7) - 1] + '</small>' : '<b>?</b><small>datum</small>';
  const d = it.date ? dayDiff(it.date) : 99;
  let pills = '';
  if (it.own) pills += '<span class="pill own">eigen</span>';
  if (it.needsCheck) pills += '<span class="pill chk">nakijken</span>';
  if (it.toledoStatus) pills += '<span class="pill">' + esc(it.toledoStatus) + '</span>';
  return '<div class="task' + (done ? ' done' : '') + '" data-key="' + esc(it.key) + '" style="--c:' + esc(col) + '">' +
    '<div class="m"><input type="checkbox" class="ck" ' + (done ? 'checked' : '') + ' aria-label="Klaar: ' + esc(it.title) + '"><div class="db">' + dbox + '</div>' +
    '<div><div class="t">' + esc(it.title) + '</div><div class="l"><span>' + esc(it.courseName) + (it.part ? ' · ' + esc(it.part) : '') + '</span><span' + (d >= 0 && d <= 2 && !done ? ' class="soon"' : '') + '>' + esc(whenText(it) + (it.date ? ' · ' + rel(it) : '')) + '</span>' + pills + '</div></div></div>' +
    '<div class="det"><div class="meta" style="margin-bottom:8px">' + esc(KIND[it.kind] || it.kind) + (it.location ? ' · ' + esc(it.location) : '') + (it.parentTitle ? ' · hoort bij ' + esc(it.parentTitle) : '') + '</div>' +
    (it.what ? '<div class="what">' + esc(it.what) + '</div>' : '') +
    ((it.checks || []).length ? '<div class="checks"><b>Nog te controleren:</b> ' + it.checks.map(esc).join(' ') + '</div>' : '') +
    (it.note ? '<div class="note">' + esc(it.note) + '</div>' : '') +
    ((it.history || []).length ? '<div class="note">Deadline gewijzigd: ' + it.history.map(h => esc(C.fmt(h.from)) + ' → ' + esc(C.fmt(h.to))).join('; ') + '</div>' : '') +
    '<div class="links">' + (it.sources || []).concat(it.links || []).map(s => '<a href="' + esc(safeUrl(s.url)) + '" target="_blank" rel="noopener">' + esc(s.label) + ' ↗</a>').join('') + '</div>' +
    (it.own ? '<button class="del">Verwijder tussendeadline</button>' : '') + '</div></div>';
}
function renderList() {
  const items = allItems().filter(i => visible(i)).sort(sortItems);
  const t = todayKey(), wk = C.dayKey(new Date(Date.now() + 7 * 864e5).toISOString());
  const groups = [['Vandaag en eerder', i => i.date && i.date <= t], ['Deze week', i => i.date && i.date > t && i.date <= wk], ['Later', i => i.date && i.date > wk], ['Zonder datum', i => !i.date]];
  $('viewList').innerHTML = groups.map(g => { const gi = items.filter(g[1]); return gi.length ? '<div class="group"><h3>' + g[0] + '<span>' + gi.length + '</span></h3><div class="list glass">' + gi.map(taskHtml).join('') + '</div></div>' : ''; }).join('')
    || '<div class="empty"><b>Niets te doen</b>Geen open deadlines in deze selectie.</div>';
}
function cardHtml(it) {
  return '<div class="tc' + (U.done[it.key] ? ' done' : '') + (it.own ? ' own' : '') + '" style="--c:' + esc(colorOf(it)) + '" data-jump="' + esc(it.key) + '" title="' + esc(it.courseName + ' · ' + it.title) + '">' +
    (it.time && it.time !== '00:00' ? '<b>' + esc(it.time) + '</b> ' : '') + esc(it.title) + (it.needsCheck ? '<span class="x">!</span>' : '') + '<small>' + esc(it.part || it.courseName) + '</small></div>';
}
function renderTimeline() {
  const items = allItems().filter(i => visible(i, true)), dated = items.filter(i => i.date), t = todayKey();
  const keys = dated.map(i => i.date).concat([t]).sort();
  const wkAgo = C.dayKey(new Date(Date.now() - 7 * 864e5).toISOString());
  const startK = optPast() ? keys[0] : (wkAgo < keys[0] ? keys[0] : wkAgo);
  const days = []; let d = new Date(startK + 'T12:00:00Z'); const end = new Date(new Date(keys[keys.length - 1] + 'T12:00:00Z').getTime() + 7 * 864e5);
  while (d <= end) { days.push(d.toISOString().slice(0, 10)); d = new Date(d.getTime() + 864e5); }
  const W = U.dayW || (innerWidth < 600 ? Math.max(96, Math.floor((innerWidth - 32) / 3)) : 132); document.documentElement.style.setProperty('--day', W + 'px');
  const byDay = {}; dated.forEach(i => { if (i.date >= startK && (optDone() || !U.done[i.key])) (byDay[i.date] = byDay[i.date] || []).push(i); });
  const months = []; let cur = null;
  days.forEach(k => { const m = k.slice(0, 7); if (!cur || cur.m !== m) { cur = { m, n: 0 }; months.push(cur); } cur.n++; });
  const mh = months.map(m => '<div class="month" style="width:' + (m.n * W) + 'px"><span>' + new Intl.DateTimeFormat('nl-BE', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(m.m + '-15T12:00:00Z')) + '</span></div>').join('');
  const dh = days.map(k => { const dt = new Date(k + 'T12:00:00Z'), wd = dt.getUTCDay();
    return '<div class="dc' + (wd === 0 || wd === 6 ? ' we' : '') + (k === t ? ' today' : '') + '" data-day="' + k + '"><div class="dh">' + new Intl.DateTimeFormat('nl-BE', { weekday: 'short', timeZone: 'UTC' }).format(dt) + '<b>' + dt.getUTCDate() + '</b></div>' + (byDay[k] || []).sort(sortItems).map(cardHtml).join('') + '</div>'; }).join('');
  $('tl').innerHTML = '<div class="months">' + mh + '</div><div class="days">' + dh + '</div><div id="now"></div>';
  $('tl').style.width = (days.length * W) + 'px';
  const ti = days.indexOf(t), hm = C.timeStr(new Date().toISOString());
  if (ti >= 0) $('now').style.left = ((ti + (+hm.slice(0, 2) * 60 + +hm.slice(3, 5)) / 1440) * W) + 'px'; else $('now').style.display = 'none';
  $('nodate').innerHTML = items.filter(i => !i.date && (optDone() || !U.done[i.key])).sort(sortItems).map(cardHtml).join('') || '<span class="meta">Niets zonder datum.</span>';
}
function renderSettings() {
  const m = T.meta || {};
  $('srcList').innerHTML = '<li><b>Laatste update:</b> ' + esc(fmtStamp(m.lastSuccess)) + '</li>' + (m.sources || []).map(s => '<li><span class="' + (s.ok ? 'ok' : 'bad') + '">' + (s.ok ? '✓' : '✗') + '</span> <b>' + esc(s.name) + '</b>: ' + esc(s.info) + (s.url ? ' · <a href="' + esc(safeUrl(s.url)) + '" target="_blank" rel="noopener">open</a>' : '') + '</li>').join('');
  const a = (T.announcements || []).filter(x => !x.handled && !U.seenAnn[x.id]);
  $('annHead').textContent = a.length ? 'Mededelingen om na te kijken (' + a.length + ')' : 'Mededelingen';
  $('annList').innerHTML = a.length ? a.map(x => '<li><a href="' + esc(safeUrl(x.url)) + '" target="_blank" rel="noopener">' + esc(x.courseName) + ': ' + esc(x.title) + '</a> <span class="meta">' + esc(C.fmt(x.created)) + '</span> · <a href="#" data-seen="' + esc(x.id) + '">bekeken</a></li>').join('') : '<li class="meta">Alles bekeken. Mededelingen die al in je deadlines verwerkt zijn, staan hier niet.</li>';
  const can = canNotify();
  $('notifRows').innerHTML = LEADS.map(l => '<label class="row"><span class="grow">' + l.label + '</span><input type="checkbox" class="sw" data-lead="' + l.id + '"' + (U.leads[l.id] ? ' checked' : '') + (can ? '' : ' disabled') + '></label>').join('') +
    (can && perm !== 'granted' ? '<div class="row"><span class="grow">Meldingen van deze app</span><button class="btn blue" id="setNotif">' + (perm === 'denied' ? 'Geweigerd' : 'Zet aan') + '</button></div>' : '');
  $('notifNote').textContent = !can ? 'Deze browser kan geen meldingen tonen. Zet Deadlines eerst als app (zie hieronder).' : perm === 'granted' ? 'Meldingen staan aan. Ze komen terwijl de app open is (ook op de achtergrond, in het Dock).' : perm === 'denied' ? 'Meldingen zijn geweigerd. Zet ze aan in de instellingen van je browser of Mac voor deze app.' : 'Geef de app toestemming om meldingen te sturen.';
  $('appRow').innerHTML = '<div class="sec">App</div><div class="rows"><div class="row"><span class="grow">' + (standalone() ? 'Deadlines draait als app.' : esc(installHint())) + '</span>' + (installEv ? '<button class="btn blue" id="setInstall">Installeer</button>' : '') + '</div><div class="row"><span class="grow">Sleutel van je gegevens</span><button class="btn" id="setKey">Opnieuw invoeren</button></div></div>';
  $('ownParent').innerHTML = '<option value="">Geen (los)</option>' + Object.values(T.items).filter(i => !i.date || i.date >= todayKey()).sort(sortItems).map(i => '<option value="' + esc(i.key) + '">' + esc(i.courseName + ': ' + i.title) + '</option>').join('');
}
function render() {
  if (!T) return;
  renderChips(); renderBanner(); renderHero(); renderList();
  if (U.view === 'tl') renderTimeline();
  renderSettings();
  $('tabList').classList.toggle('on', U.view !== 'tl'); $('tabTl').classList.toggle('on', U.view === 'tl');
  $('viewList').classList.toggle('hidden', U.view === 'tl'); $('viewTl').classList.toggle('hidden', U.view !== 'tl');
  $('hero').classList.toggle('hidden', U.view === 'tl');
  document.querySelectorAll('#tabbar [data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === (U.view === 'tl' ? 'tl' : 'list')));
  updateDesktop();
}
function goToday() {
  if (U.view === 'tl') { const col = document.querySelector('.dc.today'); if (col) $('tlwrap').scrollLeft = col.offsetLeft; window.scrollTo({ top: 0 }); }
  else { const first = [...document.querySelectorAll('.task')].find(x => { const it = allItems().find(i => i.key === x.dataset.key); return it && it.date && it.date >= todayKey(); }); if (first) first.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
}
function jump(key) {
  U.view = 'list'; render();
  let el = document.querySelector('.task[data-key="' + CSS.escape(key) + '"]');
  if (!el) { $('optPast').checked = true; $('optDone').checked = true; render(); el = document.querySelector('.task[data-key="' + CSS.escape(key) + '"]'); }
  if (el) { el.classList.add('open'); el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
}

// ---------- opslaan (privé in je Claude-account) ----------
function saveU() {
  try { localStorage.setItem('luca.user.cache', JSON.stringify(U)); } catch (e) {}
}

// ---------- meldingen, menubalk, Dock ----------
function checkNotify() {
  if (!canNotify() || perm !== 'granted' || !uReady || !T) return;
  const now = Date.now(); let changed = false;
  upcoming().forEach(it => {
    const left = new Date(it.due) - now;
    const passed = LEADS.filter(l => U.leads[l.id] && left <= l.ms);
    if (!passed.length) return;
    const tightest = passed[passed.length - 1];
    const id = it.key + '|' + it.due + '|' + tightest.id;
    if (U.sent[id]) return;
    passed.forEach(l => { U.sent[it.key + '|' + it.due + '|' + l.id] = new Date().toISOString(); });
    changed = true;
    const h = Math.round(left / 36e5), when = left < 864e5 ? (h <= 1 ? 'binnen het uur' : 'over ' + h + ' uur') : 'over ' + Math.round(left / 864e5) + ' dag' + (Math.round(left / 864e5) > 1 ? 'en' : '');
    notify((it.title + ' (' + it.courseName + ') ' + when + ': ' + whenText(it) + '.').slice(0, 300));
  });
  const m = T.meta || {}, recent = new Date(now - 14 * 864e5).toISOString(), extra = [];
  if (!U.since) { U.since = new Date().toISOString(); changed = true; }
  if (m.loginNeeded) extra.push(['login|' + m.loginNeeded, 'Toledo vraagt je opnieuw in te loggen. Open Claude en log zelf in bij Toledo in de ingebouwde browser; daarna werkt de dagelijkse update weer.']);
  Object.values(T.items).forEach(it => {
    const h = (it.history || [])[(it.history || []).length - 1];
    if (h && h.at > U.since && h.at > recent) extra.push(['mv|' + it.key + '|' + h.to, 'Deadline verschoven: ' + it.title + ' (' + it.courseName + ') is nu ' + C.fmt(h.to) + ', was ' + C.fmt(h.from) + '.']);
    else if (!it.missing && !isDone(it) && (!it.due || new Date(it.due) > now) && it.firstSeen > U.since && it.firstSeen > recent) extra.push(['new|' + it.key, 'Nieuw in Toledo: ' + it.title + ' (' + it.courseName + ')' + (it.due ? ', ' + C.fmt(it.due) : '') + '.']);
  });
  const fresh = extra.filter(x => !U.sent[x[0]]), news = fresh.filter(x => x[0].startsWith('new|'));
  const out = fresh.filter(x => !x[0].startsWith('new|')).concat(news.length > 3 ? [['', news.length + ' nieuwe items in Toledo. Open Deadlines om ze te bekijken.']] : news);
  fresh.forEach(x => { U.sent[x[0]] = new Date().toISOString(); changed = true; });
  out.slice(0, 5).forEach(x => notify(x[1].slice(0, 300)));
  if (changed) {
    const cutoff = new Date(now - 60 * 864e5).toISOString();
    Object.keys(U.sent).forEach(k => { if (U.sent[k] < cutoff) delete U.sent[k]; });
    saveU();
  }
}
function notify(body) {
  const o = { body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: body.slice(0, 60) };
  const sw = navigator.serviceWorker;
  if (sw && sw.controller) sw.ready.then(r => r.showNotification('Deadlines', o)).catch(() => { try { new Notification('Deadlines', o); } catch (e) {} });
  else { try { new Notification('Deadlines', o); } catch (e) { if (sw) sw.ready.then(r => r.showNotification('Deadlines', o)).catch(() => {}); } }
}
function updateDesktop() {
  const soon = upcoming().filter(i => new Date(i.due) - Date.now() < 3 * 864e5).length;
  try { if (navigator.setAppBadge) (soon ? navigator.setAppBadge(soon) : navigator.clearAppBadge()).catch(() => {}); } catch (e) {}
}
async function askPermissions() {
  if (!canNotify()) return;
  try { perm = await Notification.requestPermission(); } catch (e) { console.error('toestemming', e); }
  render(); checkNotify();
}
function installHint() {
  const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(ua));
  if (ios) return 'Tik op Deel en dan op Zet op beginscherm.';
  if (/Safari/.test(ua) && !/Chrome|Chromium|Edg/.test(ua)) return 'Kies in Safari Archief > Voeg toe aan Dock.';
  return 'Klik in Chrome of Edge op het installeer-icoon rechts in de adresbalk.';
}
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const normKey = k => String(k || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
async function decrypt(enc, pass) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(normKey(pass)), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64(enc.salt), iterations: enc.iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(enc.iv) }, key, b64(enc.ct));
  return JSON.parse(new TextDecoder().decode(pt));
}
function showKey(msg) {
  $('hero').innerHTML = ''; $('banner').innerHTML = '';
  $('viewList').classList.remove('hidden'); $('viewTl').classList.add('hidden');
  $('viewList').innerHTML = '<form class="glass keybox" id="keyForm"><h4>Ontgrendel je deadlines</h4><p class="meta">Je gegevens staan versleuteld online. Plak één keer de sleutel die je van Claude kreeg. Hij blijft alleen op dit toestel bewaard.</p>' +
    '<div class="rows"><div class="row"><input type="text" id="keyIn" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX" aria-label="Sleutel"></div></div>' +
    (msg ? '<p class="bad" style="margin:10px 6px 0">' + esc(msg) + '</p>' : '') + '<p style="margin:14px 0 0"><button class="btn blue" id="keyGo">Ontgrendel</button></p></form>';
  $('keyForm').onsubmit = e => { e.preventDefault(); const k = normKey($('keyIn').value); if (!k) return; localStorage.setItem('luca.key', k); loadData(true); };
}
async function loadData(fromKey) {
  const key = localStorage.getItem('luca.key');
  if (!key) { showKey(); return; }
  lastLoad = Date.now();
  let enc;
  try { const r = await fetch('data.enc.json?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); enc = await r.json(); }
  catch (e) { if (T) { render(); return; } $('viewList').innerHTML = '<div class="empty"><b>Geen verbinding</b>Je deadlines konden niet geladen worden. Probeer het straks opnieuw.</div>'; return; }
  try { T = await decrypt(enc, key); }
  catch (e) { localStorage.removeItem('luca.key'); T = null; localStorage.removeItem('luca.cache.v2'); showKey(fromKey ? 'Deze sleutel klopt niet. Kijk na of je hem volledig hebt geplakt.' : 'Je sleutel past niet meer. Plak de nieuwe sleutel.'); return; }
  try { localStorage.setItem('luca.cache.v2', JSON.stringify(T)); } catch (e) {}
  render(); checkNotify();
  if (fromKey) setTimeout(goToday, 300);
}

// ---------- interactie ----------
document.addEventListener('change', e => {
  if (e.target.classList.contains('ck')) { const k = e.target.closest('[data-key]').dataset.key; if (e.target.checked) U.done[k] = new Date().toISOString(); else delete U.done[k]; saveU(); render(); }
  else if (e.target.dataset.lead) { U.leads[e.target.dataset.lead] = e.target.checked; saveU(); }
  else if (e.target.id === 'optDone' || e.target.id === 'optPast') render();
});
document.addEventListener('click', e => {
  const t = e.target;
  const tab = t.closest('[data-tab]'); if (tab) { const v = tab.dataset.tab; if (v === 'list') $('tabList').click(); else if (v === 'tl') $('tabTl').click(); else if (v === 'today') goToday(); else $('btnAdd').click(); return; }
  const chip = t.closest('.chip'); if (chip) { const c = chip.dataset.c; if (U.off[c]) delete U.off[c]; else U.off[c] = 1; saveU(); render(); return; }
  const del = t.closest('.del'); if (del) { const k = del.closest('[data-key]').dataset.key.replace('own:', ''); U.own = U.own.filter(o => o.id !== k); saveU(); render(); return; }
  const seen = t.closest('[data-seen]'); if (seen) { e.preventDefault(); U.seenAnn[seen.dataset.seen] = new Date().toISOString(); saveU(); render(); return; }
  if (t.closest('#bnNotif') || t.closest('#setNotif')) { askPermissions(); return; }
  if (t.closest('#bnInstall') || t.closest('#setInstall')) { if (installEv) { installEv.prompt(); installEv.userChoice.finally(() => { installEv = null; render(); }); } return; }
  if (t.closest('#bnHide')) { U.hideInstall = 1; saveU(); render(); return; }
  if (t.closest('#setKey')) { $('dlgSet').close(); localStorage.removeItem('luca.key'); showKey(); return; }
  const jm = t.closest('[data-jump]'); if (jm) { jump(jm.dataset.jump); return; }
  const m = t.closest('.task .m'); if (m && !t.closest('.ck')) { m.parentNode.classList.toggle('open'); return; }
  const w = t.closest('[data-w]'); if (w) { U.dayW = +w.dataset.w; saveU(); renderTimeline(); goToday(); }
});
$('btnToday').onclick = goToday;
const onScroll = () => { const y = window.scrollY || 0; $('hdr').classList.toggle('scrolled', y > 8); $('nav').classList.toggle('show', y > $('hdr').offsetHeight - 24); };
addEventListener('scroll', onScroll, { passive: true }); addEventListener('resize', onScroll);
$('navSet').onclick = () => $('btnSet').click();
$('tabList').onclick = () => { U.view = 'list'; saveU(); render(); };
$('tabTl').onclick = () => { U.view = 'tl'; saveU(); render(); goToday(); };
$('btnSet').onclick = () => { if (!T) return; renderSettings(); $('dlgSet').showModal(); };
$('setClose').onclick = () => $('dlgSet').close();
$('btnAdd').onclick = () => { $('ownForm').reset(); $('dlgAdd').showModal(); $('ownTitle').focus(); };
$('addCancel').onclick = () => $('dlgAdd').close();
$('ownForm').onsubmit = e => {
  e.preventDefault(); const f = e.target;
  if (!f.title.value.trim() || !f.date.value) return;
  U.own = (U.own || []).concat([{ id: 'o' + Date.now().toString(36), title: f.title.value.trim(), date: f.date.value, time: f.time.value, parent: f.parent.value || null }]);
  saveU(); $('dlgAdd').close(); render();
};

// ---------- start ----------
try { const c = JSON.parse(localStorage.getItem('luca.user.cache')); if (c && c.done) U = Object.assign({}, DEF_U, c); } catch (e) {}
if (T) { render(); setTimeout(goToday, 300); }
if (!T && localStorage.getItem('luca.key')) $('viewList').innerHTML = '<div class="empty"><b>Je deadlines laden…</b>Even geduld.</div>';
loadData();
setInterval(() => { if (Date.now() - lastLoad > 25 * 60e3) loadData(); else { checkNotify(); render(); } }, 5 * 60e3);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { if (Date.now() - lastLoad > 10 * 60e3) loadData(); else render(); } });
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEv = e; if (T) render(); });
window.addEventListener('appinstalled', () => { installEv = null; if (T) render(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.error('sw', e));
}
