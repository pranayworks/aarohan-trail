// Look and feel helpers shared by the rider and captain apps: Day / Night / Sunlight, and small celebrations.
(function () {
  'use strict';
  var KEY = 'aarohan_look';
  function get() { try { var v = localStorage.getItem(KEY); return v === 'night' || v === 'sun' ? v : 'day'; } catch (_) { return 'day'; } }
  function set(v) {
    try { if (v === 'day') localStorage.removeItem(KEY); else localStorage.setItem(KEY, v); } catch (_) {}
    if (v === 'night' || v === 'sun') document.documentElement.setAttribute('data-theme', v); else document.documentElement.removeAttribute('data-theme');
    try { var m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute('content', v === 'night' ? '#0E1114' : '#E9EBEE'); } catch (_) {}
  }
  // A settings block with three big buttons. Returns html; call bind(root) after inserting it.
  function html() {
    var cur = get();
    var b = function (k, label, sub) { return '<button class="chip' + (cur === k ? ' on' : '') + '" data-look="' + k + '" style="flex:1;min-height:56px;display:flex;flex-direction:column;align-items:center;justify-content:center"><b>' + label + '</b><span class="tiny dim">' + sub + '</span></button>'; };
    return '<div class="section-title">Screen look</div><div class="hstack gap8" id="look-row">' + b('day', 'Day', 'Normal') + b('night', 'Night', 'Easy on eyes') + b('sun', 'Sunlight', 'Very clear') + '</div>';
  }
  function bind(root) {
    var row = root.querySelector('#look-row'); if (!row) return;
    row.addEventListener('click', function (e) {
      var t = e.target.closest('[data-look]'); if (!t) return;
      set(t.getAttribute('data-look'));
      row.querySelectorAll('[data-look]').forEach(function (x) { x.classList.toggle('on', x === t); });
    });
  }
  // Light confetti. Skipped in low-data mode. `n` pieces.
  function confetti(n) {
    if (document.documentElement.hasAttribute('data-lowdata')) return;
    var box = document.createElement('div'); box.className = 'confetti';
    var cols = ['#1FA971', '#F2A900', '#2F7DE1', '#E5484D', '#8E5CF7'];
    for (var i = 0; i < (n || 28); i++) { var p = document.createElement('b'); p.style.left = Math.random() * 100 + '%'; p.style.background = cols[i % cols.length]; p.style.animationDelay = Math.random() * 0.6 + 's'; p.style.animationDuration = 1.8 + Math.random() * 1.4 + 's'; box.appendChild(p); }
    document.body.appendChild(box); setTimeout(function () { if (box.parentNode) box.parentNode.removeChild(box); }, 4200);
  }
  // Counts finished trips on this phone and the days in a row used. Returns { n, streak, milestone }.
  function noteTrip() {
    var n = 0, streak = 1, last = '', today = new Date().toISOString().slice(0, 10);
    try {
      n = (Number(localStorage.getItem('aarohan_done_n')) || 0) + 1; localStorage.setItem('aarohan_done_n', String(n));
      last = localStorage.getItem('aarohan_done_day') || ''; streak = Number(localStorage.getItem('aarohan_streak')) || 0;
      if (last !== today) { var y = new Date(Date.now() - 86400000).toISOString().slice(0, 10); streak = last === y ? streak + 1 : 1; localStorage.setItem('aarohan_done_day', today); localStorage.setItem('aarohan_streak', String(streak)); }
    } catch (_) {}
    return { n: n, streak: Math.max(1, streak), milestone: n === 1 || n % 10 === 0 || n === 5 };
  }
  // A colour and an animal made from the trip id, the same on both phones. Rider and captain compare them at pickup.
  var COLS = [['Green', '#1FA971'], ['Blue', '#2F7DE1'], ['Orange', '#F2A900'], ['Red', '#E5484D'], ['Purple', '#8E5CF7'], ['Pink', '#E0489B']];
  var ANIM = [['Lion', '\uD83E\uDD81'], ['Elephant', '\uD83D\uDC18'], ['Zebra', '\uD83E\uDD93'], ['Hippo', '\uD83E\uDD9B'], ['Giraffe', '\uD83E\uDD92'], ['Monkey', '\uD83D\uDC12'], ['Eagle', '\uD83E\uDD85'], ['Crocodile', '\uD83D\uDC0A']];
  function matchCode(id) {
    var h = 0, s = String(id || ''); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    var c = COLS[h % COLS.length], a = ANIM[Math.floor(h / 7) % ANIM.length];
    return { color: c[1], name: c[0] + ' ' + a[0], emoji: a[1] };
  }
  window.aarohanLook = { get: get, set: set, html: html, bind: bind, confetti: confetti, noteTrip: noteTrip, matchCode: matchCode };
})();
