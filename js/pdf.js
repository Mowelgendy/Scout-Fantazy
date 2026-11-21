/* Real PDF download (not the browser print window).
   The A4 sheet is built at a fixed size (794 x 1123 px = A4 at 96 dpi), cut into pages by hand,
   photographed page by page and saved as a PDF file. Because the size does not depend on the
   screen, the PDF is identical on a phone, a tablet and a computer.
   Libraries (copied into vendor/, loaded only when you press Export): html2canvas, jsPDF. */
(function () {
  'use strict';
  var PW = 794, PH = 1123, PT = 53, PB = 66, PX = 53;   // page, top / bottom / side margins in px (14 / 17.5 / 14 mm)

  function load(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = src; s.onload = res;
      s.onerror = function () { rej(new Error('Could not load ' + src)); }; document.head.appendChild(s);
    });
  }
  async function libs() {
    if (!window.html2canvas) await load('vendor/html2canvas.min.js');
    if (!(window.jspdf && window.jspdf.jsPDF)) await load('vendor/jspdf.umd.min.js');
  }
  function frame() { return new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(r); }); }); }
  function sec(head, bodies, cont, gap) {
    var d = document.createElement('div'); d.className = 'psec' + (cont ? ' pcont' : '');
    if (cont) d.style.marginTop = gap == null ? '3mm' : gap;
    if (head) d.appendChild(head.cloneNode(true));
    bodies.forEach(function (b) { d.appendChild(b); });
    return d;
  }
  function kids(n) { return [].slice.call(n.children); }

  // Cut the sheet into pieces that may sit on a page: headings stay with the first row after them.
  function atomsOf(pp) {
    var out = [], footer = '';
    kids(pp).forEach(function (c) {
      if (c.classList.contains('pfoot')) { footer = c.textContent; return; }
      if (!c.classList.contains('psec')) { out.push(c.cloneNode(true)); return; }
      var parts = kids(c), head = parts.shift();
      if (parts.length === 1 && parts[0].matches('table.ptable')) {            // timetable: one row per piece
        var t = parts[0], thead = t.querySelector('thead'), rows = kids(t.querySelector('tbody'));
        rows.forEach(function (r, i) {
          var nt = t.cloneNode(false); if (i === 0) nt.appendChild(thead.cloneNode(true)); var tb = document.createElement('tbody'); tb.appendChild(r.cloneNode(true)); nt.appendChild(tb);
          var ra = sec(i === 0 ? head : null, [nt], i > 0, '0'); ra._thead = thead; out.push(ra);
        });
      } else if (parts.length === 1 && parts[0].classList.contains('yg')) {      // grid of cards: one grid row (3 cards) per piece
        var cards = kids(parts[0]);
        for (var i = 0; i < cards.length; i += 3) {
          var g = parts[0].cloneNode(false); cards.slice(i, i + 3).forEach(function (x) { g.appendChild(x.cloneNode(true)); });
          out.push(sec(i === 0 ? head : null, [g], i > 0));
        }
      } else if (parts.length && parts.every(function (p) { return p.classList.contains('yst'); })) {   // cards (Sous Thème / Partie, Jeux, Moyen)
        parts.forEach(function (p, i) { out.push(sec(i === 0 ? head : null, [p.cloneNode(true)], i > 0)); });
      } else { out.push(c.cloneNode(true)); }
    });
    return { atoms: out, footer: footer };
  }
  // A card that is taller than a whole page is cut row by row.
  function splitBig(atom) {
    var yst = atom.querySelector('.yst'); if (!yst) return null;
    var rows = kids(yst).filter(function (r) { return r.classList.contains('yu'); }), hd = yst.querySelector('.ysth');
    if (rows.length < 2) return null;
    var head = atom.firstElementChild && !atom.firstElementChild.classList.contains('yst') ? atom.firstElementChild : null;
    return rows.map(function (r, i) {
      var n = yst.cloneNode(false); if (hd) n.appendChild(hd.cloneNode(true)); n.appendChild(r.cloneNode(true));
      n.style.breakInside = 'auto';
      return sec(i === 0 ? head : null, [n], i > 0);
    });
  }

  async function make(html, filename) {
    await libs();
    if (document.fonts && document.fonts.ready) { try { await document.fonts.ready; } catch (e) { /* ignore */ } }
    var stage = document.createElement('div');
    stage.id = 'pdfstage';
    stage.style.cssText = 'position:absolute;left:-10000px;top:0;width:' + PW + 'px;background:#fff;color:#1B1410;font-size:10.5pt';
    document.body.appendChild(stage);
    try {
      var src = document.createElement('div'); src.innerHTML = html; var pp = src.querySelector('.pp') || src;
      stage.appendChild(src); await frame();                       // lets the Arabic/English direction script run
      var cut = atomsOf(pp); stage.removeChild(src);
      var pages = [];
      function newPage() {
        var p = document.createElement('div');
        p.className = 'pp';
        p.style.cssText = 'width:' + PW + 'px;height:' + PH + 'px;box-sizing:border-box;padding:' + PT + 'px ' + PX + 'px ' + PB + 'px;background:#fff;position:relative;overflow:hidden;margin-bottom:20px';
        stage.appendChild(p); pages.push(p); return p;
      }
      var cur = newPage();
      function fits() { return cur.scrollHeight <= cur.clientHeight + 1; }
      function addHead(a) { var t = a._thead && a.querySelector('table'); if (t && !t.querySelector('thead')) t.insertBefore(a._thead.cloneNode(true), t.firstChild); }
      function place(a) {
        if (!cur.children.length) addHead(a);
        cur.appendChild(a);
        if (fits()) return;
        cur.removeChild(a);
        if (cur.children.length) { cur = newPage(); addHead(a); cur.appendChild(a); if (fits()) return; cur.removeChild(a); }
        var parts = splitBig(a);
        if (parts) { parts.forEach(place); return; }
        cur.appendChild(a);   // too tall and cannot be cut: keep it (clipped)
      }
      cut.atoms.forEach(place);
      await frame();
      pages.forEach(function (p, i) {
        var f = document.createElement('div');
        f.style.cssText = 'position:absolute;left:' + PX + 'px;right:' + PX + 'px;bottom:26px;display:flex;justify-content:space-between;font-size:8.5pt;color:#8A7A6C;border-top:1px solid #E5D9CC;padding-top:6px';
        var a = document.createElement('span'); a.textContent = cut.footer; var b = document.createElement('span'); b.textContent = (i + 1) + ' / ' + pages.length;
        f.appendChild(a); f.appendChild(b); p.appendChild(f);
      });
      await frame();
      // Phones fetch the Arabic font only when Arabic text first appears, so it may not be ready when the
      // pages are photographed. Load every weight on purpose, wait, then do one throw-away shot to warm it up.
      if (/[\u0600-\u06FF]/.test(stage.textContent) && document.fonts && document.fonts.load) {
        try {
          await Promise.all(['400', '600', '700'].map(function (w) { return document.fonts.load(w + ' 16px "Noto Sans Arabic"', 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي'); }));
          await document.fonts.ready;
        } catch (e) { /* ignore */ }
        await frame();
        try { await window.html2canvas(pages[0], { scale: 0.25, backgroundColor: '#ffffff', useCORS: true, logging: false, width: PW, height: PH, windowWidth: PW }); } catch (e) { /* ignore */ }
        await frame();
      }
      var pdf = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
      for (var i = 0; i < pages.length; i++) {
        var canvas = await window.html2canvas(pages[i], { scale: 2, backgroundColor: '#ffffff', useCORS: true, logging: false, width: PW, height: PH, windowWidth: PW });
        if (i > 0) pdf.addPage('a4', 'portrait');
        pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
      }
      pdf.save(filename);
      return pages.length;
    } finally { if (stage.parentNode) stage.parentNode.removeChild(stage); }
  }
  window.AFPDF = { make: make };
})();
