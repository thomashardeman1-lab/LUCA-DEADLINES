/* LUCA-planner kernlogica: Toledo-gegevens omzetten naar planneritems, samenvoegen zonder duplicaten.
   Geen netwerk, geen opslag: puur rekenen. Alles in Belgische tijd (Europe/Brussels). */
(function (root) {
  var TZ = 'Europe/Brussels';
  var BASE = 'https://ultra.edu.kuleuven.cloud';

  // ---------- tijd ----------
  function dayKey(iso) { // YYYY-MM-DD in Brussel
    if (!iso) return null;
    return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
  }
  function timeStr(iso) {
    if (!iso) return '';
    return new Intl.DateTimeFormat('nl-BE', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
  }
  function tzOffsetMin(date) { // offset van Brussel t.o.v. UTC in minuten op dat moment
    var p = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(date);
    var o = {}; p.forEach(function (x) { o[x.type] = x.value; });
    var asUTC = Date.UTC(+o.year, +o.month - 1, +o.day, +o.hour % 24, +o.minute, +o.second);
    return Math.round((asUTC - date.getTime()) / 60000);
  }
  function brussels(local) { // '2027-01-20T09:00' (Belgische tijd) -> ISO UTC
    var m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(local);
    var guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0));
    var off = tzOffsetMin(new Date(guess));
    var t = guess - off * 60000;
    var off2 = tzOffsetMin(new Date(t));
    if (off2 !== off) t = guess - off2 * 60000;
    return new Date(t).toISOString();
  }

  // ---------- ICS ----------
  function parseICS(text) {
    var lines = String(text || '').replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '').split(/\r?\n/);
    var out = [], cur = null;
    lines.forEach(function (l) {
      if (l === 'BEGIN:VEVENT') cur = {};
      else if (l === 'END:VEVENT') { if (cur) out.push(cur); cur = null; }
      else if (cur) {
        var i = l.indexOf(':'); if (i < 0) return;
        var left = l.slice(0, i), val = l.slice(i + 1);
        var name = left.split(';')[0], params = left.slice(name.length);
        val = val.replace(/\\n/gi, '\n').replace(/\\,/g, ',').replace(/\;/g, ';').replace(/\\\\/g, '\\');
        cur[name] = val; cur[name + '_params'] = params;
      }
    });
    return out.map(function (e) { return { uid: e.UID, summary: e.SUMMARY || '', location: e.LOCATION || '', description: e.DESCRIPTION || '', start: icsDate(e.DTSTART, e.DTSTART_params), end: icsDate(e.DTEND, e.DTEND_params) }; });
  }
  function icsDate(v, params) {
    if (!v) return null;
    var m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?/.exec(v);
    if (!m) return null;
    if (m[7]) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0))).toISOString();
    // TZID=Europe/Brussels of zwevende tijd: behandel als Belgische tijd
    return brussels(m[1] + '-' + m[2] + '-' + m[3] + 'T' + (m[4] || '00') + ':' + (m[5] || '00'));
  }

  // ---------- vakken en kleuren ----------
  var PALETTE = ['#2f6fdf', '#d9480f', '#2b8a3e', '#c2255c', '#0b7285', '#e67700', '#5c940d', '#8d5524', '#495057', '#c92a2a'];
  var DS_PARTS = { '3D ontwerp': '#5f3dc4', 'Web': '#845ef7', 'Bookmaking': '#b197fc' }; // tinten van Design Skills-paars
  function courseCode(s) { var m = /\b(K\d{5})\b/.exec(s || ''); return m ? m[1] : null; }
  function cleanName(n) { return String(n || '').replace(/\s*\[(K\d{5}|STAGE|\d{4})\]/g, '').replace(/^-\s*/, '').trim(); }
  function buildCourses(snap) {
    var list = (snap.courses || []).map(function (c) { return { id: c.id, code: courseCode(c.code) || courseCode(c.name), name: cleanName(c.name), url: c.url }; });
    list.sort(function (a, b) { return a.name.localeCompare(b.name); });
    list.forEach(function (c, i) { c.color = /design skills/i.test(c.name) ? '#7048e8' : PALETTE[i % PALETTE.length]; });
    // Design Skills krijgt paars; zorg dat niemand anders exact paars heeft
    list.forEach(function (c) { if (!/design skills/i.test(c.name) && c.color === '#7048e8') c.color = '#0b7285'; });
    return list;
  }
  function dsPart(text) {
    if (/3d/i.test(text)) return '3D ontwerp';
    if (/book/i.test(text)) return 'Bookmaking';
    if (/web/i.test(text)) return 'Web';
    return null;
  }

  // ---------- links ----------
  function contentLink(cid, contentId, parentId) {
    return BASE + '/ultra/redirect?redirectType=nautilus&courseId=' + cid + '&contentId=' + contentId + (parentId ? '&parentId=' + parentId : '');
  }
  function annLink(cid, id) { return BASE + '/ultra/courses/' + cid + '/announcements/announcement-detail?courseId=' + cid + '&announcementId=' + id; }
  function gradesLink(cid) { return BASE + '/ultra/courses/' + cid + '/grades'; }

  // ---------- normaliseren ----------
  var EXCLUDE_COL = /aanwezig|attendance|totaal|total/i;
  var CAL_KEEP = /deadline|jury|pitch|expo\b|indien|examen|toets|presentatie|toonmoment/i;

  function normalize(snap, timeedit, opts) {
    opts = opts || {};
    var courses = buildCourses(snap), byId = {}, byCode = {};
    courses.forEach(function (c) { byId[c.id] = c; if (c.code) byCode[c.code] = c; });
    var items = {}, notes = [];
    function put(it) {
      var c = byId[it.courseId] || byCode[it.courseCode] || {};
      it.courseId = c.id || it.courseId || null; it.courseCode = c.code || it.courseCode || null; it.courseName = c.name || it.courseName || 'Algemeen';
      it.sources = it.sources || []; it.checks = it.checks || []; it.links = it.links || [];
      if (items[it.key]) { // zelfde bron-ID uit tweede bron: samenvoegen, geen dubbele kaart
        var old = items[it.key];
        it.sources.forEach(function (s) { if (!old.sources.some(function (o) { return o.url === s.url && o.label === s.label; })) old.sources.push(s); });
        if (!old.due && it.due) old.due = it.due;
        else if (old.due && it.due && old.due !== it.due && !it.dateOnly) old.checks.push('Bronnen geven een ander tijdstip: ' + fmt(old.due) + ' vs ' + fmt(it.due) + ' (' + it.sources.map(function (s) { return s.label; }).join(', ') + ').');
        return old;
      }
      items[it.key] = it; return it;
    }
    var contentById = {};
    Object.keys(snap.contents || {}).forEach(function (cid) { (snap.contents[cid] || []).forEach(function (x) { contentById[x.id] = Object.assign({ courseId: cid }, x); }); });

    // 1. Cijferlijst-kolommen (opdrachten, toetsen, indienmappen)
    Object.keys(snap.columns || {}).forEach(function (cid) {
      var grades = {}; (snap.grades && snap.grades[cid] || []).forEach(function (g) { grades[g.columnId] = g; });
      (snap.columns[cid] || []).forEach(function (col) {
        if (EXCLUDE_COL.test(col.name) || col.type === 'Calculated') return;
        var content = col.contentId && contentById[col.contentId];
        var g = grades[col.id];
        var status = g && g.status === 'Graded' ? 'beoordeeld' : g && g.status === 'NeedsGrading' ? 'ingediend' : g && g.status ? g.status : null;
        var it = put({ key: 'gb:' + col.id, kind: /toets|quiz|test/i.test(col.name) ? 'toets' : 'opdracht', title: col.name, courseId: cid, due: col.due || null,
          what: content && content.text ? content.text.slice(0, 600) : '', toledoStatus: status,
          sources: [{ label: 'Cijferlijst', url: gradesLink(cid) }].concat(content ? [{ label: 'Indienmap/opdracht', url: contentLink(cid, content.id, content.parentId) }] : []),
          path: content ? (content.path || []).join(' / ') : '' });
        if (/design skills/i.test((byId[cid] || {}).name || '')) it.part = dsPart(col.name + ' ' + it.path);
      });
    });
    // 2. Toledo-agenda
    (snap.calendarItems || []).forEach(function (ci) {
      var cid = ci.calendarId;
      if (ci.sourceType === 'GradableItem') {
        put({ key: 'gb:' + ci.sourceId, kind: 'opdracht', title: ci.title, courseId: cid, due: ci.end || ci.start, sources: [{ label: 'Toledo-agenda', url: BASE + '/ultra/calendar' }] });
      } else if (ci.sourceType === 'CalendarEntry' && CAL_KEEP.test(ci.title + ' ' + (ci.description || ''))) {
        put({ key: 'cal:' + ci.sourceId, kind: /jury/i.test(ci.title) ? 'jury' : /examen/i.test(ci.title) ? 'examen' : 'moment', title: ci.title, courseId: cid,
          due: ci.start, end: ci.end, location: ci.location, what: ci.description || '', sources: [{ label: 'Toledo-agenda', url: BASE + '/ultra/calendar' }] });
      }
    });
    // 3. Officieel examenrooster (TimeEdit)
    var teOk = false;
    if (timeedit && timeedit.text) {
      teOk = true;
      parseICS(timeedit.text).forEach(function (e) {
        if (!/examen|jury|presentatie|toets/i.test(e.summary)) return;
        var codes = (e.summary.match(/K\d{5}/g) || []).filter(function (k) { return byCode[k]; });
        if (!codes.length) return;
        var parts = e.summary.split(',').map(function (s) { return s.trim(); });
        var label = parts.filter(function (p) { return /examen|jury|presentatie|toets/i.test(p); })[0] || 'Examen';
        var it = put({ key: 'te:' + e.uid, kind: /jury/i.test(label) ? 'jury' : 'examen', title: label + ' ' + cleanName(parts[0].replace(/K\d{5}\s*/, '')), courseCode: codes[0],
          due: e.start, end: e.end, location: e.location, what: '', sources: [{ label: 'Officieel examenrooster (TimeEdit)', url: timeedit.htmlUrl || timeedit.url }] });
        var hours = (new Date(e.end) - new Date(e.start)) / 3600000;
        if (hours >= 2.5) it.slot = 'onbevestigd';
        it.checks.push(it.slot === 'onbevestigd' ? 'Persoonlijk tijdslot onbevestigd: het rooster toont alleen het volledige blok ' + timeStr(e.start) + '–' + timeStr(e.end) + '.' : '');
      });
    }
    // 4. Vaste regels uit mededelingen/documenten (met bronlink)
    var rules = (opts.rules || []);
    rules.forEach(function (r) {
      if (r.forCourse) {
        if (!byCode[r.forCourse]) return;
        Object.keys(items).forEach(function (k) {
          var x = items[k];
          if (x.courseCode !== r.forCourse || k.indexOf('gb:') !== 0) return;
          if (!x.what && r.what) x.what = r.what;
          (r.links || []).forEach(function (l) { x.links.push(l); });
        });
        return;
      }
      if (r.requiresCourse && !byCode[r.requiresCourse]) return;
      var it = items[r.key];
      if (!it && r.create) it = put(Object.assign({ key: r.key, sources: [] }, JSON.parse(JSON.stringify(r.create))));
      if (!it && r.includeCalendar) { // agenda-item dat de filter niet haalde
        var ci = (snap.calendarItems || []).filter(function (x) { return 'cal:' + x.sourceId === r.key; })[0];
        if (ci) it = put({ key: r.key, kind: 'moment', title: ci.title, courseId: ci.calendarId, due: ci.start, end: ci.end, location: ci.location, what: ci.description || '', sources: [{ label: 'Toledo-agenda', url: BASE + '/ultra/calendar' }] });
      }
      if (!it) return;
      if (r.part) it.part = r.part;
      if (r.kind) it.kind = r.kind;
      if (r.due) {
        var rd = brussels(r.due);
        if (!it.due) { it.due = rd; it.dueFrom = 'mededeling'; }
        else if (it.due !== rd && r.dueWins) { it.checks.push('Toledo-indienmap zegt ' + fmt(it.due) + ', mededeling zegt ' + fmt(rd) + '.'); it.due = rd; it.dueFrom = 'mededeling'; }
        else if (it.due !== rd) it.checks.push('Mededeling noemt ' + fmt(rd) + ', Toledo zegt ' + fmt(it.due) + '.');
      }
      if (r.end) it.end = brussels(r.end);
      if (r.what) it.what = r.what + (it.what && it.what.indexOf(r.what) < 0 && r.appendWhat ? '\n' + it.what : '');
      if (r.check) it.checks.push(r.check);
      if (r.note) it.note = r.note;
      if (r.sources) r.sources.forEach(function (s) { it.sources.push({ label: s.label, url: s.url }); });
      if (r.links) r.links.forEach(function (s) { it.links.push(s); });
    });
    // 5. Algemene controles
    var yearStart = snap.year ? brussels('20' + snap.year.slice(0, 2) + '-09-01T00:00') : null;
    Object.keys(items).forEach(function (k) {
      var it = items[k];
      it.checks = it.checks.filter(Boolean);
      if (it.due && yearStart && it.due < yearStart) it.checks.push('Datum in Toledo (' + fmt(it.due) + ') ligt vóór dit academiejaar: waarschijnlijk niet bijgewerkt.');
      if (!it.due) it.checks.push('Geen datum gevonden in Toledo.');
      if (!it.what && it.kind !== 'moment') it.checks.push('Wat je precies moet indienen of tonen staat niet in Toledo.');
      if (it.courseName && /design skills/i.test(it.courseName) && !it.part) it.part = dsPart(it.title + ' ' + (it.path || ''));
      it.date = dayKey(it.due); it.time = it.due ? timeStr(it.due) : '';
      it.needsCheck = it.checks.length > 0;
    });
    // 6. Mededelingen met deadline-woorden om zelf na te kijken
    var annReview = [];
    var cutoff = new Date(Date.now() - 1000 * 3600 * 24 * (opts.annDays || 45)).toISOString();
    var ruled = {}; rules.forEach(function (r) { (r.announcements || []).forEach(function (a) { ruled[a] = 1; }); });
    Object.keys(snap.announcements || {}).forEach(function (cid) {
      (snap.announcements[cid] || []).forEach(function (a) {
        if ((a.created || '') < cutoff) return;
        if (!/deadline|indien|verleng|verplaats|examen|jury|uiterlijk|ten laatste|vervalt|geannuleerd|annulering/i.test(a.title + ' ' + a.text)) return;
        annReview.push({ id: a.id, courseId: cid, courseName: (byId[cid] || {}).name || cleanName(((snap.communities || []).filter(function (x) { return x.id === cid; })[0] || {}).name), title: a.title, created: a.created, url: annLink(cid, a.id), handled: !!ruled[a.id], excerpt: a.text.slice(0, 280) });
      });
    });
    annReview.sort(function (a, b) { return b.created.localeCompare(a.created); });
    return { courses: courses, items: items, announcements: annReview, timeeditOk: teOk };
  }
  function fmt(iso) {
    if (!iso) return '—';
    return new Intl.DateTimeFormat('nl-BE', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
  }

  // ---------- samenvoegen met vorige stand ----------
  // Toledo-items worden per bron-ID bijgewerkt: een nieuwe datum vervangt de oude (met historiek), nooit een tweede kaart.
  function merge(prev, fresh, sourcesChecked, nowIso) {
    prev = prev || {}; var out = {}, changes = { added: 0, updated: 0, moved: 0, missing: 0 };
    Object.keys(fresh).forEach(function (k) {
      var n = JSON.parse(JSON.stringify(fresh[k])), o = prev[k];
      n.firstSeen = o ? o.firstSeen : nowIso; n.lastSeen = nowIso; n.history = o && o.history ? o.history.slice() : [];
      if (o && o.due && n.due && o.due !== n.due) { n.history.push({ from: o.due, to: n.due, at: nowIso }); changes.moved++; }
      else if (o) changes.updated++; else changes.added++;
      out[k] = n;
    });
    Object.keys(prev).forEach(function (k) {
      if (out[k]) return;
      var o = JSON.parse(JSON.stringify(prev[k]));
      var src = k.split(':')[0];
      if (sourcesChecked[src]) { // bron gecontroleerd en item is weg: niet stil wissen
        o.missing = true; changes.missing++;
        if ((o.checks || []).indexOf('Niet meer gevonden in de bron bij de laatste update.') < 0) (o.checks = o.checks || []).push('Niet meer gevonden in de bron bij de laatste update.');
        o.needsCheck = true;
      }
      out[k] = o;
    });
    return { items: out, changes: changes };
  }

  var api = { TZ: TZ, dayKey: dayKey, timeStr: timeStr, brussels: brussels, parseICS: parseICS, normalize: normalize, merge: merge, fmt: fmt, cleanName: cleanName, DS_PARTS: DS_PARTS };
  if (typeof module !== 'undefined') module.exports = api; else root.LucaCore = api;
})(this);
