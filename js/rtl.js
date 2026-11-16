/* Arabic / English text direction.
   Every text field and every piece of text that contains Arabic letters gets dir="auto":
   the browser then writes and aligns it right-to-left for Arabic and left-to-right for
   English, line by line, with no setting to change. */
(function () {
  'use strict';
  var AR = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;
  var SKIP = { date: 1, time: 1, number: 1, file: 1, checkbox: 1, radio: 1, range: 1, color: 1, password: 1, hidden: 1, submit: 1, button: 1 };
  var TEXTY = 'h1,h2,h3,h4,p,b,strong,span,div,td,th,li,label,a,small,button';
  function fixField(el) { if (!el.hasAttribute('dir') && !SKIP[(el.type || '').toLowerCase()]) el.setAttribute('dir', 'auto'); }
  function fixText(el) {
    if (el.hasAttribute('dir') || el.children.length) return;
    var t = el.textContent; if (t && AR.test(t)) el.setAttribute('dir', 'auto');
  }
  function fix(root) {
    if (!root || root.nodeType !== 1) return;
    if (root.matches('input,textarea')) fixField(root);
    root.querySelectorAll('input,textarea').forEach(fixField);
    if (root.matches(TEXTY)) fixText(root);
    root.querySelectorAll(TEXTY).forEach(fixText);
  }
  var pending = false, queue = [];
  function flush() { pending = false; var q = queue; queue = []; q.forEach(fix); }
  new MutationObserver(function (ms) {
    ms.forEach(function (m) {
      m.addedNodes.forEach(function (n) { if (n.nodeType === 1) queue.push(n); else if (n.parentElement) queue.push(n.parentElement); });
      if (m.type === 'characterData' && m.target.parentElement) queue.push(m.target.parentElement);
    });
    if (queue.length && !pending) { pending = true; requestAnimationFrame(flush); }
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  document.addEventListener('DOMContentLoaded', function () { fix(document.body); });
})();
