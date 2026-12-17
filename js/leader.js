// Ardents Fantazy: leader dashboard (phase 5).
// Pages: give points, attendance, equipiers (add/edit), rules.
// Security is enforced by the database: only the leaders login can write.
(function () {
  'use strict';

  var A = window.AF, sb = A.sb, esc = A.esc;
  var app = A.app;

  var L = fresh();
  var cur = { name: 'give', arg: null };

  function fresh() {
    return {
      rules: null, people: null,
      sel: {}, ruleId: null, giveDate: A.todayIso(), recent: [],
      att: null, attDate: A.todayIso(),
      q: '', grade: 'all', birthdays: [],
      addRule: false, ruleErr: '', delRule: null,
      edit: null, busy: false,
      chefs: null, home: null, homeDate: null
    };
  }

  // ---------- helpers ----------
  function fmt(n) { return n > 0 ? '+' + n : '−' + Math.abs(n); }
  function nval(v) { v = (v == null ? '' : String(v)).trim(); return v ? v : null; }
  function val(id) { var el = document.getElementById(id); return el ? el.value : ''; }
  function manualRules() { return L.rules.filter(function (r) { return r.active && !r.is_attendance; }); }
  function RO() { return !!(A.S && A.S.sub); }   // sub-leader: read-only, limited pages
  function activePeople() { return L.people.filter(function (p) { return p.active; }); }
  function personById(id) { return L.people.find(function (p) { return p.id === id; }); }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  function fail(e, msg) { console.error(e); A.toast(msg || 'Could not save. Check your connection and try again.', true); }

  function shell(active, title, inner) {
    function tab(href, key, label) {
      return '<a class="ltab" href="' + href + '"' + (active === key ? ' aria-current="page"' : '') + '>' + label + '</a>';
    }
    return '<div class="lshell"><aside class="lside">' +
      '<div class="lhead"><img class="logo" src="assets/ardents.jpg" alt="Ardents Toujours logo">' +
      '<div class="t"><b>Leader dashboard</b><span>' + (RO() ? 'Signed in as Sub-leader' : 'Signed in as Leaders') + '</span></div>' +
      A.outBtn().replace('class="out"', 'class="out onlym"') + '</div>' +
      (RO() ? '<nav class="ltabs">' + tab('#/leader', 'home', 'Home') + tab('#/leader/chefs', 'chefs', 'Chefs') + tab('#/leader/plan', 'plan', 'Year plan') + '</nav>' : '') +
      (RO() ? '' : '<nav class="ltabs">' + tab('#/leader', 'home', 'Home') + tab('#/leader/equipiers', 'equipiers', 'Equipiers') + tab('#/leader/attendance', 'attendance', 'Attendance') +
      tab('#/leader/give', 'give', 'Give points') + tab('#/leader/rules', 'rules', 'Rules') + tab('#/leader/rounds', 'rounds', 'Rounds') +
      '<a class="ltab lview" href="#/ranking">Ranking</a>' + tab('#/leader/chefs', 'chefs', 'Chefs') + tab('#/leader/plan', 'plan', 'Year plan') + tab('#/leader/hacker', 'hacker', 'The Hacker') + tab('#/leader/safety', 'safety', 'Data export') + '</nav>') +
      '<div class="lfoot"><img src="assets/hearts.svg" alt="À Coeurs Vaillants logo"><button class="signout" data-act="logout">Sign out</button></div>' +
      '</aside><main class="lmain"><h1 class="ltitle">' + esc(title) + '</h1><div class="lbody">' + inner + '</div></main></div>';
  }
  function put(html) {
    var y = window.scrollY;
    app.innerHTML = html;
    window.scrollTo(0, y);
  }
  function av(p, size, font) { return A.avatar(p, size, font); }

  // ---------- data ----------
  async function loadBase(force) {
    if (L.rules && L.people && !force) return;
    var r = await Promise.all([
      sb.from('rules').select('id,name,points,active,is_attendance').order('id'),
      sb.from('equipiers').select('id,name,grade,active,photo_path,birth_date,school,phone,bio').order('name')
    ]);
    L.rules = A.must(r[0]); L.people = A.must(r[1]);
    await A.signPhotos(L.people.map(function (p) { return p.photo_path; }));
  }

  // ---------- GIVE POINTS ----------
  async function loadGive() {
    try { var ps = await sb.from('app_settings').select('hide_podium').eq('id', 1); L.prize = !!(ps.data && ps.data[0] && ps.data[0].hide_podium); } catch (e) { L.prize = false; }
    var rows = A.must(await sb.from('awards')
      .select('id,points,attendance_id,created_at,equipiers(name),rules(name)')
      .eq('awarded_on', L.giveDate).order('created_at', { ascending: false }).limit(40));
    L.recent = rows;
    var m = manualRules();
    if (!m.some(function (r) { return r.id === L.ruleId; })) L.ruleId = m[0] ? m[0].id : null;
  }
  async function togglePrize(on) {
    try { A.must(await sb.from('app_settings').upsert({ id: 1, hide_podium: on, updated_at: new Date().toISOString() }, { onConflict: 'id' })); L.prize = on; A.toast(on ? 'Prize week ON: equipiers see no podium and no points' : 'Prize week OFF: everything is visible again'); }
    catch (e) { fail(e, 'Could not change it. Did you run script 24?'); }
    paintGive();
  }
  function normQ(t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim(); }
  function gMatch(p) { var q = normQ(L.gq); return !q || normQ(p.name).indexOf(q) >= 0 || normQ(p.grade).indexOf(q) >= 0; }
  function giveVisible() { return activePeople().filter(gMatch); }
  function selAllLabel() { var v = giveVisible(); return v.length && v.every(function (p) { return L.sel[p.id]; }) ? 'Clear' : (L.gq ? 'Select shown' : 'Select all'); }
  function giveRows() {
    var v = giveVisible();
    return v.map(function (p) {
      var on = !!L.sel[p.id];
      return '<button class="prow" data-l="tog" data-v="' + p.id + '" aria-pressed="' + on + '">' + av(p, 40, 16) +
        '<span class="nm"><b>' + esc(p.name) + '</b><span>' + esc(p.grade) + '</span></span><span class="cb">' + (on ? '✓' : '') + '</span></button>';
    }).join('') || '<p class="empty" style="padding:8px 0">No equipier matches "' + esc(L.gq) + '".</p>';
  }
  function giveFilterNow() {
    var g = document.getElementById('glist'); if (g) g.innerHTML = giveRows();
    var b = document.getElementById('selallbtn'); if (b) b.textContent = selAllLabel();
    var x = document.querySelector('.gsx'); if (x) x.hidden = !L.gq;
  }
  function paintGive() {
    var rules = manualRules(), rule = rules.find(function (r) { return r.id === L.ruleId; });
    var people = activePeople();
    var ids = Object.keys(L.sel).map(Number).filter(function (id) { var p = personById(id); return p && p.active; });
    var n = ids.length;
    var chips = rules.map(function (r) {
      return '<button class="rchip' + (r.points < 0 ? ' neg' : '') + '" data-l="rule" data-v="' + r.id + '" aria-pressed="' + (r.id === L.ruleId) + '"><span>' + esc(r.name) + '</span><i>' + fmt(r.points) + '</i></button>';
    }).join('') || '<p class="empty" style="padding:8px 0">No active rules. Add one in Rules.</p>';
    var rows = giveRows();
    var cta = !rule ? 'No rule selected' : !n ? 'Select at least one equipier' : 'Give ' + fmt(rule.points) + ' to ' + plural(n, 'equipier', 'equipiers');
    var names = ids.slice(0, 4).map(function (id) { return personById(id).name; }).join(', ') + (n > 4 ? ' and ' + (n - 4) + ' more' : '');
    var recent = L.recent.map(function (x) {
      var who = x.equipiers ? x.equipiers.name : '?', what = x.attendance_id ? 'Attendance' : (x.rules ? x.rules.name : 'Points');
      return '<div class="lrr"><span class="grow"><b>' + esc(who) + '</b> <span class="mut">' + esc(what) + '</span></span><span class="pts' + (x.points < 0 ? ' neg' : '') + '">' + fmt(x.points) + '</span>' +
        (x.attendance_id ? '' : '<button class="undo" data-l="undo" data-v="' + x.id + '" aria-label="Undo this award">Undo</button>') + '</div>';
    }).join('') || '<p class="empty" style="padding:8px 0">Nothing given on this date yet.</p>';
    var isToday = L.giveDate === A.todayIso();
    var inner = '<label class="prizecard"><input type="checkbox" data-l="prize"' + (L.prize ? ' checked' : '') + '><span class="psw"></span><span class="ptx"><b>Prize week mode: ' + (L.prize ? 'ON' : 'OFF') + '</b><small>' + (L.prize ? 'Equipiers cannot see the top 3 or any points.' : 'Turn on to hide the top 3 and the points from equipiers.') + '</small></span></label>' +
      '<div class="lgive"><div class="lleft">' +
      '<section class="lsec"><div class="lrow"><h2 class="lh2">1. Rule</h2>' +
      '<label class="datepill"><span class="sr">Round date</span><input type="date" data-l-input="givedate" value="' + L.giveDate + '"></label></div>' +
      '<div class="rchips">' + chips + '</div></section>' +
      '<section class="lsec"><div class="lrow"><h2 class="lh2">2. Equipiers</h2><span class="mut sm">' + n + ' selected</span>' +
      '<button class="linkbtn sm" data-l="selall" id="selallbtn" style="padding:0">' + selAllLabel() + '</button></div>' +
      '<div class="gsearch"><input type="search" id="gsearch" data-l-input="gsearch" value="' + esc(L.gq || '') + '" placeholder="Search equipiers by name" autocomplete="off" aria-label="Search equipiers"><button type="button" class="gsx" data-l="gsclear" aria-label="Clear search"' + (L.gq ? '' : ' hidden') + '>✕</button></div>' +
      '<div class="pgrid2" id="glist">' + rows + '</div></section></div>' +
      '<div class="lbar"><div class="sumhead"><span class="lh2">Ready to give</span>' +
      (rule ? '<div class="big"><span class="display">' + fmt(rule.points) + '</span><b>' + esc(rule.name) + '</b></div>' : '') +
      (n ? '<span class="mut sm">to ' + esc(names) + '</span>' : '') + '</div>' +
      '<button class="lcta" data-l="give"' + (!rule || !n || L.busy ? ' disabled' : '') + '>' + (L.busy ? 'Saving…' : esc(cta)) + '</button>' +
      '<span class="hint">Round of ' + esc(A.fmtShort(L.giveDate)) + (isToday ? ' (today)' : '') + '. Attendance points are added from the Attendance tab.</span></div>' +
      '<section class="lrecent lcard"><h2 class="lh2">Given on ' + esc(A.fmtShort(L.giveDate)) + '</h2>' + recent + '</section></div>';
    put(shell('give', 'Give points', inner));
  }
  async function doGive() {
    var rule = manualRules().find(function (r) { return r.id === L.ruleId; });
    var ids = Object.keys(L.sel).map(Number).filter(function (id) { var p = personById(id); return p && p.active; });
    if (!rule || !ids.length || L.busy) return;
    L.busy = true; paintGive();
    try {
      A.must(await sb.from('awards').insert(ids.map(function (id) {
        return { equipier_id: id, rule_id: rule.id, points: rule.points, awarded_on: L.giveDate };
      })));
      A.toast('Gave ' + fmt(rule.points) + ' to ' + plural(ids.length, 'equipier', 'equipiers'));
      L.sel = {}; A.resetData(); await loadGive();
    } catch (e) { fail(e); }
    L.busy = false; paintGive();
  }
  async function doUndo(id) {
    try {
      A.must(await sb.from('awards').delete().eq('id', id));
      A.toast('Award removed'); A.resetData(); await loadGive();
    } catch (e) { fail(e, 'Could not remove it. Try again.'); }
    paintGive();
  }

  // ---------- ATTENDANCE ----------
  async function loadAtt() {
    var d = L.attDate;
    var rows = A.must(await sb.from('attendance')
      .select('id,equipier_id,status,is_late,attendance_private(excuse_reason,late_minutes,late_reason)')
      .eq('meeting_date', d));
    var m = {};
    rows.forEach(function (x) {
      var p = Array.isArray(x.attendance_private) ? x.attendance_private[0] : x.attendance_private; p = p || {};
      m[x.equipier_id] = { attId: x.id, status: x.status, late: !!x.is_late, min: p.late_minutes == null ? '' : String(p.late_minutes), why: p.late_reason || '', ex: p.excuse_reason || '' };
    });
    L.att = { date: d, rows: m };
  }
  function arow(id) {
    return L.att.rows[id] || (L.att.rows[id] = { attId: null, status: null, late: false, min: '', why: '', ex: '' });
  }
  function attCounts() {
    var c = { present: 0, late: 0, ex: 0, ab: 0 };
    activePeople().forEach(function (p) {
      var r = L.att.rows[p.id]; if (!r || !r.status) return;
      if (r.status === 'present') { c.present++; if (r.late) c.late++; }
      else if (r.status === 'absent_excused') c.ex++; else c.ab++;
    });
    return c;
  }
  function paintAtt() {
    var people = activePeople(), c = attCounts();
    var rows = people.map(function (p) {
      var r = arow(p.id), id = p.id;
      function seg(v, cls, label) { return '<button class="sb ' + cls + '" data-l="status" data-id="' + id + '" data-v="' + v + '" aria-pressed="' + (r.status === v) + '">' + label + '</button>'; }
      var extra = '';
      if (r.status === 'present' && r.late) {
        extra = '<div class="two"><div class="f1"><label class="lbl" for="min' + id + '">Minutes late</label><input class="sm" id="min' + id + '" inputmode="numeric" data-l-input="min" data-id="' + id + '" value="' + esc(r.min) + '"></div>' +
          '<div class="f2"><label class="lbl" for="why' + id + '">Reason (leaders only)</label><input class="sm" id="why' + id + '" data-l-input="why" data-id="' + id + '" value="' + esc(r.why) + '"></div></div>';
      } else if (r.status === 'absent_excused') {
        extra = '<div><label class="lbl" for="ex' + id + '">Excuse reason (leaders only)</label><input class="sm" id="ex' + id + '" data-l-input="ex" data-id="' + id + '" value="' + esc(r.ex) + '"></div>';
      }
      return '<div class="arow"><div class="atop">' + av(p, 40, 16) + '<span class="grow"><b>' + esc(p.name) + '</b></span>' +
        (r.status === 'present' ? '<button class="latechip" data-l="late" data-id="' + id + '" aria-pressed="' + r.late + '">Late</button>' : '') + '</div>' +
        '<div class="seg3">' + seg('present', 'p', 'Present') + seg('absent_excused', 'e', 'Excused') + seg('absent_unexcused', 'a', 'Absent') + '</div>' + extra + '</div>';
    }).join('') || '<p class="empty">No active equipiers.</p>';
    var marked = c.present + c.ex + c.ab;
    var inner = '<div class="lrow pad"><label class="datepill"><span class="sr">Meeting date</span><input type="date" data-l-input="attdate" value="' + L.attDate + '"></label>' +
      '<span class="mut sm">' + c.present + ' present · ' + c.late + ' late · ' + c.ex + ' excused · ' + c.ab + ' absent</span></div>' +
      '<div class="alist">' + rows + '</div>' +
      '<div class="lbar"><button class="lcta" data-l="saveatt"' + (L.busy ? ' disabled' : '') + '>' + (L.busy ? 'Saving…' : 'Save attendance') + '</button>' +
      '<span class="hint">' + marked + ' of ' + people.length + ' marked. Present equipiers get the Attendance points automatically.</span></div>';
    put(shell('attendance', 'Attendance', inner));
  }
  async function saveAtt() {
    if (L.busy) return;
    var d = L.attDate, up = [], del = [];
    activePeople().forEach(function (p) {
      var r = L.att.rows[p.id]; if (!r) return;
      if (r.status) up.push({ id: p.id, r: r }); else if (r.attId) del.push(p.id);
    });
    for (var i = 0; i < up.length; i++) {
      var q = up[i].r;
      if (q.status === 'present' && q.late && q.min !== '') {
        var n = parseInt(q.min, 10);
        if (!(n >= 1 && n <= 240)) { A.toast('Minutes late must be between 1 and 240.', true); return; }
      }
    }
    L.busy = true; paintAtt();
    try {
      if (up.length) {
        var saved = A.must(await sb.from('attendance').upsert(up.map(function (x) {
          return { equipier_id: x.id, meeting_date: d, status: x.r.status, is_late: x.r.status === 'present' && x.r.late };
        }), { onConflict: 'equipier_id,meeting_date' }).select('id,equipier_id'));
        var idOf = {}; saved.forEach(function (s) { idOf[s.equipier_id] = s.id; });
        var priv = [], clear = [];
        up.forEach(function (x) {
          var r = x.r, late = r.status === 'present' && r.late, ex = r.status === 'absent_excused';
          var row = { attendance_id: idOf[x.id], excuse_reason: ex ? nval(r.ex) : null, late_minutes: late ? (parseInt(r.min, 10) || null) : null, late_reason: late ? nval(r.why) : null };
          if (row.excuse_reason || row.late_minutes || row.late_reason) priv.push(row); else clear.push(idOf[x.id]);
        });
        if (priv.length) A.must(await sb.from('attendance_private').upsert(priv, { onConflict: 'attendance_id' }));
        if (clear.length) A.must(await sb.from('attendance_private').delete().in('attendance_id', clear));
      }
      if (del.length) A.must(await sb.from('attendance').delete().eq('meeting_date', d).in('equipier_id', del));
      A.toast('Attendance saved');
      A.resetData(); await loadAtt();
    } catch (e) { fail(e); }
    L.busy = false; paintAtt();
  }

  // ---------- EQUIPIERS ----------
  async function loadEquipiers() {
    L.birthdays = A.must(await sb.from('upcoming_birthdays').select('id,name,next_birthday,days_left,turning').order('days_left').limit(4));
  }
  function filteredPeople() {
    var q = L.q.trim().toLowerCase();
    return L.people.filter(function (p) {
      return (L.grade === 'all' || p.grade === L.grade) && (!q || p.name.toLowerCase().indexOf(q) >= 0);
    }).sort(function (a, b) { return (b.active - a.active) || a.name.localeCompare(b.name); });
  }
  function ageOf(iso) {
    if (!iso) return null;
    var b = new Date(iso + 'T00:00:00'), t = new Date(), a = t.getFullYear() - b.getFullYear();
    if (t.getMonth() < b.getMonth() || (t.getMonth() === b.getMonth() && t.getDate() < b.getDate())) a--;
    return a;
  }
  function elistHtml() {
    var list = filteredPeople();
    return list.map(function (p) {
      var a = ageOf(p.birth_date);
      return '<a class="prow link' + (p.active ? '' : ' off') + '" href="#/leader/equipier/' + p.id + '">' + av(p, 40, 16) +
        '<span class="nm"><b>' + esc(p.name) + (p.active ? '' : ' (deactivated)') + '</b><span>' + esc(p.grade) + (a != null ? ' · ' + a + ' years' : '') + '</span></span><span class="editlink">Edit</span></a>';
    }).join('') || '<p class="empty">Nobody matches.</p>';
  }
  function paintEquipiers() {
    var act = activePeople();
    var tiles = A.GRADES.map(function (g) {
      var n = act.filter(function (p) { return p.grade === g; }).length;
      return '<button class="gtile" data-l="grade" data-v="' + esc(g) + '" aria-pressed="' + (L.grade === g) + '"><b class="display">' + n + '</b><span>' + esc(g) + '</span></button>';
    }).join('');
    var bd = L.birthdays.map(function (b) {
      var when = b.days_left === 0 ? '<b class="today">Today</b>' : '<span class="mut">' + esc(A.fmtShort(b.next_birthday)) + ' · in ' + plural(b.days_left, 'day', 'days') + '</span>';
      return '<div class="bdrow"><span><b>' + esc(b.name) + '</b> turns ' + b.turning + '</span>' + when + '</div>';
    }).join('') || '<p class="empty" style="padding:4px 0">No birthdays to show.</p>';
    var inner = '<div class="searchrow"><label class="search"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#6B5E55" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>' +
      '<input data-l-input="q" aria-label="Search equipiers" placeholder="Search by name" value="' + esc(L.q) + '"></label>' +
      '<a class="addbtn" href="#/leader/equipier/new"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#1A1411" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Add</a></div>' +
      (L.grade !== 'all' ? '<div class="filterbar"><span>Showing <b>' + esc(L.grade) + '</b></span><button class="linkbtn sm" data-l="grade" data-v="all" style="padding:0">Show everyone</button></div>' : '') +
      '<div class="elist" id="elist">' + elistHtml() + '</div>' +
      '<div class="lcard"><h2 class="lh2">Upcoming birthdays</h2>' + bd + '</div>' +
      '<div class="lcard flat"><h2 class="lh2">Equipiers by grade</h2><div class="gtiles">' + tiles + '</div><span class="mut sm">Tap a grade to list its equipiers.</span></div>';
    put(shell('equipiers', 'Equipiers', inner));
  }


  // ---------- PHOTOS ----------
  function photoRowHtml() {
    var E = L.edit, p = E.p, has = !!(E.preview || (p.photo_path && A.photoUrl(p)));
    var pic = E.preview
      ? '<div class="av" style="width:88px;height:88px;background:#1A1411"><img src="' + esc(E.preview) + '" alt=""></div>'
      : (E.id ? (E.kind === 'chef' ? cav(p, 88, 34) : av(p, 88, 34)) : '<div class="av" style="width:88px;height:88px;background:#F2C28C;color:#1A1411;font-size:34px">+</div>');
    var dis = E.photoBusy ? ' disabled' : '';
    return pic + '<div class="ph"><div class="two" style="gap:8px">' +
      '<button class="lbtn" data-l="photo-cam"' + dis + '>Take photo</button><button class="lbtn" data-l="photo-pick"' + dis + '>Choose photo</button></div>' +
      (has && E.id ? '<button class="linkbtn sm" style="padding:0;min-height:36px;text-align:left;color:#A63628" data-l="photo-del"' + dis + '>Remove photo</button>' : '') +
      '<span class="mut sm">' + (E.photoBusy ? 'Uploading…' : (E.kind === 'chef' ? 'Photos are shrunk to a small square. Only leaders can see chef photos.' : 'Photos are shrunk to a small square and visible to everyone in the app.')) + '</span>' +
      '<input type="file" id="ph-cam" accept="image/*" capture="user" hidden><input type="file" id="ph-pick" accept="image/*" hidden></div>';
  }
  function repaintPhoto() { var el = document.getElementById('photorow'); if (el) el.innerHTML = photoRowHtml(); }
  async function shrink(file) {
    var bmp;
    try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch (e) {
      bmp = await new Promise(function (ok, no) {
        var im = new Image(), u = URL.createObjectURL(file);
        im.onload = function () { ok(im); }; im.onerror = function () { no(new Error('unreadable image')); }; im.src = u;
      });
    }
    var w = bmp.width || bmp.naturalWidth, h = bmp.height || bmp.naturalHeight, side = Math.min(w, h), size = Math.min(480, side);
    var c = document.createElement('canvas'); c.width = c.height = size;
    c.getContext('2d').drawImage(bmp, (w - side) / 2, (h - side) / 2, side, side, 0, 0, size, size);
    return await new Promise(function (ok, no) { c.toBlob(function (b) { b ? ok(b) : no(new Error('encode failed')); }, 'image/jpeg', 0.85); });
  }
  async function storePhoto(id, blob, prefix) {
    var path = (prefix || '') + id + '-' + Date.now() + '.jpg';
    var up = await sb.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
    if (up.error) throw up.error;
    return path;
  }
  async function dropPhoto(path) { if (path) { try { await sb.storage.from('photos').remove([path]); } catch (e) { console.error(e); } } }
  async function onPhotoFile(file) {
    var E = L.edit; if (!file || !E || E.photoBusy) return;
    E.photoBusy = true; repaintPhoto();
    try {
      var blob = await shrink(file);
      if (!E.id) { // new equipier: keep it until the equipier is saved
        E.pending = blob; if (E.preview) URL.revokeObjectURL(E.preview); E.preview = URL.createObjectURL(blob);
      } else {
        var chef = E.kind === 'chef';
        var old = E.p.photo_path, path = await storePhoto(E.id, blob, chef ? 'chefs/' : '');
        A.must(await sb.from(chef ? 'chefs' : 'equipiers').update({ photo_path: path }).eq('id', E.id));
        E.p.photo_path = path; var mine = chef ? chefById(E.id) : personById(E.id); if (mine) mine.photo_path = path;
        await A.signPhotos([path]); await dropPhoto(old); A.resetData(); A.toast('Photo saved');
      }
    } catch (e) { fail(e, 'Could not upload the photo: ' + (e && e.message ? e.message : e)); }
    E.photoBusy = false; repaintPhoto();
  }

  // Webcam capture for computers (phones use the camera through the file input).
  var camStream = null;
  function closeCam() {
    if (camStream) { camStream.getTracks().forEach(function (t) { t.stop(); }); camStream = null; }
    var o = document.getElementById('camov'); if (o) o.remove();
  }
  async function openCam() {
    var coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    if (coarse || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { var c = document.getElementById('ph-cam'); if (c) c.click(); return; }
    try { camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false }); }
    catch (e) { A.toast('Could not open the camera. Allow camera access for this site, or use Choose photo.', true); return; }
    var o = document.createElement('div'); o.id = 'camov';
    o.innerHTML = '<div class="camcard"><video id="camv" autoplay playsinline muted></video><div class="two"><button class="lbtn" data-l="cam-cancel">Cancel</button><button class="lcta slim" data-l="cam-snap">Take photo</button></div></div>';
    o.addEventListener('click', function (ev) {
      var t = ev.target.closest('[data-l]'); if (!t) return;
      if (t.getAttribute('data-l') === 'cam-cancel') closeCam(); else if (t.getAttribute('data-l') === 'cam-snap') snapCam();
    });
    document.body.appendChild(o);
    document.getElementById('camv').srcObject = camStream;
  }
  async function snapCam() {
    var v = document.getElementById('camv'); if (!v || !v.videoWidth) return;
    var c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0);
    var blob = await new Promise(function (ok) { c.toBlob(ok, 'image/jpeg', 0.92); });
    closeCam(); if (blob) onPhotoFile(blob);
  }
  async function removePhoto() {
    var E = L.edit; if (!E || !E.id || E.photoBusy) return;
    E.photoBusy = true; repaintPhoto();
    try {
      var old = E.p.photo_path;
      var chef = E.kind === 'chef';
      A.must(await sb.from(chef ? 'chefs' : 'equipiers').update({ photo_path: null }).eq('id', E.id));
      E.p.photo_path = null; var mine = chef ? chefById(E.id) : personById(E.id); if (mine) mine.photo_path = null;
      await dropPhoto(old); A.resetData(); A.toast('Photo removed');
    } catch (e) { fail(e); }
    E.photoBusy = false; repaintPhoto();
  }

  // ---------- EDIT / ADD EQUIPIER ----------
  async function loadEdit(arg) {
    var id = arg === 'new' ? null : Number(arg);
    var p = id ? personById(id) : null;
    L.edit = { id: id, p: p || {}, priv: {}, confirm: false, missing: !!id && !p };
    if (id && p) {
      L.edit.priv = A.must(await sb.from('equipier_private').select('father_phone,mother_phone,food_allergies,medicine,notes').eq('equipier_id', id).maybeSingle()) || {};
    }
  }
  function fld(id, label, value, attrs, note) {
    return '<div class="field"><label for="' + id + '">' + label + '</label><input id="' + id + '" value="' + esc(value) + '" ' + (attrs || '') + '>' + (note || '') + '</div>';
  }
  function paintEdit() {
    var E = L.edit;
    if (E.missing) { put(shell('equipiers', 'Edit equipier', '<p class="empty">Equipier not found.</p><a class="back" href="#/leader/equipiers">Back to equipiers</a>')); return; }
    var p = E.p, pr = E.priv, isNew = !E.id;
    var gopts = A.GRADES.map(function (g) { return '<option' + (p.grade === g ? ' selected' : '') + '>' + esc(g) + '</option>'; }).join('');
    var inner = '<a class="back dark" href="#/leader/equipiers">← Equipiers</a><div class="lform">' +
      '<div class="photorow" id="photorow">' + photoRowHtml() + '</div>' +
      fld('f-name', 'Name', p.name || '', 'autocomplete="off"') +
      '<div class="two"><div class="f1">' + fld('f-bd', 'Birth date', p.birth_date || '', 'type="date"') + '</div>' +
      '<div class="f1"><div class="field"><label for="f-gr">Grade</label><select id="f-gr">' + (p.grade ? '' : '<option value="" selected>Choose…</option>') + gopts + '</select></div></div></div>' +
      fld('f-sc', 'School', p.school || '', '') +
      fld('f-ph', 'Equipier\'s own phone <span class="mut">(public)</span>', p.phone || '', 'inputmode="tel"') +
      '<div class="field"><label for="f-bio">Description <span class="mut">(public)</span></label><textarea id="f-bio" rows="2">' + esc(p.bio || '') + '</textarea></div>' +
      '<div class="privbox"><div class="privhead"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#A63628" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg><h2 class="lh2" style="color:#A63628">Leaders only</h2></div>' +
      fld('f-fa', 'Father\'s phone', pr.father_phone || '', 'inputmode="tel"') + fld('f-mo', 'Mother\'s phone', pr.mother_phone || '', 'inputmode="tel"') +
      fld('f-al', 'Food allergies', pr.food_allergies || '', '') + fld('f-me', 'Medicine', pr.medicine || '', 'placeholder="None"') +
      '<div class="field"><label for="f-no">Leader note</label><textarea id="f-no" rows="4" placeholder="Anything worth remembering about this equipier">' + esc(pr.notes || '') + '</textarea></div>' +
      '<span class="mut sm">Equipiers never see these fields.</span></div>' +
      '<div class="formbar"><button class="lcta" data-l="saveeq"' + (L.busy ? ' disabled' : '') + '>' + (L.busy ? 'Saving…' : (isNew ? 'Add equipier' : 'Save changes')) + '</button>' +
      (isNew ? '' : '<button class="dangerbtn" data-l="deact">' + (E.confirm ? 'Tap again to confirm' : (p.active ? 'Deactivate this equipier' : 'Reactivate this equipier')) + '</button>') +
      (isNew ? '' : (E.delAsk
        ? '<div class="delbox"><b>Delete ' + esc(p.name) + ' forever?</b><span>This also deletes all their points, attendance, notes and photo. It cannot be undone. To keep their history, use Deactivate instead.</span><div class="two"><button class="lbtn" data-l="delno">Cancel</button><button class="lcta slim dangerfill" data-l="delyes"' + (L.busy ? ' disabled' : '') + '>' + (L.busy ? 'Deleting…' : 'Yes, delete forever') + '</button></div></div>'
        : '<button class="dangerbtn" data-l="delask">Delete this equipier permanently</button>')) +
      '</div></div>';
    put(shell('equipiers', isNew ? 'Add equipier' : 'Edit equipier', inner));
  }
  async function saveEquipier() {
    var E = L.edit; if (L.busy) return;
    var name = val('f-name').trim(), grade = val('f-gr');
    if (!name) { A.toast('Please enter a name.', true); return; }
    if (!grade) { A.toast('Please choose a grade.', true); return; }
    var payload = { name: name, birth_date: nval(val('f-bd')), school: nval(val('f-sc')), grade: grade, phone: nval(val('f-ph')), bio: nval(val('f-bio')) };
    var priv = { father_phone: nval(val('f-fa')), mother_phone: nval(val('f-mo')), food_allergies: nval(val('f-al')), medicine: nval(val('f-me')), notes: nval(val('f-no')) };
    L.busy = true; paintEdit();
    try {
      var id = E.id;
      if (id) A.must(await sb.from('equipiers').update(payload).eq('id', id));
      else id = A.must(await sb.from('equipiers').insert(payload).select('id').single()).id;
      if (E.pending) {
        try {
          var np = await storePhoto(id, E.pending);
          A.must(await sb.from('equipiers').update({ photo_path: np }).eq('id', id));
        } catch (pe) { console.error(pe); A.toast('Equipier saved, but the photo failed. Open Edit to retry.', true); }
        E.pending = null;
      }
      priv.equipier_id = id;
      A.must(await sb.from('equipier_private').upsert(priv, { onConflict: 'equipier_id' }));
      await loadBase(true); A.resetData();
      A.toast(E.id ? 'Changes saved' : 'Equipier added');
      L.busy = false; location.hash = '#/leader/equipiers';
      return;
    } catch (e) { fail(e); }
    L.busy = false; paintEdit();
  }

  async function deleteEquipier() {
    var E = L.edit; if (!E || !E.id || L.busy) return;
    L.busy = true; paintEdit();
    try {
      var id = E.id, old = E.p.photo_path;
      var att = A.must(await sb.from('attendance').select('id').eq('equipier_id', id));
      var ids = att.map(function (x) { return x.id; });
      A.must(await sb.from('awards').delete().eq('equipier_id', id));
      if (ids.length) A.must(await sb.from('attendance_private').delete().in('attendance_id', ids));
      A.must(await sb.from('attendance').delete().eq('equipier_id', id));
      A.must(await sb.from('equipier_private').delete().eq('equipier_id', id));
      A.must(await sb.from('equipiers').delete().eq('id', id));
      await dropPhoto(old);
      L.sel = {}; await loadBase(true); A.resetData();
      A.toast('Equipier deleted');
      L.busy = false; location.hash = '#/leader/equipiers';
      return;
    } catch (e) { fail(e, 'Could not delete: ' + (e && e.message ? e.message : e)); }
    L.busy = false; paintEdit();
  }
  async function toggleActive() {
    var E = L.edit; if (!E.confirm) { E.confirm = true; paintEdit(); return; }
    try {
      A.must(await sb.from('equipiers').update({ active: !E.p.active }).eq('id', E.id));
      await loadBase(true); A.resetData();
      A.toast(E.p.active ? 'Equipier deactivated' : 'Equipier reactivated');
      location.hash = '#/leader/equipiers';
    } catch (e) { E.confirm = false; fail(e); paintEdit(); }
  }

  // ---------- RULES ----------
  function paintRules() {
    var rows = L.rules.slice().sort(function (a, b) { return (b.is_attendance - a.is_attendance) || (a.id - b.id); }).map(function (r) {
      return '<div class="rule' + (r.is_attendance ? ' auto' : '') + (r.active ? '' : ' off') + '">' +
        '<div class="rtop"><div class="rname"><b>' + esc(r.name) + '</b><span class="mut sm">' + (r.is_attendance ? 'Automatic: given to every present equipier' : (r.active ? 'Active' : 'Off')) + '</span></div>' +
        '<button class="sw" role="switch" aria-checked="' + r.active + '" aria-label="' + esc(r.name) + ' active" data-l="rsw" data-id="' + r.id + '"><span></span></button></div>' +
        '<div class="rctl"><button class="step" data-l="rpts" data-id="' + r.id + '" data-v="-1" aria-label="Decrease points">−</button>' +
        '<span class="val' + (r.points < 0 ? ' neg' : '') + '">' + fmt(r.points) + '</span>' +
        '<button class="step" data-l="rpts" data-id="' + r.id + '" data-v="1" aria-label="Increase points">+</button><span class="mut sm">points</span>' +
        (r.is_attendance ? '' : '<button class="rdel' + (L.delRule === r.id ? ' sure' : '') + '" data-l="rdel" data-id="' + r.id + '">' + (L.delRule === r.id ? 'Tap again to delete' : 'Delete') + '</button>') + '</div></div>';
    }).join('');
    var add = L.addRule
      ? '<div class="rule addbox"><div class="field"><label for="r-name">Rule name</label><input id="r-name" autocomplete="off"></div>' +
        '<div class="field"><label for="r-pts">Points (−50 to 50)</label><input id="r-pts" inputmode="numeric" value="1"></div>' +
        (L.ruleErr ? '<p class="err">' + esc(L.ruleErr) + '</p>' : '') +
        '<div class="two"><button class="lbtn" data-l="raddcancel">Cancel</button><button class="lcta slim" data-l="raddsave">Add rule</button></div></div>'
      : '';
    var inner = '<p class="rnote">These are the rules leaders can give. Changing a value only affects points given from now on. Points already given stay as they were.</p>' +
      '<div class="rules">' + rows + add + '</div>' +
      '<div class="lbar"><button class="lcta accent" data-l="raddopen"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1A1411" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Add a rule</button>' +
      '<span class="hint">Turn a rule off to hide it from Give points. Nothing is deleted.</span></div>';
    put(shell('rules', 'Rules', inner));
  }
  async function updRule(id, patch) {
    var r = L.rules.find(function (x) { return x.id === id; }); if (!r) return;
    var old = Object.assign({}, r); Object.assign(r, patch); paintRules();
    try { A.must(await sb.from('rules').update(patch).eq('id', id)); }
    catch (e) { Object.assign(r, old); fail(e); paintRules(); }
  }
  async function delRule(id) {
    if (L.delRule !== id) { L.delRule = id; paintRules(); return; }
    L.delRule = null;
    try {
      var res = await sb.from('rules').delete().eq('id', id);
      if (res.error) {
        if (res.error.code === '23503') { A.toast('Points were already given with this rule, so it can\'t be deleted. Turn it off instead.', true); paintRules(); return; }
        throw res.error;
      }
      await loadBase(true); A.toast('Rule deleted'); paintRules();
    } catch (e) { fail(e); paintRules(); }
  }
  async function addRule() {
    var name = val('r-name').trim(), pts = parseInt(val('r-pts'), 10);
    if (!name) { L.ruleErr = 'Please enter a name.'; paintRules(); return; }
    if (!(pts >= -50 && pts <= 50)) { L.ruleErr = 'Points must be between −50 and 50.'; paintRules(); return; }
    try {
      A.must(await sb.from('rules').insert({ name: name, points: pts }));
      L.addRule = false; L.ruleErr = ''; await loadBase(true); A.toast('Rule added'); paintRules();
    } catch (e) { fail(e); }
  }


  // ---------- DATA EXPORT: CSV + printable data sheet ----------
  async function loadPrivate() {
    var rows = A.must(await sb.from('equipier_private').select('equipier_id,father_phone,mother_phone,food_allergies,medicine,notes'));
    var m = {}; rows.forEach(function (r) { m[r.equipier_id] = r; });
    L.priv = m;
  }
  function gradeRank(g) { var i = A.GRADES.indexOf(g); return i < 0 ? 99 : i; }
  function safetyRows(onlyActive) {
    return L.people.filter(function (p) { return !onlyActive || p.active; }).sort(function (a, b) {
      return (gradeRank(a.grade) - gradeRank(b.grade)) || a.name.localeCompare(b.name);
    });
  }
  function csvCell(v) {
    v = v == null ? '' : String(v);
    if (/^[=@\t\r]/.test(v) || (/^[+\-]/.test(v) && !/^[+\-]?[\d\s()\-]+$/.test(v))) v = "'" + v;
    return '"' + v.replace(/"/g, '""') + '"';
  }
  // Phone numbers: Excel drops a leading 0 from number-like cells, so write them as text formulas.
  function csvPhone(v) {
    v = v == null ? '' : String(v).trim();
    if (!v) return '""';
    if (/^[+\d][\d\s()\-]*$/.test(v)) return '"=""' + v + '"""';
    return csvCell(v);
  }
  function downloadCsv() {
    var head = ['Name', 'Grade', 'Birth date', 'Age', 'School', 'Own phone', 'Father phone', 'Mother phone', 'Food allergies', 'Medicine', 'Leader note', 'Active'];
    var lines = [head.map(csvCell).join(',')];
    safetyRows(false).forEach(function (p) {
      var q = L.priv[p.id] || {};
      lines.push([p.name, p.grade, p.birth_date, ageOf(p.birth_date), p.school, p.phone, q.father_phone, q.mother_phone, q.food_allergies, q.medicine, q.notes, p.active ? 'yes' : 'no'].map(function (v, i) { return (i === 5 || i === 6 || i === 7) ? csvPhone(v) : csvCell(v); }).join(','));
    });
    var blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'ardents-equipiers-' + A.todayIso() + '.csv';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    A.toast('CSV downloaded');
  }
  function paintSafety() {
    var n = L.people.filter(function (p) { return p.active; }).length;
    var inner = '<div class="lcard"><h2 class="lh2">Data sheet</h2>' +
      '<p class="rnote">A printable page for camps and trips: every active equipier with age, own phone, parent phones, food allergies and medicine. Allergies and medicine are highlighted.</p>' +
      '<a class="lcta accent" href="#/leader/emergency" style="text-decoration:none">Open the data sheet</a></div>' +
      '<div class="lcard"><h2 class="lh2">Download as spreadsheet</h2>' +
      '<p class="rnote">A CSV file with all ' + L.people.length + ' equipiers (' + n + ' active), including the leaders-only fields. It opens in Excel or Google Sheets.</p>' +
      '<button class="lcta" data-l="csv">Download CSV</button></div>' +
      '<p class="rnote" style="padding-bottom:20px">These contain private information. Keep printed sheets with a leader and delete downloaded files when you no longer need them.</p>';
    put(shell('safety', 'Data export', inner));
  }
  function paintEmergency() {
    var rows = safetyRows(true).map(function (p) {
      var q = L.priv[p.id] || {}, a = ageOf(p.birth_date);
      return '<tr><td><b>' + esc(p.name) + '</b></td><td>' + esc(p.grade) + '</td><td>' + (a == null ? '' : a) + '</td><td>' + esc(p.phone || '') + '</td>' +
        '<td>' + esc(q.father_phone || '') + '</td><td>' + esc(q.mother_phone || '') + '</td>' +
        '<td class="' + (q.food_allergies ? 'warn' : '') + '">' + esc(q.food_allergies || '') + '</td>' +
        '<td class="' + (q.medicine ? 'warn' : '') + '">' + esc(q.medicine || '') + '</td></tr>';
    }).join('');
    var inner = '<div class="noprint lrow"><a class="back dark" href="#/leader/safety">← Data export</a><button class="lcta slim" data-l="print" style="padding:0 24px">Print</button></div>' +
      '<div class="esheet"><div class="eh"><img src="assets/ardents.jpg" alt=""><div><h2>Data sheet</h2><span>Ardents Toujours · printed ' + esc(A.fmtLong(A.todayIso())) + '</span></div></div>' +
      '<div class="tscroll"><table class="etable"><thead><tr><th>Name</th><th>Grade</th><th>Age</th><th>Phone</th><th>Father</th><th>Mother</th><th>Food allergies</th><th>Medicine</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="efoot">Confidential: for leaders only. Do not leave this sheet unattended.</p></div>';
    put(shell('safety', 'Data sheet', inner));
  }


  // ---------- CHEFS (leaders only) ----------
  var LOCK = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#A63628" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
  function chefById(id) { return (L.chefs || []).find(function (c) { return c.id === id; }); }
  function cav(c, size, font) {
    var i = (L.chefs || []).findIndex(function (x) { return x.id === c.id; });
    return A.avatar({ id: i < 0 ? 0 : i + 1, name: c.name || '+', photo_path: c.photo_path }, size, font);
  }
  async function loadChefs(force) {
    if (L.chefs && !force) return;
    L.chefs = RO()
      ? A.must(await sb.from('chef_sub_directory').select('id,name,role,phone,photo_path,is_legion,sort_order').order('name'))
      : A.must(await sb.from('chefs').select('id,name,role,phone,note,photo_path,active,is_legion,description,sort_order').order('name'));
    L.chefs.sort(function (a, b) { return (b.is_legion - a.is_legion) || (a.sort_order - b.sort_order) || a.name.localeCompare(b.name); });
    await A.signPhotos(L.chefs.map(function (c) { return c.photo_path; }));
  }
  function paintChefs() {
    if (RO()) {
      var rl = L.chefs.map(function (c) {
        return '<div class="chrow"><a class="chcard' + (c.is_legion ? ' legion' : '') + '" href="#/leader/chef/' + c.id + '">' + cav(c, 56, 22) +
          '<span class="chtxt">' + (c.is_legion ? '<span class="legbadge">Chef du Légion</span>' : '') + '<b>' + esc(c.name) + '</b>' + (c.role ? '<span class="chrole">' + esc(c.role) + '</span>' : '') +
          (c.phone ? '<span class="mut sm">' + esc(c.phone) + '</span>' : '') + '</span></a></div>';
      }).join('') || '<p class="empty">No chefs yet.</p>';
      put(shell('chefs', 'Chefs', '<div class="lrow chtop"><span class="lockchip">' + LOCK + 'View only</span></div><div class="chlist">' + rl + '</div>'));
      return;
    }
    var list = L.chefs.map(function (c) {
      var txt = c.is_legion ? c.description : c.note;
      var rest = L.chefs.filter(function (x) { return !x.is_legion; }), k = rest.indexOf(c);
      var mv = c.is_legion ? '' : '<div class="chmove"><button data-l="chmv" data-id="' + c.id + '" data-v="-1" aria-label="Move ' + esc(c.name) + ' up"' + (k === 0 ? ' disabled' : '') + '>▲</button>' +
        '<button data-l="chmv" data-id="' + c.id + '" data-v="1" aria-label="Move ' + esc(c.name) + ' down"' + (k === rest.length - 1 ? ' disabled' : '') + '>▼</button></div>';
      return '<div class="chrow"><a class="chcard' + (c.is_legion ? ' legion' : '') + '" href="#/leader/chef/' + c.id + '">' + cav(c, 56, 22) +
        '<span class="chtxt">' + (c.is_legion ? '<span class="legbadge">Chef du Légion</span>' : '') + '<b>' + esc(c.name) + '</b>' + (c.role ? '<span class="chrole">' + esc(c.role) + '</span>' : '') +
        (c.phone ? '<span class="mut sm">' + esc(c.phone) + '</span>' : '') +
        (txt ? '<span class="chnote">' + esc(txt) + '</span>' : '') + '</span></a>' + mv + '</div>';
    }).join('') || '<p class="empty">No chefs yet. Tap Add a chef.</p>';
    var inner = '<div class="lrow chtop"><span class="lockchip">' + LOCK + 'Leaders only</span>' +
      '<a class="addbtn" href="#/leader/chef/new"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#1A1411" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Add a chef</a></div>' +
      '<span class="mut sm">Use the arrows to arrange the chefs. Equipiers see only the photo, role and phone, in this order, with the Chef du Légion always first. Notes and attendance stay private.</span>' +
      '<div class="chlist">' + list + '</div>';
    put(shell('chefs', 'Chefs', inner));
  }
  async function moveChef(id, dir) {
    var rest = L.chefs.filter(function (x) { return !x.is_legion; }), k = rest.findIndex(function (c) { return c.id === id; }), j = k + dir;
    if (k < 0 || j < 0 || j >= rest.length || L.busy) return;
    L.busy = true;
    var t = rest[k]; rest[k] = rest[j]; rest[j] = t;
    try {
      await Promise.all(rest.map(function (c, i) {
        if (c.sort_order === i + 1) return null;
        return sb.from('chefs').update({ sort_order: i + 1 }).eq('id', c.id).then(function (r) { A.must(r); c.sort_order = i + 1; });
      }));
    } catch (e) { fail(e); }
    L.chefs.sort(function (a, b) { return (b.is_legion - a.is_legion) || (a.sort_order - b.sort_order) || a.name.localeCompare(b.name); });
    L.busy = false; paintChefs();
  }
  async function loadChef(arg) {
    var id = arg === 'new' ? null : arg;
    if (RO() && !id) { id = '__none__'; }
    var c = id ? chefById(id) : null;
    L.edit = { kind: 'chef', id: id, p: c ? Object.assign({}, c) : {}, tab: 'd', confirm: false, missing: !!id && !c, stats: {} };
    if (id && c) {
      var rows = A.must(await sb.from(RO() ? 'chef_sub_attendance' : 'chef_attendance_summary').select('kind,attended,late,excused,absent').eq('chef_id', id));
      rows.forEach(function (r) { if (r.kind) L.edit.stats[r.kind] = r; });
    }
  }
  function otherLegion() { var E = L.edit; return (L.chefs || []).find(function (c) { return c.is_legion && c.id !== E.id; }) || null; }
  function keepChefFields() {
    var E = L.edit; if (!E || E.kind !== 'chef' || !document.getElementById('c-name')) return;
    E.p.name = val('c-name'); E.p.role = val('c-role'); E.p.phone = val('c-phone');
    if (E.p.is_legion) E.p.description = val('c-desc'); else E.p.note = val('c-note');
  }
  function statBlock(title, r) {
    r = r || { attended: 0, late: 0, excused: 0, absent: 0 };
    var total = r.attended + r.excused + r.absent;
    function tile(n, label, cls) { return '<div class="atile ' + cls + '"><b class="display">' + n + '</b><span>' + label + '</span></div>'; }
    return '<div class="lcard"><h2 class="lh2">' + title + '</h2><b>' + (total ? 'Attended ' + r.attended + ' of ' + total + ' (' + Math.round(r.attended * 100 / total) + '%)' : 'No attendance recorded yet') + '</b>' +
      '<div class="atiles">' + tile(r.attended, 'Attended', 'o') + tile(r.late, 'Late', 't') + tile(r.excused, 'Excused', 'x') + tile(r.absent, 'Absent', 'r') + '</div></div>';
  }
  function paintChef() {
    var E = L.edit;
    if (E.missing) { put(shell('chefs', 'Edit chef', '<p class="empty">Chef not found.</p><a class="back dark" href="#/leader/chefs">Back to chefs</a>')); return; }
    var p = E.p, isNew = !E.id;
    var leg = !!p.is_legion;
    if (RO()) {
      var rh = '<div class="chhead">' + cav(p, 72, 28) + '<div class="chtxt"><b class="display chname">' + esc(p.name || '') + '</b><span class="chrole">' + esc(p.role || '') + '</span></div></div>' +
        (leg ? '' : '<div class="two chtabs"><button class="sb" data-l="chtab" data-v="d" aria-pressed="' + (E.tab === 'd') + '">Details</button><button class="sb" data-l="chtab" data-v="a" aria-pressed="' + (E.tab === 'a') + '">Attendance</button></div>');
      var rb = (!leg && E.tab === 'a')
        ? statBlock('Preparation day', E.stats.preparation) + statBlock('Reunion', E.stats.reunion) + '<span class="mut sm">Late chefs are counted inside Attended.</span>'
        : '<div class="lcard flat"><h2 class="lh2">Phone number</h2>' + (p.phone ? '<a href="tel:' + esc(p.phone) + '" class="chrole" dir="ltr">' + esc(p.phone) + '</a>' : '<span class="mut">No phone number</span>') + '</div>';
      put(shell('chefs', 'Chef', '<a class="back dark" href="#/leader/chefs">← Chefs</a><div class="lform">' + rh + rb + '</div>'));
      return;
    }
    var head = isNew ? '' : '<div class="chhead">' + (E.preview ? '<div class="av" style="width:72px;height:72px;background:#1A1411"><img src="' + esc(E.preview) + '" alt=""></div>' : cav(p, 72, 28)) +
      '<div class="chtxt"><b class="display chname">' + esc(p.name || '') + '</b><span class="chrole">' + esc(p.role || 'No role yet') + '</span></div></div>' +
      (leg ? '' : '<div class="two chtabs"><button class="sb" data-l="chtab" data-v="d" aria-pressed="' + (E.tab === 'd') + '">Details</button><button class="sb" data-l="chtab" data-v="a" aria-pressed="' + (E.tab === 'a') + '">Attendance</button></div>');
    var body;
    if (!isNew && !leg && E.tab === 'a') {
      body = statBlock('Preparation day', E.stats.preparation) + statBlock('Reunion', E.stats.reunion) +
        '<span class="mut sm">Counted from the Chefs attendance on Home. Late chefs are counted inside Attended.</span>';
    } else {
      body = '<div class="photorow" id="photorow">' + photoRowHtml() + '</div>' +
        fld('c-name', 'Name', p.name || '', 'autocomplete="off"') + fld('c-role', 'Role', p.role || '', 'placeholder="For example: Group leader"') +
        fld('c-phone', 'Phone number', p.phone || '', 'inputmode="tel"') +
        (leg
          ? '<div class="field"><label for="c-desc">Description</label><textarea id="c-desc" rows="5" placeholder="Who he is and what he does for the legion">' + esc(p.description || '') + '</textarea></div>'
          : '<div class="field"><label for="c-note">Note <span class="mut">(leaders only)</span></label><textarea id="c-note" rows="4">' + esc(p.note || '') + '</textarea></div>') +
        '<div class="legrow"><span><b>Chef du Légion</b><span class="mut sm">Pinned first. Not part of the chefs attendance, so his absences are never counted.' +
        (otherLegion() ? ' ' + esc(otherLegion().name) + ' is the Chef du Légion now; saving this will replace him.' : '') + '</span></span>' +
        '<button class="sw" role="switch" aria-checked="' + leg + '" aria-label="Chef du Légion" data-l="chleg"><span></span></button></div>';
    }
    var bar = (E.tab === 'a' && !isNew && !leg) ? '' : '<div class="formbar"><button class="lcta" data-l="savechef"' + (L.busy ? ' disabled' : '') + '>' + (L.busy ? 'Saving…' : (isNew ? 'Add chef' : 'Save changes')) + '</button>' +
      (isNew ? '' : (E.delAsk
        ? '<div class="delbox"><b>Delete ' + esc(p.name) + ' forever?</b><span>This also deletes all their attendance records and photo. It cannot be undone.</span><div class="two"><button class="lbtn" data-l="chdelno">Cancel</button><button class="lcta slim dangerfill" data-l="chdelyes"' + (L.busy ? ' disabled' : '') + '>' + (L.busy ? 'Deleting…' : 'Yes, delete forever') + '</button></div></div>'
        : '<button class="dangerbtn" data-l="chdelask">Delete this chef</button>')) + '</div>';
    put(shell('chefs', isNew ? 'Add chef' : 'Edit chef', '<a class="back dark" href="#/leader/chefs">← Chefs</a><div class="lform">' + head + body + bar + '</div>'));
  }
  async function saveChef() {
    var E = L.edit; if (L.busy) return;
    keepChefFields();
    var name = (E.p.name || '').trim();
    if (!name) { A.toast('Please enter a name.', true); return; }
    var leg = !!E.p.is_legion;
    var payload = { name: name, role: nval(E.p.role), phone: nval(E.p.phone), is_legion: leg, note: leg ? null : nval(E.p.note), description: leg ? nval(E.p.description) : null };
    L.busy = true; paintChef();
    try {
      var id = E.id;
      if (leg) { var o = otherLegion(); if (o) A.must(await sb.from('chefs').update({ is_legion: false }).eq('id', o.id)); }
      if (id) A.must(await sb.from('chefs').update(payload).eq('id', id));
      else {
        payload.sort_order = L.chefs.reduce(function (m, c) { return Math.max(m, c.sort_order || 0); }, 0) + 1;
        id = A.must(await sb.from('chefs').insert(payload).select('id').single()).id;
      }
      if (E.pending) {
        try {
          var np = await storePhoto(id, E.pending, 'chefs/');
          A.must(await sb.from('chefs').update({ photo_path: np }).eq('id', id));
        } catch (pe) { console.error(pe); A.toast('Chef saved, but the photo failed. Open Edit to retry.', true); }
        E.pending = null;
      }
      await loadChefs(true);
      A.toast(E.id ? 'Changes saved' : 'Chef added');
      L.busy = false; location.hash = '#/leader/chefs';
      return;
    } catch (e) { fail(e); }
    L.busy = false; paintChef();
  }
  async function deleteChef() {
    var E = L.edit; if (L.busy || !E.id) return;
    L.busy = true; paintChef();
    try {
      A.must(await sb.from('chefs').delete().eq('id', E.id));
      await dropPhoto(E.p.photo_path);
      await loadChefs(true);
      A.toast('Chef deleted');
      L.busy = false; location.hash = '#/leader/chefs';
      return;
    } catch (e) { fail(e); }
    L.busy = false; paintChef();
  }


  // ---------- HOME (leaders only) ----------
  function dayDiff(iso) {
    var a = new Date(iso + 'T00:00:00'), b = new Date(A.todayIso() + 'T00:00:00');
    return Math.round((a - b) / 86400000);
  }
  function countdown(iso) {
    var d = dayDiff(iso);
    if (d === 0) return 'Today';
    if (d === 1) return 'Tomorrow';
    if (d > 1) return 'In ' + d + ' days';
    if (d === -1) return 'Yesterday';
    return Math.abs(d) + ' days ago';
  }
  async function loadHome(date) {
    var all = A.must(await sb.from('reunions').select('meeting_date,prep_date,note,theme,description,chef_id').order('meeting_date'));
    var today = A.todayIso();
    if (!date) {
      var next = all.find(function (r) { return r.meeting_date >= today; });
      date = next ? next.meeting_date : (all.length ? all[all.length - 1].meeting_date : today);
    }
    var row = all.find(function (r) { return r.meeting_date === date; }) || null;
    var prev = null; all.forEach(function (r) { if (r.meeting_date < date) prev = r.meeting_date; });
    await loadChefs();
    var H = { date: date, exists: !!row, prep: row ? row.prep_date : null, note: row ? (row.note || '') : '', theme: row ? (row.theme || '') : '', desc: row ? (row.description || '') : '', chefId: row ? (row.chef_id || '') : '', tab: (L.home && L.home.date === date) ? L.home.tab : 'reunion', prevDate: prev, rows: [], chefAtt: {}, eq: null, saving: '' };
    H.parts = []; if (row) H.parts = A.must(await sb.from('reunion_parts').select('id,position,title,material,explication').eq('meeting_date', date).order('position'));
    if (row) H.rows = A.must(await sb.from('timetable_rows').select('id,position,time_from,time_to,charge,chef_name').eq('meeting_date', date).order('position'));
    var eq = RO() ? [] : A.must(await sb.from('attendance').select('status,is_late').eq('meeting_date', date));
    H.eq = eq.length ? { present: 0, late: 0, excused: 0, absent: 0, total: eq.length } : null;
    eq.forEach(function (r) {
      if (r.status === 'present') { H.eq.present++; if (r.is_late) H.eq.late++; }
      else if (r.status === 'absent_excused') H.eq.excused++; else H.eq.absent++;
    });
    L.home = H; L.homeDate = date;
    if (!RO()) await loadChefAtt();
  }
  function evDate() { var H = L.home; return H.tab === 'reunion' ? H.date : H.prep; }
  async function loadChefAtt() {
    var H = L.home, d = evDate(); H.chefAtt = {};
    if (!d) return;
    var rows = A.must(await sb.from('chef_attendance').select('chef_id,status').eq('kind', H.tab).eq('event_date', d));
    rows.forEach(function (r) { H.chefAtt[r.chef_id] = r.status; });
  }
  function hsave(txt) {
    if (L.home) L.home.saving = txt;
    var el = document.getElementById('hmsave'); if (el) el.textContent = txt;
  }
  async function ensureReunion() {
    var H = L.home; if (H.exists) return;
    A.must(await sb.from('reunions').upsert({ meeting_date: H.date }, { onConflict: 'meeting_date' }));
    H.exists = true;
  }
  function t5(v) { return v ? String(v).slice(0, 5) : ''; }
  // ---- Partie, Jeux, Moyen: circles with optional Material and Explication boxes ----
  function ptTx(attr, id, val, ph) {
    return '<textarea rows="1" data-pt="' + attr + '" data-id="' + id + '" placeholder="' + esc(RO() ? '' : ph) + '" aria-label="' + esc(ph) + '"' + (RO() ? ' readonly' : '') + '>' + esc(val || '') + '</textarea>';
  }
  function ptBox(x, f, label) {
    var has = (x[f] || '').trim() || (L.pshow || {})[x.id + ':' + f];
    if (has) return '<div class="col"><span class="link">' + label + '</span><div class="blk">' + ptTx(f, x.id, x[f], label + '…') +
      (RO() ? '' : '<button type="button" class="pt-rm" data-l="ptrm" data-v="' + x.id + '" data-f="' + f + '" aria-label="Remove the ' + label + ' box">✕</button>') + '</div></div>';
    if (RO()) return '<div class="col"></div>';
    return '<div class="col"><button type="button" class="pchip" data-l="ptshow" data-v="' + x.id + '" data-f="' + f + '">＋ ' + label + ' (optional)</button></div>';
  }
  function partsHtml() {
    var a = L.home.parts || [], n = a.length;
    var units = a.map(function (x, i) {
      var tools = RO() ? '' : '<div class="tools"><button type="button" data-l="ptmv" data-v="' + x.id + '" data-dir="-1" aria-label="Move up"' + (i === 0 ? ' disabled' : '') + '>▲</button>' +
        '<button type="button" data-l="ptmv" data-v="' + x.id + '" data-dir="1" aria-label="Move down"' + (i === n - 1 ? ' disabled' : '') + '>▼</button>' +
        '<button type="button" class="x" data-l="ptdel" data-v="' + x.id + '" aria-label="Remove">✕</button></div>';
      return '<div class="unit">' + tools + '<div class="circle">' + ptTx('title', x.id, x.title, 'Partie / jeu') + '</div>' + ptBox(x, 'material', 'Material') + ptBox(x, 'explication', 'Explication') + '</div>';
    }).join('');
    return '<div class="units" style="padding:0">' + (units || (RO() ? '<p class="empty" style="padding:4px 0">Nothing yet.</p>' : '')) + '</div>' +
      (RO() ? '' : '<button type="button" class="addbig" data-l="ptadd">＋ Add a circle</button>');
  }
  function repaintParts() { var el = document.getElementById('h-parts'); if (!el) return; el.innerHTML = partsHtml(); el.querySelectorAll('textarea').forEach(autosize); }
  function ptItem(id) { return (L.home.parts || []).find(function (x) { return String(x.id) === String(id); }); }
  function ptSync() {
    document.querySelectorAll('#h-parts textarea[data-pt]').forEach(function (el) { var x = ptItem(el.getAttribute('data-id')); if (x) x[el.getAttribute('data-pt')] = el.value; });
  }
  async function ptField(el) {
    var x = ptItem(el.getAttribute('data-id')), f = el.getAttribute('data-pt'); if (!x) return;
    x[f] = el.value; var u = {}; u[f] = nval(el.value);
    await hmTry(async function () { A.must(await sb.from('reunion_parts').update(u).eq('id', x.id)); });
  }
  async function ptAdd() {
    var H = L.home; if (L.busy) return; L.busy = true; ptSync();
    try {
      await ensureReunion();
      var r = A.must(await sb.from('reunion_parts').insert({ meeting_date: H.date, position: H.parts.length + 1 }).select('id,position,title,material,explication').single());
      H.parts.push(r); repaintParts();
      var t = document.querySelector('#h-parts [data-id="' + r.id + '"][data-pt=title]'); if (t) t.focus();
    } catch (e) { fail(e, 'Could not add: ' + (e && e.message ? e.message : e)); }
    L.busy = false;
  }
  async function ptMove(id, dir) {
    var H = L.home, x = ptItem(id); if (!x || L.busy) return; ptSync();
    var a = H.parts, k = a.indexOf(x), j = k + dir; if (j < 0 || j >= a.length) return;
    L.busy = true; var t = a[k]; a[k] = a[j]; a[j] = t;
    try {
      await Promise.all(a.map(function (c, i) {
        if (c.position === i + 1) return null;
        return sb.from('reunion_parts').update({ position: i + 1 }).eq('id', c.id).then(function (r) { A.must(r); c.position = i + 1; });
      }));
    } catch (e) { fail(e); }
    L.busy = false; repaintParts();
  }
  async function ptDel(id) {
    var H = L.home, x = ptItem(id); if (!x || L.busy) return; ptSync();
    if ((x.title || x.material || x.explication) && !window.confirm('Remove this circle and its boxes?')) return;
    L.busy = true;
    try {
      A.must(await sb.from('reunion_parts').delete().eq('id', x.id));
      H.parts = H.parts.filter(function (y) { return y !== x; });
      await Promise.all(H.parts.map(function (c, i) {
        if (c.position === i + 1) return null;
        return sb.from('reunion_parts').update({ position: i + 1 }).eq('id', c.id).then(function () { c.position = i + 1; });
      }));
    } catch (e) { fail(e); }
    L.busy = false; repaintParts();
  }
  async function ptRm(id, f) {
    var x = ptItem(id); if (!x) return; ptSync();
    if ((x[f] || '').trim() && !window.confirm('Remove this box and its text?')) return;
    x[f] = ''; if (L.pshow) delete L.pshow[x.id + ':' + f];
    var u = {}; u[f] = null;
    await hmTry(async function () { A.must(await sb.from('reunion_parts').update(u).eq('id', x.id)); });
    repaintParts();
  }
  function ptShow(id, f) {
    ptSync(); L.pshow = L.pshow || {}; L.pshow[id + ':' + f] = true; repaintParts();
    var t = document.querySelector('#h-parts [data-id="' + id + '"][data-pt=' + f + ']'); if (t) t.focus();
  }
  function chefCard(id) {
    var c = id ? chefById(id) : null, ro = RO();
    if (!c) return '<p class="empty" style="padding:4px 0">' + (ro ? 'No chef chosen yet.' : 'No chef chosen for this reunion yet.') + '</p>';
    return '<div class="chrow"><a class="chcard' + (c.is_legion ? ' legion' : '') + '" href="#/leader/chef/' + c.id + '">' + cav(c, 56, 22) + '<span class="chtxt">' + (c.is_legion ? '<span class="legbadge">Chef du Légion</span>' : '') + '<b>' + esc(c.name) + '</b>' + (c.role ? '<span class="chrole">' + esc(c.role) + '</span>' : '') + (c.phone ? '<span class="mut sm" dir="ltr">' + esc(c.phone) + '</span>' : '') + '</span></a></div>';
  }
  function paintHome() {
    var H = L.home, today = A.todayIso();
    var tile = function (n, label, cls) { return '<div class="atile ' + cls + '"><b class="display">' + n + '</b><span>' + label + '</span></div>'; };
    var active = RO() ? 0 : activePeople().length;
    var eqHtml = H.eq
      ? '<div class="atiles">' + tile(H.eq.present, 'Present', 'o') + tile(H.eq.late, 'Late', 't') + tile(H.eq.excused, 'Excused', 'x') + tile(H.eq.absent, 'Absent', 'r') + '</div>' +
        '<span class="mut sm">' + H.eq.total + ' recorded out of ' + active + ' active equipiers. Late equipiers are counted inside Present.</span>'
      : '<p class="empty" style="padding:4px 0">Attendance has not been recorded for this date yet.</p><a class="back dark" href="#/leader/attendance">Open Attendance</a>';
    var ro = RO(), RA = ro ? ' readonly' : '', RD = ro ? ' disabled' : '';
    var TRASH = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#A63628" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>';
    var trs = H.rows.map(function (r) {
      return '<tr data-row="' + r.id + '"><td><div class="tt-t"><input type="time" aria-label="From" data-hm="from" data-id="' + r.id + '" value="' + t5(r.time_from) + '"' + RD + '><span class="tt-to" aria-hidden="true">to</span>' +
        '<input type="time" aria-label="To" data-hm="to" data-id="' + r.id + '" value="' + t5(r.time_to) + '"' + RD + '></div></td>' +
        '<td><textarea rows="1" aria-label="Charge" data-hm="charge" data-id="' + r.id + '" placeholder="Charge"' + RA + '>' + esc(r.charge || '') + '</textarea></td>' +
        '<td><textarea rows="1" aria-label="Chef du Charge" data-hm="chef" data-id="' + r.id + '" placeholder="Chef du Charge"' + RA + '>' + esc(r.chef_name || '') + '</textarea></td>' +
        (ro ? '' : '<td class="tt-x"><button class="ttdel" data-l="hrdel" data-v="' + r.id + '" aria-label="Remove this row">' + TRASH + '</button></td>') + '</tr>';
    }).join('');
    var rows = trs
      ? '<div class="ttwrap"><table class="ttable"><thead><tr><th>Time</th><th>Charge</th><th>Chef du Charge</th>' + (ro ? '' : '<th><span class="sr">Remove</span></th>') + '</tr></thead><tbody>' + trs + '</tbody></table></div>'
      : '<p class="empty" style="padding:4px 0">' + (ro ? 'No timetable yet.' : 'No rows yet. Add your first one.') + '</p>';
    var copy = (!ro && !H.rows.length && H.prevDate) ? '<button class="linkbtn sm" data-l="hcopy" style="padding:0;text-align:left">Copy the timetable of ' + esc(A.fmtShort(H.prevDate)) + '</button>' : '';
    var legBox = '<div class="lcard flat"><h2 class="lh2">Chef du Réunion</h2>' +
      (ro ? '' : '<div class="field" style="margin:0 0 10px"><label for="h-chef" class="sr">Choose the chef of this reunion</label><select id="h-chef" data-hm="chefsel"><option value="">Choose a chef…</option>' +
        (L.chefs || []).map(function (c) { return '<option value="' + c.id + '"' + (String(c.id) === String(H.chefId) ? ' selected' : '') + '>' + esc(c.name) + (c.role ? ' · ' + esc(c.role) : '') + '</option>'; }).join('') + '</select></div>') +
      '<div id="h-chefcard">' + chefCard(H.chefId) + '</div></div>';
    var hc = (L.chefs || []).filter(function (c) { return !c.is_legion; });
    var marked = hc.filter(function (c) { return H.chefAtt[c.id]; }).length;
    var d = evDate(), prepMissing = H.tab === 'preparation' && !H.prep;
    function st(c, v, cls, label) { return '<button class="sb ' + cls + '" data-l="hch" data-id="' + c.id + '" data-v="' + v + '" aria-pressed="' + (H.chefAtt[c.id] === v) + '">' + label + '</button>'; }
    var chefRows = prepMissing ? '' : hc.map(function (c) {
      return '<div class="hchef"><div class="prow" style="padding:0;border:0">' + cav(c, 40, 16) + '<span class="nm"><b>' + esc(c.name) + '</b>' + (c.role ? '<span>' + esc(c.role) + '</span>' : '') + '</span></div>' +
        '<div class="hst">' + st(c, 'present', 'p', 'Present') + st(c, 'late', 'l', 'Late') + st(c, 'excused', 'e', 'Excused') + st(c, 'absent', 'a', 'Absent') + '</div></div>';
    }).join('') || '<p class="empty">No chefs yet. <a href="#/leader/chef/new" style="text-decoration:underline">Add a chef</a>.</p>';
    var inner = '' +
      '<div class="hdate"><span class="lh2" style="color:#E2D6CB">Reunion date</span><b class="display hdtext">' + esc(A.fmtLong(H.date)) + '</b>' +
      '<div class="hdrow"><span class="hcount">' + countdown(H.date) + '</span><label class="hdlab">Change the date<input type="date" id="h-date" value="' + H.date + '"></label></div></div>' +
      legBox +
      '<div class="lcard flat"><div class="field" style="margin:0"><label for="h-theme" class="lh2">Sous Theme</label><input id="h-theme" class="hinput" data-hm="theme" placeholder="The title of this reunion" autocomplete="off" value="' + esc(H.theme) + '"' + RA + '></div></div>' +
      '<div class="lcard flat"><h2 class="lh2">Reunion description</h2><textarea id="h-desc" rows="4" data-hm="desc" placeholder="' + (ro ? 'No description' : 'What is this reunion about?') + '" class="hnote"' + RA + '>' + esc(H.desc) + '</textarea></div>' +
      '<div class="lcard flat"><div class="lrow"><h2 class="lh2">Timetable</h2><span class="mut sm" id="hmsave" aria-live="polite">' + esc(ro ? 'View only' : (H.saving || 'Saves automatically')) + '</span></div>' + rows + copy +
      (ro ? '' : '<button class="lcta accent" data-l="hradd"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1A1411" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Add a row</button>') + '</div>' +
      (ro && !(H.parts || []).length ? '' : '<div class="lcard flat"><h2 class="lh2">Partie, Jeux, Moyen</h2><div class="yplan yparts' + (ro ? ' ro' : '') + '" id="h-parts">' + partsHtml() + '</div></div>') +
      '<div class="lcard flat"><h2 class="lh2">Notes</h2><textarea id="h-note" rows="5" data-hm="note" placeholder="' + (ro ? 'No notes' : 'Write anything worth remembering after the reunion') + '" class="hnote"' + RA + '>' + esc(H.note) + '</textarea>' +
      (ro ? '' : '<span class="mut sm">Only leaders see this. Saved with this reunion date.</span>') + '</div>' +
      (ro ? '' : '<div class="lcard flat"><h2 class="lh2">Equipiers at this reunion</h2>' + eqHtml + '</div>' +
      '<div class="lcard flat"><div class="lrow"><h2 class="lh2">Chefs attendance</h2><span class="mut sm"><b>' + marked + ' of ' + hc.length + ' marked</b></span></div>' +
      '<div class="two chtabs"><button class="sb" data-l="htab" data-v="reunion" aria-pressed="' + (H.tab === 'reunion') + '">Reunion</button><button class="sb" data-l="htab" data-v="preparation" aria-pressed="' + (H.tab === 'preparation') + '">Preparation day</button></div>' +
      (H.tab === 'preparation' ? '<label class="hdlab dark">Preparation day date<input type="date" id="h-prep" value="' + esc(H.prep || '') + '"></label>' : '') +
      (prepMissing ? '<p class="empty" style="padding:4px 0">Choose the Preparation day date first.</p>' : chefRows) + '</div>') +
      '<div class="formbar homebar">' + (ro ? '' : '<button class="lcta" id="hsavebtn" data-l="hsaveall">Save</button>') + '<button class="sb pdfbtn" data-l="hpdf">Export as PDF (A4)</button>' + (ro ? '' : '<span class="mut sm" style="text-align:center">Everything also saves by itself. Press Save to be sure.</span>') + '</div>';
    put(shell('home', 'Home', inner));
    document.querySelectorAll('.ttable textarea, #h-parts textarea').forEach(autosize);
  }
  function t12(v) {
    var m = /^(\d{1,2}):(\d{2})/.exec(v || ''); if (!m) return v || '';
    var h = +m[1], ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12;
    return h + ':' + m[2] + ' ' + ap;
  }
  function homePdf() {
    var H = L.home; if (!H) return;
    var theme = (val('h-theme') || '').trim(), note = (val('h-note') || '').trim(), desc = (val('h-desc') || '').trim();
    var lgc = chefById(val('h-chef') || (L.home && L.home.chefId) || '');
    var rows = [];
    document.querySelectorAll('.ttable tr[data-row]').forEach(function (tr) {
      function g(k) { var el = tr.querySelector('[data-hm=' + k + ']'); return el ? el.value.trim() : ''; }
      var f = g('from'), t = g('to'), c = g('charge'), w = g('chef');
      if (f || t || c || w) rows.push({ f: f, t: t, c: c, w: w });
    });
    var d = new Date(H.date + 'T12:00:00');
    var wd = d.toLocaleDateString('en-GB', { weekday: 'long' });
    var dm = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
    var yr = d.getFullYear();
    var tr = rows.map(function (r, i) {
      var tm = r.f ? (t12(r.f) + (r.t ? ' – ' + t12(r.t) : '')) : t12(r.t || '');
      return '<tr><td class="pn">' + (i + 1) + '</td><td class="pt">' + esc(tm) + '</td><td>' + esc(r.c) + '</td><td class="pw">' + esc(r.w) + '</td></tr>';
    }).join('');
    ptSync();
    var pts = (L.home.parts || []).filter(function (x) { return (x.title || x.material || x.explication || '').trim(); });
    var partsPdf = pts.length ? '<div class="psec"><span class="plab">Partie, Jeux, Moyen</span><div class="yst">' + pts.map(function (x) {
      function bx(l, v) { return (v || '').trim() ? '<div class="yb"><i style="color:#B34F00">' + l + '</i>' + esc(v.trim()) + '</div>' : '<div></div>'; }
      return '<div class="yu"><div class="yc" style="border-color:#FF7A00">' + esc((x.title || '').trim()) + '</div>' + bx('Material', x.material) + bx('Explication', x.explication) + '</div>';
    }).join('') + '</div></div>' : '';
    var h = '<div class="pp">' +
      '<div class="pband"><img src="assets/ardents.jpg" alt=""><div><b>Légion Ardents Saint Marc</b><span>Reunion programme</span></div></div>' +
      '<div class="pdate"><span class="pwd">' + esc(wd) + '</span><span class="pbig">' + esc(dm) + '</span><span class="pyr">' + yr + '</span></div>' +
      (lgc ? '<div class="psec"><span class="plab">Chef du Réunion</span><div class="pnote" style="font-weight:700">' + esc(lgc.name) + (lgc.role ? ' · ' + esc(lgc.role) : '') + '</div></div>' : '') +
      '<div class="psec"><span class="plab">Sous Theme</span><div class="ptheme">' + (theme ? esc(theme) : '—') + '</div></div>' +
      (desc ? '<div class="psec"><span class="plab">Reunion description</span><div class="pnote">' + esc(desc) + '</div></div>' : '') +
      '<div class="psec"><span class="plab">Timetable</span>' +
      (tr ? '<table class="ptable"><thead><tr><th>#</th><th>Time</th><th>Charge</th><th>Chef du Charge</th></tr></thead><tbody>' + tr + '</tbody></table>' : '<p class="pempty">No timetable yet.</p>') + '</div>' +
      partsPdf +
      (note ? '<div class="psec"><span class="plab">Notes</span><div class="pnote">' + esc(note) + '</div></div>' : '') +
      '<div class="pfoot">Légion Ardents Saint Marc · ' + esc(wd) + ' ' + esc(dm) + ' ' + yr + '</div></div>';
    exportSheet(h, 'Reunion-' + H.date + '.pdf');
  }
  function autosize(el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; }
  async function homeSaveAll() {
    var H = L.home, btn = document.getElementById('hsavebtn');
    if (!H || L.busy) return;
    L.busy = true; if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
    hsave('Saving…');
    try {
      await ensureReunion();
      var theme = nval(val('h-theme')), note = nval(val('h-note')), desc = nval(val('h-desc')), chefSel = val('h-chef') || null;
      A.must(await sb.from('reunions').update({ theme: theme, note: note, description: desc, chef_id: chefSel, updated_at: new Date().toISOString() }).eq('meeting_date', H.date));
      H.theme = theme || ''; H.note = note || ''; H.desc = desc || ''; H.chefId = chefSel || '';
      var out = [];
      document.querySelectorAll('.ttable tr[data-row]').forEach(function (tr) {
        var id = tr.getAttribute('data-row'), r = H.rows.find(function (x) { return String(x.id) === String(id); }); if (!r) return;
        function g(k) { var el = tr.querySelector('[data-hm=' + k + ']'); return el ? el.value : ''; }
        r.time_from = g('from') || null; r.time_to = g('to') || null; r.charge = nval(g('charge')); r.chef_name = nval(g('chef'));
        out.push({ id: r.id, meeting_date: H.date, position: r.position, time_from: r.time_from, time_to: r.time_to, charge: r.charge, chef_name: r.chef_name });
      });
      if (out.length) A.must(await sb.from('timetable_rows').upsert(out, { onConflict: 'id' }));
      ptSync();
      if (H.parts && H.parts.length) A.must(await sb.from('reunion_parts').upsert(H.parts.map(function (x) { return { id: x.id, meeting_date: H.date, position: x.position, title: nval(x.title), material: nval(x.material), explication: nval(x.explication) }; }), { onConflict: 'id' }));
      hsave('All changes saved'); A.toast('Home saved');
    } catch (e) { hsave('Not saved'); fail(e, 'Could not save: ' + (e && e.message ? e.message : e)); }
    L.busy = false; if (btn) { btn.disabled = false; btn.textContent = 'Save'; }
    if (datePending) datePending();
  }
  async function hmTry(fn) {
    hsave('Saving…');
    try { await fn(); hsave('Saved'); } catch (e) { hsave('Not saved'); fail(e, 'Could not save: ' + (e && e.message ? e.message : e)); }
  }
  async function homeField(k, id, value) {
    var H = L.home;
    if (k === 'theme') { await hmTry(async function () { await ensureReunion(); A.must(await sb.from('reunions').update({ theme: nval(value), updated_at: new Date().toISOString() }).eq('meeting_date', H.date)); H.theme = value; }); return; }
    if (k === 'chefsel') {
      await hmTry(async function () { await ensureReunion(); A.must(await sb.from('reunions').update({ chef_id: value || null, updated_at: new Date().toISOString() }).eq('meeting_date', H.date)); H.chefId = value || ''; });
      var cc = document.getElementById('h-chefcard'); if (cc) cc.innerHTML = chefCard(H.chefId); return;
    }
    if (k === 'desc') { await hmTry(async function () { await ensureReunion(); A.must(await sb.from('reunions').update({ description: nval(value), updated_at: new Date().toISOString() }).eq('meeting_date', H.date)); H.desc = value; }); return; }
    if (k === 'note') { await hmTry(async function () { await ensureReunion(); A.must(await sb.from('reunions').update({ note: nval(value), updated_at: new Date().toISOString() }).eq('meeting_date', H.date)); H.note = value; }); return; }
    var r = H.rows.find(function (x) { return String(x.id) === String(id); }); if (!r) return;
    var col = { from: 'time_from', to: 'time_to', charge: 'charge', chef: 'chef_name' }[k];
    var v = (k === 'from' || k === 'to') ? (value || null) : nval(value);
    await hmTry(async function () { A.must(await sb.from('timetable_rows').update(JSON.parse('{"' + col + '":' + JSON.stringify(v) + '}')).eq('id', id)); r[col] = v; });
  }
  async function homeAddRow() {
    var H = L.home; if (L.busy) return; L.busy = true;
    try {
      await ensureReunion();
      var last = H.rows[H.rows.length - 1], pos = last ? last.position + 1 : 0;
      var row = A.must(await sb.from('timetable_rows').insert({ meeting_date: H.date, position: pos, time_from: last && last.time_to ? last.time_to : null }).select('id,position,time_from,time_to,charge,chef_name').single());
      H.rows.push(row);
    } catch (e) { fail(e); }
    L.busy = false; paintHome();
  }
  async function homeDelRow(id) {
    var H = L.home;
    try { A.must(await sb.from('timetable_rows').delete().eq('id', id)); H.rows = H.rows.filter(function (r) { return String(r.id) !== String(id); }); } catch (e) { fail(e); }
    paintHome();
  }
  async function homeCopy() {
    var H = L.home; if (L.busy || !H.prevDate) return; L.busy = true;
    try {
      var src = A.must(await sb.from('timetable_rows').select('position,time_from,time_to,charge,chef_name').eq('meeting_date', H.prevDate).order('position'));
      await ensureReunion();
      if (src.length) {
        A.must(await sb.from('timetable_rows').insert(src.map(function (r) { return { meeting_date: H.date, position: r.position, time_from: r.time_from, time_to: r.time_to, charge: r.charge, chef_name: r.chef_name }; })));
        H.rows = A.must(await sb.from('timetable_rows').select('id,position,time_from,time_to,charge,chef_name').eq('meeting_date', H.date).order('position'));
      } else A.toast('That reunion has no timetable to copy.', true);
    } catch (e) { fail(e); }
    L.busy = false; paintHome();
  }
  async function homeChef(chefId, status) {
    var H = L.home, d = evDate(); if (!d) return;
    var was = H.chefAtt[chefId];
    try {
      if (was === status) {
        A.must(await sb.from('chef_attendance').delete().eq('chef_id', chefId).eq('kind', H.tab).eq('event_date', d)); delete H.chefAtt[chefId];
      } else {
        A.must(await sb.from('chef_attendance').upsert({ chef_id: chefId, kind: H.tab, event_date: d, status: status }, { onConflict: 'chef_id,kind,event_date' })); H.chefAtt[chefId] = status;
      }
    } catch (e) { fail(e); }
    paintHome();
  }

  // ---------- Year plan (leaders only) ----------
  var PSTEPS = [['voir', '2.1', 'Voir', '#FF7A00'], ['reflechir', '2.2', 'Réfléchir', '#C2410C'], ['agir', '2.3', 'Agir', '#0F766E'], ['evaluer', '2.4', 'Évaluer', '#4C3FA8']];
  var PMETA = ['name', 'description', 'habillage', 'augmentation'];
  async function loadPlan() {
    var m = A.must(await sb.from('year_plan').select('name,description,habillage,augmentation').eq('id', 1));
    var it = A.must(await sb.from('year_plan_items').select('id,section,position,title,method,explication').order('position'));
    if (RO()) it = (it || []).filter(function (x) { return x.section !== 'motivation'; });
    L.plan = { meta: (m && m[0]) || {}, items: (it || []).sort(function (a, b) { return a.position - b.position; }) };
  }
  function pItems(sec) { return L.plan.items.filter(function (x) { return x.section === sec; }); }
  function pItem(id) { return L.plan.items.find(function (x) { return String(x.id) === String(id); }); }
  function ptx(attr, id, val, ph, cls) {
    return '<textarea rows="1" class="' + (cls || '') + '" data-pl="' + attr + '"' + (id ? ' data-id="' + id + '"' : '') + ' placeholder="' + esc(RO() ? '' : ph) + '" aria-label="' + esc(ph) + '"' + (RO() ? ' readonly' : '') + '>' + esc(val || '') + '</textarea>';
  }
  function ptools(id, i, n) {
    if (RO()) return '';
    return '<div class="tools"><button type="button" data-l="plmv" data-v="' + id + '" data-dir="-1" aria-label="Move up"' + (i === 0 ? ' disabled' : '') + '>▲</button>' +
      '<button type="button" data-l="plmv" data-v="' + id + '" data-dir="1" aria-label="Move down"' + (i === n - 1 ? ' disabled' : '') + '>▼</button>' +
      '<button type="button" class="x" data-l="pldel" data-v="' + id + '" aria-label="Remove">✕</button></div>';
  }
  function punit(x, i, n) {
    return '<div class="unit">' + ptools(x.id, i, n) + '<div class="circle">' + ptx('title', x.id, x.title, 'Circle title') + '</div>' +
      '<div class="col"><span class="link">Method</span><div class="blk">' + ptx('method', x.id, x.method, 'Describe the method…') + '</div></div>' +
      '<div class="col"><span class="link">Explication</span><div class="blk">' + ptx('explication', x.id, x.explication, 'Explain…') + '</div></div></div>';
  }
  function pnode(x, i, n) {
    return '<div class="node"><span class="step-i">' + (i + 1) + '</span>' + ptools(x.id, i, n) + '<div class="circle">' + ptx('title', x.id, x.title, 'Circle title') + '</div>' +
      '<span class="link">Explication</span><div class="blk">' + ptx('explication', x.id, x.explication, 'Explain…') + '</div></div>';
  }
  function pblock(label, key, ph) { return '<div class="blk big"><span class="lab">' + label + '</span>' + ptx('meta:' + key, '', L.plan.meta[key], ph) + '</div>'; }
  function paintPlan() {
    var P = L.plan, steps = PSTEPS.map(function (s) {
      var a = pItems(s[0]);
      return '<article class="ystep" style="--k:' + s[3] + '"><header><span class="n">' + s[1] + '</span><h3>' + s[2] + '</h3><span class="cnt">' + plural(a.length, 'circle', 'circles') + '</span></header>' +
        '<div class="units">' + a.map(function (x, i) { return punit(x, i, a.length); }).join('') + '</div>' + (RO() ? '<div style="height:12px"></div>' : '<button type="button" class="add" data-l="pladd" data-v="' + s[0] + '">＋ Add a circle</button>') + '</article>';
    }).join('');
    function flow(sec, cls, addLabel) {
      var a = pItems(sec);
      return '<div class="flow ' + cls + '">' + a.map(function (x, i) { return pnode(x, i, a.length); }).join('') + '</div>' + (RO() ? '' : '<button type="button" class="addbig" data-l="pladd" data-v="' + sec + '">＋ ' + addLabel + '</button>');
    }
    function head(n, t, sub) { return '<div class="sh"><span class="num">' + n + '</span><h2>' + t + '<small>' + sub + '</small></h2></div>'; }
    var ma = pItems('motivation'), motiv = '<article class="ystep" style="--k:#BE185D"><div class="units">' + ma.map(function (x, i) { return punit(x, i, ma.length); }).join('') +
      '</div><button type="button" class="add" data-l="pladd" data-v="motivation">＋ Add a circle</button></article>';
    var inner = '<div class="yplan">' +
      '<section class="phero"><span class="tag">Campagne d\'année</span>' + ptx('meta:name', '', P.meta.name, 'Name of the campagne', 'pname') + '<p class="sub">Campaign name</p></section>' +
      pblock('Campaign description', 'description', 'Describe the campaign: story, goal, atmosphere…') +
      '<section class="psec2">' + head(1, 'Habillage', 'The look & story that dresses the year') + pblock('Description', 'habillage', 'Describe the habillage: costumes, decor, vocabulary, rituals…') + '</section>' +
      '<section class="psec2">' + head(2, 'Sous Thème', 'How the kids live the theme, in four moments') + '<div class="steps">' + steps + '</div></section>' +
      '<section class="psec2">' + head(3, 'Projects during the year', 'Big moments, in order') + flow('project', 'proj', 'Add a project') + '</section>' +
      '<section class="psec2">' + head(4, 'Plan de rétention', 'How we keep our equipiers') + flow('retention', 'two ret', 'Add a retention action') + '</section>' +
      '<section class="psec2">' + head(5, 'Plan d\'augmentation', 'How we grow the legion') + pblock('Description', 'augmentation', 'Describe the growth plan…') + '</section>' +
      (RO() ? '' : '<section class="psec2">' + head(6, 'Plan de motivation des chefs', 'How we keep our chefs motivated') + motiv + '</section>') +
      '<div class="formbar homebar">' + (RO() ? '' : '<button class="lcta" id="plsave" data-l="plsave">Save year plan</button>') + '<button class="sb pdfbtn" data-l="plpdf">Export as PDF (A4)</button>' +
      (RO() ? '' : '<span class="mut sm" id="plstat" style="text-align:center">Everything also saves by itself when you leave a field.</span>') + '</div></div>';
    put(shell('plan', 'Year plan', inner));
    document.querySelectorAll('.yplan textarea').forEach(autosize);
  }
  function plStat(t) { var e = document.getElementById('plstat'); if (e) e.textContent = t; }
  function plSync() {   // copy what is on screen into the data, no network
    document.querySelectorAll('.yplan textarea[data-pl]').forEach(function (el) {
      var k = el.getAttribute('data-pl'), id = el.getAttribute('data-id');
      if (k.indexOf('meta:') === 0) L.plan.meta[k.slice(5)] = el.value;
      else { var x = pItem(id); if (x) x[k] = el.value; }
    });
  }
  async function plTry(fn) {
    plStat('Saving…');
    try { await fn(); plStat('Saved'); } catch (e) { plStat('Not saved'); fail(e, 'Could not save: ' + (e && e.message ? e.message : e)); }
  }
  async function plField(el) {
    var k = el.getAttribute('data-pl'), id = el.getAttribute('data-id'), v = nval(el.value);
    if (k.indexOf('meta:') === 0) {
      var col = k.slice(5); L.plan.meta[col] = el.value;
      var row = { id: 1, updated_at: new Date().toISOString() }; row[col] = v;
      await plTry(async function () { A.must(await sb.from('year_plan').upsert(row, { onConflict: 'id' })); });
    } else {
      var x = pItem(id); if (!x) return; x[k] = el.value;
      var u = {}; u[k] = v;
      await plTry(async function () { A.must(await sb.from('year_plan_items').update(u).eq('id', x.id)); });
    }
  }
  async function plSaveAll() {
    if (L.busy) return; L.busy = true; plSync();
    var b = document.getElementById('plsave'); if (b) { b.disabled = true; b.textContent = 'Saving…'; }
    await plTry(async function () {
      var m = Object.assign({ id: 1, updated_at: new Date().toISOString() }, {});
      PMETA.forEach(function (c) { m[c] = nval(L.plan.meta[c]); });
      A.must(await sb.from('year_plan').upsert(m, { onConflict: 'id' }));
      var rows = L.plan.items.map(function (x) { return { id: x.id, section: x.section, position: x.position, title: nval(x.title), method: nval(x.method), explication: nval(x.explication) }; });
      if (rows.length) A.must(await sb.from('year_plan_items').upsert(rows, { onConflict: 'id' }));
      A.toast('Year plan saved');
    });
    L.busy = false; if (b) { b.disabled = false; b.textContent = 'Save year plan'; }
  }
  async function plAdd(sec) {
    if (L.busy) return; L.busy = true; plSync();
    try {
      var pos = pItems(sec).length + 1;
      var r = A.must(await sb.from('year_plan_items').insert({ section: sec, position: pos }).select('id,section,position,title,method,explication').single());
      L.plan.items.push(r); paintPlan();
      var tas = document.querySelectorAll('.yplan [data-id="' + r.id + '"][data-pl=title]'); if (tas[0]) tas[0].focus();
    } catch (e) { fail(e, 'Could not add: ' + (e && e.message ? e.message : e)); }
    L.busy = false;
  }
  async function plMove(id, dir) {
    var x = pItem(id); if (!x || L.busy) return; plSync();
    var a = pItems(x.section), k = a.indexOf(x), j = k + dir; if (j < 0 || j >= a.length) return;
    L.busy = true;
    var t = a[k]; a[k] = a[j]; a[j] = t;
    try {
      await Promise.all(a.map(function (c, i) {
        if (c.position === i + 1) return null;
        return sb.from('year_plan_items').update({ position: i + 1 }).eq('id', c.id).then(function (r) { A.must(r); c.position = i + 1; });
      }));
    } catch (e) { fail(e); }
    L.plan.items.sort(function (p, q) { return p.position - q.position; });
    L.busy = false; paintPlan();
  }
  async function plDel(id) {
    var x = pItem(id); if (!x || L.busy) return; plSync();
    if ((x.title || x.method || x.explication) && !window.confirm('Remove this circle and its blocks?')) return;
    L.busy = true;
    try {
      A.must(await sb.from('year_plan_items').delete().eq('id', x.id));
      L.plan.items = L.plan.items.filter(function (y) { return y !== x; });
      var a = pItems(x.section); await Promise.all(a.map(function (c, i) {
        if (c.position === i + 1) return null;
        return sb.from('year_plan_items').update({ position: i + 1 }).eq('id', c.id).then(function () { c.position = i + 1; });
      }));
    } catch (e) { fail(e); }
    L.busy = false; paintPlan();
  }
  function planPdf() {
    plSync(); var P = L.plan, M = P.meta;
    function t(s) { return esc((s || '').trim()); }
    var stepsH = PSTEPS.map(function (s) {
      var a = pItems(s[0]); if (!a.length) return '';
      return '<div class="yst"><div class="ysth" style="border-left-color:' + s[3] + '"><b style="color:' + s[3] + '">' + s[1] + '</b> ' + s[2] + '</div>' +
        a.map(function (x) { return '<div class="yu"><div class="yc" style="border-color:' + s[3] + '">' + t(x.title) + '</div><div class="yb"><i style="color:' + s[3] + '">Method</i>' + t(x.method) + '</div><div class="yb"><i style="color:' + s[3] + '">Explication</i>' + t(x.explication) + '</div></div>'; }).join('') + '</div>';
    }).join('');
    var mo = pItems('motivation'), motivH = mo.length ? '<div class="yst">' + mo.map(function (x) { return '<div class="yu"><div class="yc" style="border-color:#BE185D">' + t(x.title) + '</div><div class="yb"><i style="color:#BE185D">Method</i>' + t(x.method) + '</div><div class="yb"><i style="color:#BE185D">Explication</i>' + t(x.explication) + '</div></div>'; }).join('') + '</div>' : '<p class="pempty">Nothing yet.</p>';
    function nodes(sec, col) {
      var a = pItems(sec); if (!a.length) return '<p class="pempty">Nothing yet.</p>';
      return '<div class="yg">' + a.map(function (x, i) { return '<div class="ynd"><span class="yni">' + (i + 1) + '</span><div class="yc" style="border-color:' + col + '">' + t(x.title) + '</div><div class="yb"><i style="color:' + col + '">Explication</i>' + t(x.explication) + '</div></div>'; }).join('') + '</div>';
    }
    function sec(n, title, body) { return '<div class="psec"><div class="ysh"><span class="ynum">' + n + '</span><h2>' + title + '</h2></div>' + body + '</div>'; }
    function txt(s) { return s && s.trim() ? '<div class="ydesc">' + t(s) + '</div>' : '<p class="pempty">—</p>'; }
    var h = '<div class="pp"><div class="pband"><img src="assets/ardents.jpg" alt=""><div><b>Légion Ardents Saint Marc</b><span>Year plan</span></div></div>' +
      '<div class="ycamp"><small>Campagne d\'année</small><h1>' + (t(M.name) || '—') + '</h1></div>' +
      (M.description && M.description.trim() ? '<div class="ydesc" style="margin-top:5mm">' + t(M.description) + '</div>' : '') +
      sec(1, 'Habillage', txt(M.habillage)) + sec(2, 'Sous Thème', stepsH || '<p class="pempty">Nothing yet.</p>') +
      sec(3, 'Projects during the year', nodes('project', '#4C3FA8')) + sec(4, 'Plan de rétention', nodes('retention', '#0F766E')) +
      sec(5, 'Plan d\'augmentation', txt(M.augmentation)) + (RO() ? '' : sec(6, 'Plan de motivation des chefs', motivH)) +
      '<div class="pfoot">Légion Ardents Saint Marc · Year plan' + (M.name ? ' · ' + t(M.name) : '') + '</div></div>';
    exportSheet(h, 'Year-plan.pdf');
  }
  async function exportSheet(h, filename) {
    A.toast('Preparing your PDF…');
    try {
      await window.AFPDF.make(h, filename);
      A.toast('PDF saved: ' + filename);
    } catch (e) {
      console.error(e);
      A.toast('Could not make the PDF file, opening the print window instead');
      printSheet(h);
    }
  }
  function printSheet(h) {
    h = '<table class="pwrap"><thead><tr><td><div class="psp1"></div></td></tr></thead><tfoot><tr><td><div class="psp2"></div></td></tr></tfoot><tbody><tr><td class="pbody">' + h + '</td></tr></tbody></table>';
    var old = document.getElementById('psheet'); if (old) old.remove();
    var el = document.createElement('div'); el.id = 'psheet'; el.innerHTML = h; document.body.appendChild(el);
    document.body.classList.add('printing');
    var done = function () { document.body.classList.remove('printing'); var e = document.getElementById('psheet'); if (e) e.remove(); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    var img = el.querySelector('img');
    var go = function () { setTimeout(function () { window.print(); }, 150); };
    if (img && !img.complete) { img.onload = go; img.onerror = go; } else go();
  }
  app.addEventListener('change', function (ev) { if (L.plan && ev.target.matches && ev.target.matches('.yplan textarea[data-pl]')) plField(ev.target); });
  app.addEventListener('input', function (ev) { if (ev.target.matches && ev.target.matches('.yplan textarea')) autosize(ev.target); });

  // ---------- The Hacker - Habillage (leaders only) ----------
  var HK_MAX = 50 * 1024 * 1024;
  async function loadHacker() {
    var m = A.must(await sb.from('hacker').select('video_path,video_name,video_size,video_url,visible').eq('id', 1));
    var it = A.must(await sb.from('hacker_missions').select('id,position,title,description,done').order('position'));
    L.hk = { meta: (m && m[0]) || {}, items: it || [], src: null, busy: false };
    if (L.hk.meta.video_path) {
      var s = await sb.storage.from('hacker').createSignedUrl(L.hk.meta.video_path, 21600);
      L.hk.src = s && s.data ? s.data.signedUrl : null;
    }
  }
  function hkItem(id) { return L.hk.items.find(function (x) { return String(x.id) === String(id); }); }
  function ytId(u) {
    var m = String(u || '').match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([\w-]{11})/);
    return m ? m[1] : null;
  }
  function hkScreen() {
    var M = L.hk.meta;
    if (L.hk.src) return '<video controls playsinline preload="metadata" src="' + esc(L.hk.src) + '"></video>';
    if (M.video_url) {
      var y = ytId(M.video_url);
      if (y) return '<iframe src="https://www.youtube.com/embed/' + y + '" title="Hacker video" allow="fullscreen; picture-in-picture" allowfullscreen></iframe>';
      return '<video controls playsinline preload="metadata" src="' + esc(M.video_url) + '"></video>';
    }
    return '<div class="hk-empty"><b>▶</b>No video yet.<br>Upload one, or paste a link.</div>';
  }
  function paintHacker() {
    var M = L.hk.meta, has = !!(M.video_path || M.video_url), n = L.hk.items.length, d = L.hk.items.filter(function (x) { return x.done; }).length;
    var info = M.video_path ? esc(M.video_name || 'video') + ' · ' + ((M.video_size || 0) / 1048576).toFixed(1) + ' MB' : (M.video_url ? 'Link video' : '—');
    var list = L.hk.items.map(function (x, i) {
      return '<li class="hk-m' + (x.done ? ' done' : '') + '"><label class="hk-tick"><input type="checkbox" data-l="hkdone" data-v="' + x.id + '"' + (x.done ? ' checked' : '') + ' aria-label="Mission done"><span></span></label>' +
        '<div class="hk-body"><span class="hk-n">MISSION ' + String(i + 1).padStart(2, '0') + '</span>' +
        '<textarea rows="1" data-hk="title" data-id="' + x.id + '" placeholder="Mission title" aria-label="Mission title">' + esc(x.title || '') + '</textarea>' +
        '<textarea rows="1" class="d" data-hk="description" data-id="' + x.id + '" placeholder="What does the Hacker ask?" aria-label="Mission description">' + esc(x.description || '') + '</textarea></div>' +
        '<div class="tools"><button type="button" data-l="hkmv" data-v="' + x.id + '" data-dir="-1" aria-label="Move up"' + (i === 0 ? ' disabled' : '') + '>▲</button>' +
        '<button type="button" data-l="hkmv" data-v="' + x.id + '" data-dir="1" aria-label="Move down"' + (i === n - 1 ? ' disabled' : '') + '>▼</button>' +
        '<button type="button" class="x" data-l="hkdel" data-v="' + x.id + '" aria-label="Delete mission">✕</button></div></li>';
    }).join('');
    var inner = '<div class="hacker"><div class="hk-hero"><div class="pr">root@ardents:~$ ./habillage --year</div><h2>The Hacker<span> - Habillage</span><i class="cur"></i></h2><p>Our habillage this year. The video, then the missions the Hacker wants us to do.</p>' +
      '<label class="hk-vis"><input type="checkbox" data-l="hkvis"' + (M.visible ? ' checked' : '') + '><span class="sw"></span><span><b>' + (M.visible ? 'Visible to equipiers' : 'Hidden from equipiers') + '</b><small>The UNKNOWN button in their bottom bar</small></span></label></div>' +
      '<div class="hk-grid"><section class="hk-panel"><div class="hk-ph"><h3>&gt; Hacker video</h3><small id="hkstat">' + (has ? 'ready' : 'no video yet') + '</small></div>' +
      '<div class="hk-screen">' + hkScreen() + '</div><div class="hk-info">' + info + '</div>' +
      '<div class="hk-btns"><input type="file" id="hkfile" accept="video/*" hidden><button type="button" class="hk-btn" data-l="hkup">' + (has ? 'Replace video' : 'Upload video') + '</button>' +
      (has ? '<button type="button" class="hk-btn red" data-l="hkrm">Remove video</button>' : '') + '</div>' +
      '<p class="hk-hint">Upload limit is 50 MB. Longer than that? Compress it first, or paste a link below (YouTube or a direct video link).</p>' +
      '<div class="hk-link"><input type="url" id="hklink" placeholder="https://youtu.be/…" value="' + esc(M.video_url || '') + '" aria-label="Video link"><button type="button" class="hk-btn ghost" data-l="hklink">Use link</button></div></section>' +
      '<section class="hk-panel"><div class="hk-ph"><h3>&gt; Missions</h3><small>' + d + ' of ' + n + ' done</small></div>' +
      '<ol class="hk-list">' + (list || '<li class="hk-none">No missions yet.</li>') + '</ol>' +
      '<div class="hk-btns"><button type="button" class="hk-btn" data-l="hkadd">+ Add Mission</button></div></section></div></div>';
    put(shell('hacker', 'The Hacker - Habillage', inner));
    document.querySelectorAll('.hacker textarea').forEach(autosize);
  }
  function hkStat(t) { var e = document.getElementById('hkstat'); if (e) e.textContent = t; }
  async function hkUpload(file) {
    if (!file || L.hk.busy) return;
    if (file.size > HK_MAX) { A.toast('That video is ' + (file.size / 1048576).toFixed(0) + ' MB. The limit is 50 MB. Compress it, or paste a link instead.', true); return; }
    L.hk.busy = true; hkStat('Uploading… please wait');
    var old = L.hk.meta.video_path, path = 'video-' + Date.now() + '.' + ((file.name.split('.').pop() || 'mp4').toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp4');
    try {
      var up = await sb.storage.from('hacker').upload(path, file, { contentType: file.type || 'video/mp4', upsert: false });
      if (up.error) throw up.error;
      A.must(await sb.from('hacker').update({ video_path: path, video_name: file.name, video_size: file.size, video_url: null, updated_at: new Date().toISOString() }).eq('id', 1));
      if (old) { try { await sb.storage.from('hacker').remove([old]); } catch (e) { console.error(e); } }
      await loadHacker(); A.toast('Video uploaded');
    } catch (e) { fail(e, 'Upload failed: ' + (e && e.message ? e.message : e)); }
    L.hk.busy = false; paintHacker();
  }
  async function hkRemove() {
    if (L.hk.busy || !window.confirm('Remove the video?')) return;
    L.hk.busy = true;
    try {
      var old = L.hk.meta.video_path;
      A.must(await sb.from('hacker').update({ video_path: null, video_name: null, video_size: null, video_url: null, updated_at: new Date().toISOString() }).eq('id', 1));
      if (old) { try { await sb.storage.from('hacker').remove([old]); } catch (e) { console.error(e); } }
      await loadHacker();
    } catch (e) { fail(e); }
    L.hk.busy = false; paintHacker();
  }
  async function hkLink() {
    var u = val('hklink').trim();
    if (!/^https?:\/\//i.test(u)) { A.toast('Paste a full link that starts with https://', true); return; }
    if (L.hk.busy) return; L.hk.busy = true;
    try {
      var old = L.hk.meta.video_path;
      A.must(await sb.from('hacker').update({ video_url: u, video_path: null, video_name: null, video_size: null, updated_at: new Date().toISOString() }).eq('id', 1));
      if (old) { try { await sb.storage.from('hacker').remove([old]); } catch (e) { console.error(e); } }
      await loadHacker(); A.toast('Link saved');
    } catch (e) { fail(e); }
    L.hk.busy = false; paintHacker();
  }
  async function hkField(el) {
    var x = hkItem(el.getAttribute('data-id')), k = el.getAttribute('data-hk'); if (!x) return;
    x[k] = el.value; var u = {}; u[k] = nval(el.value);
    hkStat('Saving…');
    try { A.must(await sb.from('hacker_missions').update(u).eq('id', x.id)); hkStat('Saved'); } catch (e) { hkStat('Not saved'); fail(e); }
  }
  async function hkDone(id, on) {
    var x = hkItem(id); if (!x) return; x.done = on;
    try { A.must(await sb.from('hacker_missions').update({ done: on }).eq('id', x.id)); } catch (e) { x.done = !on; fail(e); }
    paintHacker();
  }
  async function hkVis(on) {
    try { A.must(await sb.from('hacker').update({ visible: on, updated_at: new Date().toISOString() }).eq('id', 1)); L.hk.meta.visible = on; A.toast(on ? 'Visible to equipiers' : 'Hidden from equipiers'); }
    catch (e) { fail(e, 'Could not change it. Did you run script 23?'); }
    paintHacker();
  }
  function hkSync() { document.querySelectorAll('.hacker textarea[data-hk]').forEach(function (el) { var x = hkItem(el.getAttribute('data-id')); if (x) x[el.getAttribute('data-hk')] = el.value; }); }
  async function hkAdd() {
    if (L.hk.busy) return; L.hk.busy = true; hkSync();
    try {
      var r = A.must(await sb.from('hacker_missions').insert({ position: L.hk.items.length + 1 }).select('id,position,title,description,done').single());
      L.hk.items.push(r); paintHacker();
      var t = document.querySelector('.hacker [data-id="' + r.id + '"][data-hk=title]'); if (t) t.focus();
    } catch (e) { fail(e, 'Could not add: ' + (e && e.message ? e.message : e)); }
    L.hk.busy = false;
  }
  async function hkMove(id, dir) {
    var a = L.hk.items, x = hkItem(id); if (!x || L.hk.busy) return; hkSync();
    var k = a.indexOf(x), j = k + dir; if (j < 0 || j >= a.length) return;
    L.hk.busy = true; var t = a[k]; a[k] = a[j]; a[j] = t;
    try {
      await Promise.all(a.map(function (c, i) {
        if (c.position === i + 1) return null;
        return sb.from('hacker_missions').update({ position: i + 1 }).eq('id', c.id).then(function (r) { A.must(r); c.position = i + 1; });
      }));
    } catch (e) { fail(e); }
    L.hk.busy = false; paintHacker();
  }
  async function hkDel(id) {
    var x = hkItem(id); if (!x || L.hk.busy) return; hkSync();
    if ((x.title || x.description) && !window.confirm('Delete this mission?')) return;
    L.hk.busy = true;
    try {
      A.must(await sb.from('hacker_missions').delete().eq('id', x.id));
      L.hk.items = L.hk.items.filter(function (y) { return y !== x; });
      await Promise.all(L.hk.items.map(function (c, i) {
        if (c.position === i + 1) return null;
        return sb.from('hacker_missions').update({ position: i + 1 }).eq('id', c.id).then(function () { c.position = i + 1; });
      }));
    } catch (e) { fail(e); }
    L.hk.busy = false; paintHacker();
  }
  app.addEventListener('change', function (ev) {
    var t = ev.target; if (!t.matches) return;
    if (t.matches('.hacker textarea[data-hk]')) hkField(t);
    else if (t.id === 'hkfile') { var f = t.files && t.files[0]; t.value = ''; hkUpload(f); }
    else if (t.matches('input[data-l=hkdone]')) hkDone(t.getAttribute('data-v'), t.checked);
    else if (t.matches('input[data-l=hkvis]')) hkVis(t.checked);
  });
  app.addEventListener('input', function (ev) { if (ev.target.matches && ev.target.matches('.hacker textarea')) autosize(ev.target); });

  // ---------- Rounds: finish a round, keep its results (leaders only) ----------
  async function loadRounds() {
    var rs = A.must(await sb.from('game_rounds').select('id,name,closed_at').order('id', { ascending: false }));
    var res = rs.length ? A.must(await sb.from('game_round_results').select('round_id,equipier_id,name,grade,points,rank').order('rank')) : [];
    L.rd = { rounds: rs, results: res, ask: null, name: '' };
  }
  function paintRounds() {
    var D = L.rd, n = D.rounds.length + 1;
    var run = '<section class="lcard rdrun"><h2 class="lh2">Running now</h2><div class="rdnow">Round ' + n + '</div>' +
      '<p class="mut sm" style="margin:6px 0 12px">Finishing the round saves every equipier\'s points and rank below. Round ' + (n + 1) + ' then starts from zero. No award is deleted.</p>' +
      (D.ask === 'close'
        ? '<label class="lbl" for="rdname">Name for round ' + n + ' (optional)</label><input id="rdname" class="sm" data-l-input="rdname" value="' + esc(D.name) + '" placeholder="Round ' + n + '">' +
          '<div class="rdbtns"><button class="lcta" data-l="rdyes"' + (L.busy ? ' disabled' : '') + '>' + (L.busy ? 'Saving…' : 'Yes, finish round ' + n) + '</button><button class="sb" data-l="rdno">Cancel</button></div>'
        : '<button class="lcta" data-l="rdask">Finish round ' + n + ' and start round ' + (n + 1) + '</button>') + '</section>';
    var list = D.rounds.map(function (r, i) {
      var rows = D.results.filter(function (x) { return x.round_id === r.id; });
      var top = rows.filter(function (x) { return x.rank === 1; }).map(function (x) { return x.name; }).join(', ');
      var body = rows.map(function (x) { return '<tr><td class="rk">' + x.rank + '</td><td>' + esc(x.name) + '<span class="mut sm"> ' + esc(x.grade || '') + '</span></td><td class="pt">' + x.points + '</td></tr>'; }).join('');
      return '<details class="lcard rdc"' + (i === 0 ? ' open' : '') + '><summary><b>' + esc(r.name) + '</b><span class="mut sm">' + esc(A.fmtShort(String(r.closed_at).slice(0, 10))) + (top ? ' · 1st: ' + esc(top) : '') + '</span></summary>' +
        '<table class="rdt"><thead><tr><th>#</th><th>Equipier</th><th>Points</th></tr></thead><tbody>' + (body || '<tr><td colspan="3">No results.</td></tr>') + '</tbody></table>' +
        (i === 0 ? (D.ask === 'undo' ? '<div class="rdbtns"><button class="sb" data-l="rdundoyes">Yes, delete ' + esc(r.name) + ' and give its points back</button><button class="sb" data-l="rdno">Cancel</button></div>' : '<button class="linkbtn sm" data-l="rdundo" style="padding:0">Undo: delete this round</button>') : '') + '</details>';
    }).join('') || '<p class="empty" style="padding:8px 0">No finished rounds yet.</p>';
    put(shell('rounds', 'Rounds', '<div class="rdwrap">' + run + '<h2 class="lh2" style="margin-top:6px">Finished rounds</h2>' + list + '</div>'));
  }
  async function closeRound() {
    if (L.busy) return; L.busy = true; var nm = L.rd.name; paintRounds();
    try {
      A.must(await sb.rpc('close_round', { p_name: nm || null }));
      A.resetData(); A.toast('Round saved. A new round starts from zero.');
      L.rd.ask = null; L.rd.name = ''; await loadRounds();
    } catch (e) { fail(e, 'Could not finish the round. Did you run script 25? ' + (e && e.message ? e.message : '')); }
    L.busy = false; paintRounds();
  }
  async function undoRound() {
    if (L.busy || !L.rd.rounds.length) return; L.busy = true;
    try {
      A.must(await sb.from('game_rounds').delete().eq('id', L.rd.rounds[0].id));
      A.resetData(); A.toast('Round deleted. Its points are back in the running round.');
      L.rd.ask = null; await loadRounds();
    } catch (e) { fail(e); }
    L.busy = false; paintRounds();
  }

  // ---------- routing ----------
  var painters = { home: paintHome, give: paintGive, attendance: paintAtt, equipiers: paintEquipiers, equipier: paintEdit, rules: paintRules, chefs: paintChefs, chef: paintChef, plan: paintPlan, rounds: paintRounds, hacker: paintHacker, safety: paintSafety, emergency: paintEmergency };
  async function route(parts) {
    var p = parts[0] || 'home';
    closeCam(); clearTimeout(dateTimer); datePending = null;
    if (RO() && ['home', 'chefs', 'chef', 'plan'].indexOf(p) < 0) { p = 'home'; parts = []; }
    cur = { name: p, arg: parts[1] || null };
    if (!RO()) await loadBase();
    if (p === 'attendance') { await loadAtt(); }
    else if (p === 'equipiers') { await loadEquipiers(); }
    else if (p === 'equipier') { await loadEdit(parts[1]); }
    else if (p === 'home') { await loadHome(L.homeDate); }
    else if (p === 'rules') { /* data already loaded */ }
    else if (p === 'chefs') { await loadChefs(true); }
    else if (p === 'chef') { await loadChefs(); await loadChef(parts[1]); }
    else if (p === 'plan') { await loadPlan(); }
    else if (p === 'hacker') { await loadHacker(); }
    else if (p === 'rounds') { await loadRounds(); }
    else if (p === 'safety' || p === 'emergency') { await loadPrivate(); }
    else { cur.name = 'give'; await loadGive(); }
    (painters[cur.name] || paintHome)();
    if (cur.name !== 'give' || true) window.scrollTo(0, 0);
  }
  function reset() { L = fresh(); }

  // ---------- events ----------
  var dateTimer = null, datePending = null;  // dates wait 5 seconds after the last change, or until the field loses focus
  app.addEventListener('click', async function (ev) {
    var t = ev.target.closest('[data-l]'); if (!t) return;
    var act = t.getAttribute('data-l'), v = t.getAttribute('data-v'), id = Number(t.getAttribute('data-id'));
    if (RO() && ['chtab', 'hpdf', 'plpdf'].indexOf(act) < 0) return;   // sub-leader: read-only
    if (act === 'rule') { L.ruleId = Number(v); paintGive(); }
    else if (act === 'tog') { var k = Number(v); if (L.sel[k]) delete L.sel[k]; else L.sel[k] = true; paintGive(); }
    else if (act === 'rdask') { L.rd.ask = 'close'; paintRounds(); }
    else if (act === 'rdno') { L.rd.ask = null; paintRounds(); }
    else if (act === 'rdyes') closeRound();
    else if (act === 'rdundo') { L.rd.ask = 'undo'; paintRounds(); }
    else if (act === 'rdundoyes') undoRound();
    else if (act === 'prize') { togglePrize(t.checked); }
    else if (act === 'gsclear') { L.gq = ''; var gi = document.getElementById('gsearch'); if (gi) { gi.value = ''; gi.focus(); } giveFilterNow(); }
    else if (act === 'selall') {
      var all = giveVisible(), allOn = all.length && all.every(function (p) { return L.sel[p.id]; });
      all.forEach(function (p) { if (allOn) delete L.sel[p.id]; else L.sel[p.id] = true; });
      paintGive();
    }
    else if (act === 'give') doGive();
    else if (act === 'undo') doUndo(Number(v));
    else if (act === 'status') { var r = arow(id); r.status = r.status === v ? null : v; if (r.status !== 'present') r.late = false; paintAtt(); }
    else if (act === 'late') { var q = arow(id); q.late = !q.late; paintAtt(); }
    else if (act === 'saveatt') saveAtt();
    else if (act === 'grade') { L.grade = (L.grade === v && v !== 'all') ? 'all' : v; paintEquipiers(); }
    else if (act === 'saveeq') saveEquipier();
    else if (act === 'deact') toggleActive();
    else if (act === 'delask') { L.edit.delAsk = true; paintEdit(); }
    else if (act === 'delno') { L.edit.delAsk = false; paintEdit(); }
    else if (act === 'delyes') deleteEquipier();
    else if (act === 'rsw') { var rr = L.rules.find(function (x) { return x.id === id; }); if (rr) updRule(id, { active: !rr.active }); }
    else if (act === 'rpts') {
      var r2 = L.rules.find(function (x) { return x.id === id; });
      if (r2) { var np = Math.max(-50, Math.min(50, r2.points + Number(v))); if (np !== r2.points) updRule(id, { points: np }); }
    }
    else if (act === 'raddopen') { L.addRule = true; L.ruleErr = ''; paintRules(); var el = document.getElementById('r-name'); if (el) el.focus(); }
    else if (act === 'raddcancel') { L.addRule = false; L.ruleErr = ''; paintRules(); }
    else if (act === 'raddsave') addRule();
    else if (act === 'csv') downloadCsv();
    else if (act === 'print') window.print();
    else if (act === 'photo-cam') openCam();
    else if (act === 'photo-pick') { var c2 = document.getElementById('ph-pick'); if (c2) c2.click(); }
    else if (act === 'photo-del') removePhoto();
    else if (act === 'rdel') delRule(id);
    else if (act === 'htab') { L.home.tab = v; try { await loadChefAtt(); } catch (e) { fail(e); } paintHome(); }
    else if (act === 'hsaveall') homeSaveAll();
    else if (act === 'ptadd') ptAdd();
    else if (act === 'ptmv') ptMove(v, Number(t.getAttribute('data-dir')));
    else if (act === 'ptdel') ptDel(v);
    else if (act === 'ptshow') ptShow(v, t.getAttribute('data-f'));
    else if (act === 'ptrm') ptRm(v, t.getAttribute('data-f'));
    else if (act === 'plsave') plSaveAll();
    else if (act === 'plpdf') planPdf();
    else if (act === 'pladd') plAdd(v);
    else if (act === 'plmv') plMove(v, Number(t.getAttribute('data-dir')));
    else if (act === 'pldel') plDel(v);
    else if (act === 'hkup') { var hf = document.getElementById('hkfile'); if (hf) hf.click(); }
    else if (act === 'hkrm') hkRemove();
    else if (act === 'hklink') hkLink();
    else if (act === 'hkadd') hkAdd();
    else if (act === 'hkmv') hkMove(v, Number(t.getAttribute('data-dir')));
    else if (act === 'hkdel') hkDel(v);
    else if (act === 'hpdf') homePdf();
    else if (act === 'hradd') homeAddRow();
    else if (act === 'hrdel') homeDelRow(v);
    else if (act === 'hcopy') homeCopy();
    else if (act === 'hch') homeChef(t.getAttribute('data-id'), v);
    else if (act === 'chtab') { keepChefFields(); L.edit.tab = v; paintChef(); }
    else if (act === 'chmv') moveChef(t.getAttribute('data-id'), Number(v));
    else if (act === 'chleg') { keepChefFields(); L.edit.p.is_legion = !L.edit.p.is_legion; if (L.edit.p.is_legion) L.edit.tab = 'd'; paintChef(); }
    else if (act === 'savechef') saveChef();
    else if (act === 'chdelask') { keepChefFields(); L.edit.delAsk = true; paintChef(); }
    else if (act === 'chdelno') { L.edit.delAsk = false; paintChef(); }
    else if (act === 'chdelyes') deleteChef();
  });
  app.addEventListener('input', function (ev) {
    if (ev.target.matches && ev.target.matches('.ttable textarea')) autosize(ev.target);
    var t = ev.target, k = t.getAttribute && t.getAttribute('data-l-input'); if (!k) return;
    var id = Number(t.getAttribute('data-id'));
    if (k === 'rdname') { L.rd.name = t.value; return; }
    if (k === 'gsearch') { L.gq = t.value; giveFilterNow(); }
    else if (k === 'q') { L.q = t.value; var el = document.getElementById('elist'); if (el) el.innerHTML = elistHtml(); }
    else if (k === 'min') arow(id).min = t.value;
    else if (k === 'why') arow(id).why = t.value;
    else if (k === 'ex') arow(id).ex = t.value;
  });
  app.addEventListener('change', async function (ev) {
    var tg = ev.target, hk = tg.getAttribute && tg.getAttribute('data-hm');
    if (RO() && tg.id !== 'h-date') return;
    if (tg.getAttribute && tg.getAttribute('data-pt') && L.home) { ptField(tg); return; }
    if (hk && L.home) { homeField(hk, tg.getAttribute('data-id'), tg.value); return; }
    if ((tg.id === 'h-date' || tg.id === 'h-prep') && L.home) {
      // Typing a date fires a change for every digit. Wait until the person pauses,
      // and ignore half-typed years such as 0002 or 0202.
      var dv = tg.value, which = tg.id;
      clearTimeout(dateTimer); datePending = null;
      if (dv && (dv < '2020-01-01' || dv > '2100-12-31')) return;
      hsave('Waiting for you to finish the date…');
      datePending = async function () {
        datePending = null; clearTimeout(dateTimer);
        if (!L.home) return;
        if (which === 'h-date') {
          if (!dv || dv === L.home.date) return;
          try { await loadHome(dv); paintHome(); } catch (e) { fail(e, 'Could not load that date.'); }
        } else {
          var H = L.home;
          if ((dv || null) === (H.prep || null)) return;
          await hmTry(async function () { await ensureReunion(); A.must(await sb.from('reunions').update({ prep_date: dv || null }).eq('meeting_date', H.date)); H.prep = dv || null; await loadChefAtt(); });
          paintHome();
        }
      };
      dateTimer = setTimeout(datePending, 5000);
      return;
    }
    if (ev.target.id === 'ph-cam' || ev.target.id === 'ph-pick') { var f = ev.target.files && ev.target.files[0]; ev.target.value = ''; onPhotoFile(f); return; }
    var t = ev.target, k = t.getAttribute && t.getAttribute('data-l-input'); if (!k || !t.value) return;
    try {
      if (k === 'givedate') { L.giveDate = t.value; L.sel = {}; await loadGive(); paintGive(); }
      else if (k === 'attdate') { L.attDate = t.value; await loadAtt(); paintAtt(); }
    } catch (e) { fail(e, 'Could not load that date.'); }
  });

  app.addEventListener('focusout', function (ev) {
    var id = ev.target && ev.target.id;
    if ((id === 'h-date' || id === 'h-prep') && datePending) datePending();
  });

  A.leader = { route: route, reset: reset };
})();
