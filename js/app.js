// Ardents Fantazy: equipier side (phase 4).
// Plain JavaScript, no build step. Reads from Supabase; security is enforced
// by the database (Row Level Security), not by this file.
(function () {
  'use strict';

  var C = window.CONFIG;
  var sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_KEY);
  var app = document.getElementById('app');

  var GRADES = ['6ème primaire', '1ère préparatoire', '2ème préparatoire'];
  var PALETTE = [['#FF7900', '#1A1411'], ['#1A1411', '#FFFFFF'], ['#A63628', '#FFFFFF'], ['#F2C28C', '#1A1411']];

  var S = {
    userId: null, leader: false, sub: false, unk: false, hide: false, roundNo: 1,
    board: null,            // leaderboard rows
    profiles: {},           // equipier_profiles by id
    att: {},                // attendance_summary by equipier id
    dates: [],              // round dates, newest first
    rounds: {},             // date -> { equipier_id: points }
    mode: 'round', date: null, grade: 'all',
    loginMode: 'equipier', loginErr: '',
    photoUrls: {}           // photo_path -> signed url
  };

  // ---------- helpers ----------
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function initials(name) {
    var w = String(name || '?').trim().split(/\s+/);
    var t = w.length > 1 ? w[0][0] + w[1][0] : w[0].slice(0, 2);
    return t.toUpperCase();
  }
  function photoUrl(e) { return (e && e.photo_path && S.photoUrls[e.photo_path]) || null; }
  // Photos are in a private bucket: ask for short-lived signed links (6 hours).
  async function signPhotos(paths) {
    var need = paths.filter(function (p, i) { return p && !S.photoUrls[p] && paths.indexOf(p) === i; });
    if (!need.length) return;
    try {
      var res = await sb.storage.from('photos').createSignedUrls(need, 21600);
      (res.data || []).forEach(function (x) { if (x.signedUrl) S.photoUrls[x.path] = x.signedUrl; });
    } catch (e) { console.error(e); }
  }
  function avatar(e, size, font, big) {
    var c = PALETTE[(e.id || 0) % PALETTE.length];
    var url = photoUrl(e);
    var st = 'width:' + size + 'px;height:' + size + 'px;background:' + c[0] + ';color:' + c[1] + ';font-size:' + font + 'px';
    return '<div class="av' + (big ? ' big' : '') + '" style="' + st + '">' +
      (url ? '<img src="' + esc(url) + '" alt="">' : esc(initials(e.name))) + '</div>';
  }
  function parseDay(iso) { var p = iso.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function todayIso() { return new Date().toLocaleDateString('en-CA'); }
  function fmtShort(iso) {
    return new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).format(parseDay(iso));
  }
  function fmtLong(iso) {
    return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(parseDay(iso));
  }
  // Competition ranking: equal points share a rank (1, 2, 2, 4 ...).
  function rankList(items) {
    items.sort(function (a, b) { return b.pts - a.pts || a.name.localeCompare(b.name); });
    items.forEach(function (it) {
      it.rank = items.findIndex(function (x) { return x.pts === it.pts; }) + 1;
    });
    return items;
  }
  function must(res) { if (res.error) throw res.error; return res.data; }
  var toastTimer = null;
  function toast(msg, isErr) {
    var t = document.getElementById('toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = msg; t.className = isErr ? 'err' : ''; t.style.display = 'block';
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.style.display = 'none'; }, 3200);
  }
  // Forget cached public data so ranking, profiles and counts reload after a change.
  function resetData() { S.board = null; S.profiles = {}; S.att = {}; S.rounds = {}; S.dates = []; }

  // ---------- data ----------
  async function loadCore() {
    if (S.board) return;
    var r = await Promise.all([
      sb.from('leaderboard').select('id,name,photo_path,grade,total'),
      sb.from('equipier_profiles').select('id,name,photo_path,birth_date,age,school,grade,phone,bio'),
      sb.from('attendance_summary').select('equipier_id,present,late,absent_excused,absent_unexcused'),
      sb.from('round_dates').select('awarded_on').order('awarded_on', { ascending: false }),
      sb.from('round_offsets').select('equipier_id,pts'),
      sb.from('game_rounds').select('id')
    ]);
    S.board = must(r[0]);
    // Finished rounds are saved separately: the board shows only the points of the running round.
    var off = {}; ((r[4] && r[4].data) || []).forEach(function (o) { off[o.equipier_id] = o.pts; });
    S.board.forEach(function (b) { b.total = b.total - (off[b.id] || 0); });
    S.roundNo = ((r[5] && r[5].data) || []).length + 1;
    must(r[1]).forEach(function (p) { S.profiles[p.id] = p; });
    must(r[2]).forEach(function (a) { S.att[a.equipier_id] = a; });
    S.dates = must(r[3]).map(function (d) { return d.awarded_on; });
    if (!S.date || S.dates.indexOf(S.date) < 0) S.date = S.dates[0] || null;
    await signPhotos(S.board.map(function (b) { return b.photo_path; }));
  }
  async function loadRound(date) {
    if (!date || S.rounds[date]) return;
    var rows = must(await sb.from('round_points').select('equipier_id,points').eq('awarded_on', date));
    var m = {};
    rows.forEach(function (x) { m[x.equipier_id] = x.points; });
    S.rounds[date] = m;
  }
  function overallItems() {
    return S.board.map(function (b) { return { id: b.id, name: b.name, photo_path: b.photo_path, grade: b.grade, pts: b.total }; });
  }
  function roundItems(date) {
    var m = S.rounds[date] || {};
    return S.board.map(function (b) { return { id: b.id, name: b.name, photo_path: b.photo_path, grade: b.grade, pts: m[b.id] || 0 }; });
  }

  // ---------- shared pieces ----------
  var ICON = {
    cup: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4zM7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3"/></svg>',
    people: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M21.5 20a6.5 6.5 0 0 0-4-6"/></svg>',
    gear: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="2" fill="currentColor"/><circle cx="15" cy="12" r="2" fill="currentColor"/><circle cx="8" cy="18" r="2" fill="currentColor"/></svg>',
    chef: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
    skull: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3c-4.4 0-8 3.2-8 7.5 0 2.4 1.1 4.1 2.8 5.2V19a1 1 0 0 0 1 1h8.4a1 1 0 0 0 1-1v-3.3c1.7-1.1 2.8-2.8 2.8-5.2C20 6.2 16.4 3 12 3z"/><circle cx="9" cy="11" r="1.6"/><circle cx="15" cy="11" r="1.6"/><path d="M10.5 16v2M13.5 16v2"/></svg>',
    back: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1A1411" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>'
  };
  function outBtn() {
    return '<button class="out" data-act="logout" aria-label="Sign out"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M16 8l4 4-4 4M20 12H9"/></svg></button>';
  }
  function header(sub) {
    return '<div class="top"><img class="logo" src="assets/ardents.jpg" alt="Ardents Toujours logo">' +
      '<div class="t"><b>Ardents Fantazy</b><span>' + esc(sub) + '</span></div>' +
      '<img class="heart" src="assets/hearts.svg" alt="À Coeurs Vaillants logo">' + outBtn() + '</div>';
  }
  function nav(active) {
    function a(href, key, icon, label) {
      return '<a href="' + href + '"' + (active === key ? ' aria-current="page"' : '') + '>' + icon + label + '</a>';
    }
    return '<nav class="nav">' + a('#/ranking', 'ranking', ICON.cup, 'Ranking') +
      a('#/equipiers', 'equipiers', ICON.people, 'Equipiers') + a('#/chefs', 'chefs', ICON.chef, 'Chef') +
      (S.unk ? '<a class="unk" href="#/unknown"' + (active === 'unknown' ? ' aria-current="page"' : '') + '>' + ICON.skull + 'UNKNOWN</a>' : '') +
      (S.leader ? a('#/leader', 'leader', ICON.gear, 'Leader') : '') + '</nav>';
  }
  function errorView(msg) {
    app.innerHTML = '<div class="login"><div class="hero"><img src="assets/ardents.jpg" alt="Ardents Toujours logo"></div>' +
      '<div class="panel"><h1>Oops</h1><p>' + esc(msg) + '</p>' +
      '<button class="cta" data-act="retry">Try again</button></div></div>';
  }

  // ---------- views ----------
  function renderLogin() {
    var leader = S.loginMode === 'leader';
    app.innerHTML =
      '<div class="login"><div class="hero"><img src="assets/ardents.jpg" alt="Ardents Toujours Gais logo"></div>' +
      '<div class="panel"><div><h1>Ardents Fantazy</h1><p>Points, rankings and progress for the whole group.</p></div>' +
      '<div class="seg"><button data-act="loginmode" data-v="equipier" aria-pressed="' + !leader + '">Equipier</button>' +
      '<button data-act="loginmode" data-v="leader" aria-pressed="' + leader + '">Leader</button></div>' +
      '<form id="loginform" novalidate>' +
      (leader ? '<div class="field"><label for="email">Leaders email</label><input id="email" name="email" type="email" autocomplete="username" placeholder="name@example.com"></div>' : '') +
      '<div class="field"><label for="pw">Group password</label><input id="pw" name="pw" type="password" autocomplete="current-password" placeholder="Enter the password"></div>' +
      '<p class="err" role="alert">' + esc(S.loginErr) + '</p>' +
      '<button class="cta" type="submit">' + (leader ? 'Open the dashboard' : 'See the ranking') + '</button></form>' +
      '<p style="text-align:center;font-size:13px">' + (leader ? 'One shared login for all leaders.' : 'Ask your leader for the group password.') + '</p>' +
      '<div class="foot"><img src="assets/hearts.svg" alt="À Coeurs Vaillants logo"><span>À Coeurs Vaillants, rien d\'impossible</span></div></div></div>';
  }

  async function renderRanking() {
    await loadCore();
    var isRound = S.leader && S.mode === 'round';   // equipiers only see the overall ranking
    if (isRound) await loadRound(S.date);
    var items = rankList(isRound ? roundItems(S.date) : overallItems());
    var top = items.slice(0, 3), rest = items.slice(3);
    if (S.hide) { rest = items.slice(); top = []; }   // prize week: no podium for equipiers
    // Equipiers only see the podium; everyone else is listed A to Z with no rank or points.
    if (!S.leader) rest = rest.slice().sort(function (a, b) { return a.name.localeCompare(b.name); });
    var order = [1, 0, 2].filter(function (i) { return top[i]; });
    var podium = order.map(function (i) {
      var e = top[i], cls = e.rank === 1 ? 'r1' : e.rank === 2 ? 'r2' : 'r3', big = e.rank === 1;
      return '<a class="pod" href="#/equipier/' + e.id + '">' + avatar(e, big ? 84 : 64, big ? 30 : 24, true) +
        '<span class="nm">' + esc(e.name) + '</span><span class="pts">' + e.pts + ' pts</span>' +
        '<div class="pillar ' + cls + '">' + e.rank + '</div></a>';
    }).join('');
    var rows = rest.map(function (e) {
      return '<a class="row" href="#/equipier/' + e.id + '">' + (S.leader ? '<span class="rk">' + e.rank + '</span>' : '') + avatar(e, 40, 16) +
        '<div class="nm"><b>' + esc(e.name) + '</b><span>' + esc(e.grade) + '</span></div>' + (S.leader ? '<span class="pt">' + e.pts + '</span>' : '') + '</a>';
    }).join('');
    var dateBar;
    if (isRound) {
      if (S.dates.length) {
        dateBar = '<label class="datesel"><span style="position:absolute;left:-9999px">Round date</span><select data-act="date">' +
          S.dates.map(function (d) {
            return '<option value="' + d + '"' + (d === S.date ? ' selected' : '') + '>' + (d === todayIso() ? 'Today · ' : '') + esc(fmtShort(d)) + '</option>';
          }).join('') + '</select></label>';
      } else dateBar = '<span class="sub">No rounds yet</span>';
    } else dateBar = '<span class="sub">' + (S.roundNo > 1 ? 'All points of round ' + S.roundNo : 'All points since the start') + '</span>';
    app.innerHTML = header('Scout points league' + (S.roundNo > 1 ? ' · Round ' + S.roundNo : '')) +
      (S.leader ? '<div class="chips"><button class="chip" data-act="mode" data-v="round" aria-pressed="' + isRound + '">Round of the day</button>' +
      '<button class="chip" data-act="mode" data-v="overall" aria-pressed="' + !isRound + '">Overall</button></div>' : '') +
      '<div class="bar">' + dateBar + '<span class="count">' + items.length + ' equipiers</span></div>' +
      '<div class="cols">' + (S.hide ? '<div class="prizebox"><b>PRIZE WEEK</b><span>The podium and the points are hidden until the results.</span></div>' : (items.length ? '<div class="podium">' + podium + '</div>' : '')) +
      '<div class="sheet">' + (rows || (items.length ? '' : '<p class="empty">No equipiers yet.</p>')) + '</div></div>' + nav('ranking');
  }

  async function renderChefs() {
    var rows = must(await sb.from('chef_directory').select('id,name,role,phone,photo_path,is_legion,sort_order'));
    rows.sort(function (a, b) { return (b.is_legion - a.is_legion) || (a.sort_order - b.sort_order) || a.name.localeCompare(b.name); });
    await signPhotos(rows.map(function (c) { return c.photo_path; }));
    var cards = rows.map(function (c, i) {
      var tel = c.phone ? String(c.phone).replace(/[^\d+]/g, '') : '';
      return '<div class="dircard' + (c.is_legion ? ' legion' : '') + '">' + avatar({ id: i + 1, name: c.name, photo_path: c.photo_path }, 64, 24) +
        '<div class="chtxt">' + (c.is_legion ? '<span class="legbadge">Chef du Légion</span>' : '') + '<b>' + esc(c.name) + '</b>' +
        (c.role ? '<span class="chrole">' + esc(c.role) + '</span>' : '') +
        (c.phone ? '<a href="tel:' + esc(tel) + '">' + esc(c.phone) + '</a>' : '') + '</div></div>';
    }).join('');
    app.innerHTML = header('Chefs') + '<div class="bar"><span class="sub">Our chefs</span><span class="count">' + rows.length + '</span></div>' +
      '<div class="sheet" style="margin-top:12px"><div class="dirlist">' + (cards || '<p class="empty">No chefs to show yet.</p>') + '</div></div>' + nav('chefs');
  }
  async function renderUnknown() {
    var m = must(await sb.from('hacker').select('video_path,video_url,visible').eq('id', 1));
    var M = (m && m[0]) || {};
    if (!M.visible) { S.unk = false; return renderRanking(); }
    var it = must(await sb.from('hacker_missions').select('id,position,title,description,done').order('position'));
    var src = null;
    if (M.video_path) { var u = await sb.storage.from('hacker').createSignedUrl(M.video_path, 21600); src = u && u.data ? u.data.signedUrl : null; }
    var yt = M.video_url && String(M.video_url).match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([\w-]{11})/);
    var scr = src ? '<video controls playsinline preload="metadata" src="' + esc(src) + '"></video>'
      : yt ? '<iframe src="https://www.youtube.com/embed/' + yt[1] + '" title="Video" allow="fullscreen; picture-in-picture" allowfullscreen></iframe>'
      : M.video_url ? '<video controls playsinline preload="metadata" src="' + esc(M.video_url) + '"></video>' : '';
    var list = (it || []).map(function (x, i) {
      return '<li class="um' + (x.done ? ' done' : '') + '"><div class="un"><span>MISSION ' + String(i + 1).padStart(2, '0') + '</span>' + (x.done ? '<span class="ust">&#10003; DONE</span>' : '') + '</div>' +
        (x.title ? '<h3>' + esc(x.title) + '</h3>' : '') + (x.description ? '<p>' + esc(x.description) + '</p>' : '') + '</li>';
    }).join('');
    app.innerHTML = '<div class="unkpage"><div class="ubar"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3c-4.4 0-8 3.2-8 7.5 0 2.4 1.1 4.1 2.8 5.2V19a1 1 0 0 0 1 1h8.4a1 1 0 0 0 1-1v-3.3c1.7-1.1 2.8-2.8 2.8-5.2C20 6.2 16.4 3 12 3z"/><circle cx="9" cy="11" r="1.6"/><circle cx="15" cy="11" r="1.6"/></svg><b>UNKNOWN</b>' + outBtn().replace('class="out"', 'class="out uout"') + '</div>' +
      '<div class="uin"><div><div class="upr">&gt; incoming transmission...</div><h1>UNKNOWN<i></i></h1></div>' +
      (scr ? '<div class="uscr">' + scr + '</div>' : '') +
      (list ? '<div class="usec">&gt; Missions</div><ol class="uml">' + list + '</ol>' : (scr ? '' : '<p class="upr">&gt; no transmission yet.</p>')) +
      '</div></div>' + nav('unknown');
    var up = app.querySelector('.unkpage'); if (up && !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) { up.classList.add('gl'); setTimeout(function () { up.classList.remove('gl'); }, 1000); }
  }
  async function renderEquipiers() {
    await loadCore();
    var list = S.board.filter(function (b) { return S.grade === 'all' || b.grade === S.grade; })
      .slice().sort(function (a, b) { return a.name.localeCompare(b.name); });
    var chips = ['all'].concat(GRADES).map(function (g) {
      return '<button class="gchip" data-act="grade" data-v="' + esc(g) + '" aria-pressed="' + (S.grade === g) + '">' + (g === 'all' ? 'All' : esc(g)) + '</button>';
    }).join('');
    var rows = list.map(function (e) {
      return '<a class="row" href="#/equipier/' + e.id + '">' + avatar(e, 40, 16) +
        '<div class="nm"><b>' + esc(e.name) + '</b><span>' + esc(e.grade) + '</span></div>' + (S.leader ? '<span class="pt">' + e.total + '</span>' : '') + '</a>';
    }).join('');
    app.innerHTML = header('Equipiers') + '<div class="gradebar">' + chips + '</div>' +
      '<div class="bar"><span class="sub">Tap a name to see the profile</span><span class="count">' + list.length + ' shown</span></div>' +
      '<div class="sheet list2" style="margin-top:12px">' + (rows || '<p class="empty">Nobody here.</p>') +
      '<div class="span2" style="text-align:center"><button class="linkbtn" data-act="logout">Sign out</button></div></div>' + nav('equipiers');
  }

  async function renderProfile(id) {
    await loadCore();
    var p = S.profiles[id], b = S.board.find(function (x) { return String(x.id) === String(id); });
    if (!p || !b) { app.innerHTML = header('Profile') + '<p class="empty">Equipier not found.</p>' + nav('equipiers'); return; }
    var overall = rankList(overallItems()).find(function (x) { return x.id === b.id; });
    var roundHtml = '';
    if (S.leader && S.dates[0]) {
      await loadRound(S.dates[0]);
      var r = rankList(roundItems(S.dates[0])).find(function (x) { return x.id === b.id; });
      roundHtml = '<div class="stat"><span>Latest round</span><b>' + r.pts + ' pts</b>' + (S.leader ? '<i>Rank ' + r.rank + ' of ' + S.board.length + '</i>' : '') + '</div>';
    }
    var logHtml = '';
    if (!S.hide) {
      var lg = [];
      try { var lr = await sb.from('equipier_points_log').select('id,awarded_on,points,reason,created_at').eq('equipier_id', b.id).order('created_at', { ascending: false }).limit(60); lg = (lr && lr.data) || []; } catch (e) { lg = []; }
      logHtml = '<div class="card"><h2>Points history</h2>' + (lg.length ? '<div class="plog">' + lg.map(function (x) {
        return '<div class="pl"><span class="pld">' + esc(fmtShort(x.awarded_on)) + '</span><span class="plr">' + esc(x.reason) + '</span><b class="plp' + (x.points < 0 ? ' neg' : '') + '">' + (x.points > 0 ? '+' : x.points < 0 ? '−' : '') + Math.abs(x.points) + '</b></div>';
      }).join('') + '</div>' : '<p class="empty" style="padding:8px 0">No points yet.</p>') + '</div>';
    }
    var a = S.att[b.id] || { present: 0, late: 0, absent_excused: 0, absent_unexcused: 0 };
    var kv = [];
    if (p.birth_date) kv.push(['Birthday', fmtLong(p.birth_date)]);
    if (p.school) kv.push(['School', p.school]);
    if (p.phone) kv.push(['Phone', p.phone]);
    app.innerHTML =
      '<div class="phead"><a class="back" href="#/ranking">' + ICON.back + 'Ranking</a>' + outBtn() + '</div>' +
      '<div class="pgrid"><div class="pcol">' +
      '<div class="pmain">' + avatar(b, 104, 40, true).replace('class="av big"', 'class="av big" aria-hidden="true"') +
      '<h1>' + esc(b.name) + '</h1><span class="meta">' + esc(b.grade) + (p.age != null ? ' · ' + p.age + ' years old' : '') + '</span></div>' +
      (S.hide ? '' : '<div class="stats"><div class="stat"><span>Overall</span><b>' + b.total + ' pts</b>' + (S.leader ? '<i>Rank ' + overall.rank + ' of ' + S.board.length + '</i>' : '') + '</div>' + roundHtml + '</div>') +
      '</div><div class="pcol">' +
      logHtml + '<div class="card"><h2>Attendance</h2><div class="att">' +
      '<div><b>' + a.present + '</b><span>Present</span></div><div><b>' + a.late + '</b><span>Late</span></div>' +
      '<div><b>' + a.absent_excused + '</b><span>Excused</span></div><div><b>' + a.absent_unexcused + '</b><span>Absent</span></div></div></div>' +
      (kv.length || p.bio ? '<div class="card kv" style="padding:4px 16px">' +
        kv.map(function (x) { return '<div><span>' + x[0] + '</span><b>' + esc(x[1]) + '</b></div>'; }).join('') +
        (p.bio ? '<div style="flex-direction:column;gap:4px"><span>About</span><span style="color:inherit;line-height:1.45">' + esc(p.bio) + '</span></div>' : '') + '</div>' : '') +
      '</div></div><div class="spacer"></div>' + (S.leader ? '<div class="note"><img src="assets/hearts.svg" alt="">Parent phones, allergies and medicine are for leaders only.</div>' : '') + nav('equipiers');
  }

  // ---------- routing ----------
  async function route() {
    try {
      var s = await sb.auth.getSession();
      var session = s.data && s.data.session;
      if (!session) { S.userId = null; S.board = null; return renderLogin(); }
      if (S.userId !== session.user.id) {
        S.userId = session.user.id;
        var r = await sb.rpc('is_leader');
        S.leader = r.data === true;
        S.sub = false;
        if (!S.leader) { var r2 = await sb.rpc('is_subleader'); S.sub = r2.data === true; }
      }
      if (!S.sub) { try { var ps = await sb.from('app_settings').select('hide_podium').eq('id', 1); S.hide = !S.leader && !!(ps.data && ps.data[0] && ps.data[0].hide_podium === true); } catch (e) { S.hide = false; } }
      if (!S.sub) { try { var hv = await sb.from('hacker').select('visible').eq('id', 1); S.unk = !!(hv.data && hv.data[0] && hv.data[0].visible === true); } catch (e) { S.unk = false; } }
      var h = location.hash.replace(/^#\/?/, '').split('/');
      if (S.sub) {   // sub-leaders only ever see the leader pages they were given
        if (h[0] !== 'leader') { location.hash = '#/leader'; return; }
        await window.AF.leader.route(h.slice(1)); window.scrollTo(0, 0); return;
      }
      if (h[0] === 'unknown' && S.unk) await renderUnknown();
      else if (h[0] === 'equipiers') await renderEquipiers();
      else if (h[0] === 'chefs') await renderChefs();
      else if (h[0] === 'equipier' && h[1]) await renderProfile(h[1]);
      else if (h[0] === 'leader' && S.leader && window.AF.leader) await window.AF.leader.route(h.slice(1));
      else await renderRanking();
      window.scrollTo(0, 0);
    } catch (err) {
      console.error(err);
      errorView('We could not load the data. Check your connection and try again.');
    }
  }

  // ---------- events ----------
  app.addEventListener('click', async function (ev) {
    var t = ev.target.closest('[data-act]');
    if (!t) return;
    var act = t.getAttribute('data-act'), v = t.getAttribute('data-v');
    if (act === 'loginmode') { S.loginMode = v; S.loginErr = ''; renderLogin(); }
    else if (act === 'mode') { S.mode = v; route(); }
    else if (act === 'grade') { S.grade = v; route(); }
    else if (act === 'retry') { S.board = null; route(); }
    else if (act === 'logout') {
      try { await sb.auth.signOut({ scope: 'local' }); } catch (e) { console.error(e); }
      try { Object.keys(localStorage).filter(function (k) { return /^sb-.*-auth-token/.test(k); }).forEach(function (k) { localStorage.removeItem(k); }); } catch (e) {}
      S.userId = null; S.board = null; S.leader = false; S.sub = false; S.unk = false; S.hide = false; S.profiles = {}; S.att = {}; S.rounds = {}; S.photoUrls = {};
      try { if (window.AF.leader) window.AF.leader.reset(); } catch (e) {}
      location.hash = '#/ranking'; route();
    }
  });
  app.addEventListener('change', function (ev) {
    if (ev.target.getAttribute && ev.target.getAttribute('data-act') === 'date') { S.date = ev.target.value; route(); }
  });
  app.addEventListener('submit', async function (ev) {
    if (ev.target.id !== 'loginform') return;
    ev.preventDefault();
    var f = ev.target, btn = f.querySelector('button[type=submit]');
    var leader = S.loginMode === 'leader';
    var email = leader ? f.elements.email.value.trim() : C.EQUIPIER_EMAIL;
    var password = f.elements.pw.value;
    if (!password || (leader && !email)) { S.loginErr = 'Please fill in every field.'; renderLogin(); return; }
    btn.disabled = true; btn.textContent = 'Signing in…';
    try {
      var res = await sb.auth.signInWithPassword({ email: email, password: password });
      if (res.error) {
        S.loginErr = /invalid/i.test(res.error.message) ? 'Wrong password. Try again.' : 'Could not sign in. Check your connection.';
        return renderLogin();
      }
      if (leader) {
        var r = await sb.rpc('is_leader');
        if (r.data !== true) {
          var r2 = await sb.rpc('is_subleader');
          if (r2.data !== true) { await sb.auth.signOut(); S.loginErr = 'This is not a leaders account.'; return renderLogin(); }
        }
      }
      S.loginErr = ''; S.userId = null; S.board = null;
      location.hash = leader ? '#/leader' : '#/ranking';
      route();
    } catch (e) {
      S.loginErr = 'Could not sign in. Check your connection.'; renderLogin();
    }
  });
  window.addEventListener('hashchange', route);

  window.AF = {
    sb: sb, S: S, app: app, esc: esc, avatar: avatar, initials: initials, fmtShort: fmtShort, fmtLong: fmtLong,
    todayIso: todayIso, GRADES: GRADES, must: must, signPhotos: signPhotos, photoUrl: photoUrl, outBtn: outBtn, toast: toast, resetData: resetData, leader: null
  };
  // Start after every script (including leader.js) has loaded.
  document.addEventListener('DOMContentLoaded', route);
})();
