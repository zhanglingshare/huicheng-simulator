/* 惠城产业风洞 · 动态增强层（2026-12-29）
   不接管模型与数据，只负责：风场粒子、滚动进度、入场节奏、数字滚动、自动演示与联动反馈。 */
(function () {
  'use strict';
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var page = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function ready(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn);
    else fn();
  }
  function rAF(fn) { return window.requestAnimationFrame ? requestAnimationFrame(fn) : setTimeout(fn, 16); }

  /* ---------- 顶部滚动进度 ---------- */
  function initProgress() {
    var b = document.createElement('div'); b.id = 'hc-prog'; document.body.appendChild(b);
    var tick = false;
    function upd() {
      tick = false;
      var h = document.documentElement.scrollHeight - innerHeight;
      var p = h > 0 ? Math.max(0, Math.min(1, (window.pageYOffset || document.documentElement.scrollTop) / h)) : 0;
      b.style.width = (p * 100).toFixed(2) + '%';
    }
    window.addEventListener('scroll', function () { if (!tick) { tick = true; rAF(upd); } }, { passive: true });
    window.addEventListener('resize', upd, { passive: true });
    upd();
  }

  /* ---------- 全页风场：低透明度流线，代表东江风 / 产业风洞 ---------- */
  function initWind() {
    if (reduce) return;
    var c = document.createElement('canvas'); c.id = 'hc-fx'; document.body.appendChild(c);
    var ctx = c.getContext('2d'), W = 0, H = 0, DPR = Math.min(window.devicePixelRatio || 1, 1.5), parts = [];
    function resize() {
      W = window.innerWidth; H = window.innerHeight;
      c.width = Math.round(W * DPR); c.height = Math.round(H * DPR);
      c.style.width = W + 'px'; c.style.height = H + 'px';
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      var n = W < 700 ? 26 : (W < 1200 ? 44 : 68);
      parts = [];
      for (var i = 0; i < n; i++) {
        parts.push({
          x: Math.random() * (W + 260), y: Math.random() * H,
          len: 70 + Math.random() * 190, speed: .22 + Math.random() * .58,
          amp: 6 + Math.random() * 14, phase: Math.random() * 6.28,
          alpha: .045 + Math.random() * .095,
          hot: Math.random() < .2
        });
      }
    }
    function draw(t) {
      ctx.clearRect(0, 0, W, H);
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i];
        p.x += p.speed;
        if (p.x - p.len > W + 20) { p.x = -p.len - Math.random() * 100; p.y = Math.random() * H; }
        var yy = p.y + Math.sin(t * .00055 + p.phase) * p.amp;
        var x2 = p.x, x1 = p.x - p.len;
        var col = p.hot ? '255,150,90' : '88,211,255';
        var g = ctx.createLinearGradient(x1, yy, x2, yy);
        g.addColorStop(0, 'rgba(' + col + ',0)');
        g.addColorStop(.72, 'rgba(' + col + ',' + p.alpha.toFixed(3) + ')');
        g.addColorStop(1, 'rgba(' + col + ',0)');
        ctx.strokeStyle = g; ctx.lineWidth = p.hot ? 1.25 : 1;
        ctx.beginPath();
        ctx.moveTo(x1, yy + Math.sin(t * .0008 + p.phase) * 3);
        ctx.quadraticCurveTo((x1 + x2) / 2, yy + p.amp * .42, x2, yy);
        ctx.stroke();
      }
      rAF(draw);
    }
    resize();
    window.addEventListener('resize', resize, { passive: true });
    if (!window.matchMedia || !window.matchMedia('(prefers-reduced-motion: reduce)').matches) rAF(draw);
  }

  /* ---------- 入场 / 滚动显现 ---------- */
  var io = null;
  function ensureIO() {
    if (io || !window.IntersectionObserver) return io;
    io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('hc-in'); io.unobserve(en.target); }
      });
    }, { threshold: .12, rootMargin: '0px 0px -4% 0px' });
    return io;
  }
  function reveal(el, delay) {
    if (!el || el.classList.contains('hc-reveal')) return;
    el.classList.add('hc-reveal');
    if (delay != null) el.style.setProperty('--hc-d', delay + 'ms');
    var obs = ensureIO();
    if (obs) obs.observe(el); else el.classList.add('hc-in');
  }
  function revealAll(sel, step, base) {
    $$(sel).forEach(function (el, i) { reveal(el, (base || 0) + i * (step == null ? 70 : step)); });
  }
  function setupRevealBase() {
    revealAll('.sec-head, .method-head, .method-head, .cta-in, .compare-sec .sec-head, .evidence .wrap > .sec-head', 0, 0);
  }

  /* ---------- 数字滚动（保留符号、小数位与单位） ---------- */
  function animateTextNode(node, dur, delay) {
    var text = node.nodeValue, m = text.match(/^([^\d+-]*)([-+]?)(\d[\d,]*(?:\.\d+)?)(.*)$/);
    if (!m) return;
    var prefix = m[1], sign = m[2], numStr = m[3], suffix = m[4];
    var target = parseFloat(numStr.replace(/,/g, ''));
    if (!isFinite(target)) return;
    var dec = (numStr.split('.')[1] || '').length;
    var comma = numStr.indexOf(',') >= 0;
    var start = null, from = 0;
    function frame(ts) {
      if (!start) start = ts;
      var p = Math.min(1, (ts - start - (delay || 0)) / dur);
      if (p < 0) { rAF(frame); return; }
      var v = from + (target - from) * (1 - Math.pow(1 - p, 3));
      var out = dec ? v.toFixed(dec) : (comma ? Math.round(v).toLocaleString('en-US') : String(Math.round(v)));
      node.nodeValue = prefix + sign + out + suffix;
      if (p < 1) rAF(frame);
    }
    rAF(frame);
  }
  function animateNumbers(root, dur, delay) {
    if (!root) return;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null), nodes = [], n;
    while ((n = walker.nextNode())) { if (/\d/.test(n.nodeValue)) nodes.push(n); }
    nodes.forEach(function (node, i) { animateTextNode(node, dur || 900, (delay || 0) + i * 90); });
  }
  function countOnReveal(el, dur, delay) {
    if (!el) return;
    var done = false;
    var obs = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting && !done) { done = true; animateNumbers(el, dur || 1000, delay || 0); obs.unobserve(el); }
      });
    }, { threshold: .35 });
    obs.observe(el);
  }

  /* ---------- 跟随光斑 ---------- */
  function setupSpotlight() {
    $$('.life, .read-panel, .pcard, .dcard, .scale, .play, .lever, .str').forEach(function (el) {
      el.classList.add('hc-hover');
      el.addEventListener('pointermove', function (e) {
        var r = el.getBoundingClientRect();
        el.style.setProperty('--mx', ((e.clientX - r.left) / r.width * 100).toFixed(1) + '%');
        el.style.setProperty('--my', ((e.clientY - r.top) / r.height * 100).toFixed(1) + '%');
      });
    });
  }

  /* ---------- 通用自动轮播（首页三种问法 / 简报两种读法） ---------- */
  function setupAutoCycle(opts) {
    var btns = $$(opts.btnSel);
    if (btns.length < 2) return;
    var host = $(opts.hostSel) || btns[0].parentNode;
    var bar = document.createElement('div'); bar.className = 'hc-auto-bar'; bar.innerHTML = '<i></i>';
    if (opts.insertAfter) { opts.insertAfter.parentNode.insertBefore(bar, opts.insertAfter.nextSibling); }
    else { host.parentNode.insertBefore(bar, host.nextSibling); }
    var line = $('i', bar), timer = null, paused = false, period = opts.period || 5200;
    function restartBar() {
      line.style.animation = 'none'; void line.offsetWidth;
      line.style.animation = 'hcAuto ' + (period / 1000) + 's linear infinite';
      if (paused) line.style.animationPlayState = 'paused';
    }
    function tick() {
      if (paused) return;
      var cur = 0;
      btns.forEach(function (b, i) { if (b.classList.contains('on')) cur = i; });
      var nxt = (cur + 1) % btns.length;
      btns[nxt].click();
      restartBar();
    }
    function start() { stop(); restartBar(); timer = setInterval(tick, period); }
    function stop() { if (timer) { clearInterval(timer); timer = null; } }
    function pause() { paused = true; line.style.animationPlayState = 'paused'; }
    function resume() { paused = false; line.style.animationPlayState = 'running'; }
    host.addEventListener('mouseenter', pause);
    host.addEventListener('mouseleave', resume);
    host.addEventListener('focusin', pause);
    host.addEventListener('focusout', resume);
    btns.forEach(function (b) { b.addEventListener('click', function () { if (!paused) { restartBar(); } }); });
    start();
    if (opts.onChange) opts.onChange();
  }

  /* ---------- 首页 ---------- */
  function setupIndex() {
    ['.hero .kicker', '.hero h1', '.hero .sub', '.hero .actions', '.hero .voice', '.hero .stats'].forEach(function (s, i) {
      reveal($(s), 60 + i * 85);
    });
    revealAll('.hero .stats .stat', 90, 340);
    revealAll('.lives .sec-head, .readings .sec-head, .method-head, .tunnel .sec-head, .cta-in', 0, 0);
    revealAll('.life', 110, 60);
    revealAll('.read-panel', 130, 60);
    revealAll('.step', 95, 40);
    reveal($('.tunnel-box'), 150);
    reveal($('.obs .obs-head'), 50);
    reveal($('.obs .obs-login'), 120);
    reveal($('.foot-bar'), 0);

    countOnReveal($('.hero .stats'), 1200, 250);
    $$('.life .big').forEach(function (el) { countOnReveal(el, 1100, 120); });
    countOnReveal($('.read-panel .board'), 1000, 100);

    // 三种问法自动轮播
    var tabs = $$('#tabs button'), qBox = $('#quoteBox');
    if (tabs.length && qBox) {
      var lastKey = '', animating = false;
      function swap() {
        if (animating) return; animating = true;
        if (qBox.animate) qBox.animate([{ opacity: .25, transform: 'translateY(7px)' }, { opacity: 1, transform: 'none' }], { duration: 480, easing: 'cubic-bezier(.16,1,.3,1)' });
        setTimeout(function () { animating = false; }, 320);
      }
      var mo = new MutationObserver(function () {
        var k = ($('#qText') ? $('#qText').textContent : '') + '|' + ($('#qNote') ? $('#qNote').textContent : '');
        if (k !== lastKey) { lastKey = k; swap(); }
      });
      if ($('#qText')) mo.observe($('#qText'), { childList: true, characterData: true, subtree: true });
      if ($('#qNote')) mo.observe($('#qNote'), { childList: true, characterData: true, subtree: true });
      setupAutoCycle({ btnSel: '#tabs button', hostSel: '#tabs', period: 5400 });
    }
  }

  /* ---------- 简报 ---------- */
  function setupBriefing() {
    ['.hero-main .kicker', 'h1', '.subline', '.intro', '.hero-meta'].forEach(function (s, i) { reveal($(s), 60 + i * 80); });
    revealAll('.hero-main .row', 100, 320);
    reveal($('.hero-links'), 620);
    reveal($('.side .sh'), 160);
    revealAll('.side .signal', 150, 260);
    reveal($('.side .note'), 760);
    revealAll('.read .sec-head, .cost .sec-head, .gaps-sec .sec-head, .compare-sec .sec-head, .evidence .sec-head, .cta-in', 0, 0);
    reveal($('#switch'), 80);
    reveal($('.cost .scale'), 100);
    reveal($('.cost .delta'), 220);
    reveal($('.gaps-sec .gpanel'), 100);
    reveal($('.compare-sec .diff'), 80);
    reveal($('.compare-sec .diff-foot'), 220);
    reveal($('.evidence .datadetail'), 120);

    // 主数字滚动
    $$('.hero-main .row .metric .v').forEach(function (el) { countOnReveal(el, 1100, 260); });
    countOnReveal($('.cost .delta'), 1100, 100);

    // 两种读法自动轮播（悬停暂停，手动可切）
    setupAutoCycle({ btnSel: '#switch button', hostSel: '#switch', insertAfter: $('#switch'), period: 6200 });
  }

  /* ---------- 未来页 ---------- */
  function setupFuture() {
    var pauseAuto = function () {};
    ['.left .kicker', '.left h1', '.left .desc'].forEach(function (s, i) { reveal($(s), 50 + i * 80); });
    reveal($('.left .preset-row'), 180);
    reveal($('.left .run-row'), 260);
    revealAll('.left .path', 60, 300);
    reveal($('.viz .viz-top'), 120);
    reveal($('.chart-panel'), 220);
    revealAll('.left .guess, .left .hint', 80, 200);
    revealAll('.rich-sec .sec-head', 0, 0);
    revealAll('#leverList .lever', 80, 40);
    revealAll('#scenTable .str[data-key]', 70, 40);
    $$('#leverList .lever').forEach(function (el, i) { el.style.setProperty('--bd', (100 + i * 110) + 'ms'); });
    $$('#scenTable .str[data-key]').forEach(function (el, i) { el.style.setProperty('--bd', (80 + i * 90) + 'ms'); });

    // 当前达标概率滚动 + 轻弹
    var hit = $('#hitBig');
    if (hit) {
      var last = parseFloat(hit.textContent), animating = false;
      function animateHit(to) {
        var from = isFinite(last) ? last : 0;
        last = to; animating = true;
        var t0 = null, dur = 680;
        function step(ts) {
          if (!t0) t0 = ts;
          var p = Math.min(1, (ts - t0) / dur), e = 1 - Math.pow(1 - p, 3);
          hit.textContent = (from + (to - from) * e).toFixed(1);
          if (p < 1) rAF(step); else { hit.textContent = to.toFixed(1); animating = false; }
        }
        rAF(step);
      }
      var mo = new MutationObserver(function () {
        if (animating) return;
        var v = parseFloat(hit.textContent);
        if (isFinite(v) && Math.abs(v - last) > .05) {
          animateHit(v);
          var box = $('.hitbox .big'); if (box) { box.classList.remove('hc-bump'); void box.offsetWidth; box.classList.add('hc-bump'); }
          $$('.quart .q').forEach(function (q) { q.classList.remove('hc-bump'); void q.offsetWidth; q.classList.add('hc-bump'); });
        }
      });
      mo.observe(hit, { childList: true, characterData: true, subtree: true });
    }

    // 自动推演：依次套用打法，让人一眼看到“同一座城，不同选择”的差别
    var presets = $('#presets');
    if (presets && window.RICH_PRESETS && typeof window.applyVals === 'function') {
      var btn = document.createElement('button'); btn.id = 'hc-auto'; btn.className = 'hc-auto-btn'; btn.type = 'button'; btn.textContent = '▶ 自动推演';
      presets.appendChild(btn);
      var seq = ['invest', 'service', 'all', 'base', 'low', 'bet'], idx = 0, autoTimer = null, autoOn = false;
      function stopAuto() {
        if (!autoOn) return; autoOn = false;
        if (autoTimer) { clearInterval(autoTimer); autoTimer = null; }
        btn.classList.remove('on'); btn.textContent = '▶ 自动推演';
      }
      function stepAuto() {
        var key = seq[idx % seq.length]; idx++;
        var p = window.RICH_PRESETS[key];
        if (p) window.applyVals(p.vals, {});
      }
      function startAuto() {
        if (autoOn) return; autoOn = true; idx = 0;
        btn.classList.add('on'); btn.textContent = '■ 停止推演';
        stepAuto();
        autoTimer = setInterval(stepAuto, 2800);
      }
      btn.addEventListener('click', function () { if (autoOn) stopAuto(); else startAuto(); });
      $$('#presets button[data-preset]').forEach(function (b) { b.addEventListener('click', stopAuto); });
      $$('.path input[type="range"]').forEach(function (inp) { inp.addEventListener('input', stopAuto); });
      ['runBtn', 'resetBtn', 'saveBtn', 'shareBtn'].forEach(function (id) {
        var el = document.getElementById(id); if (el) el.addEventListener('click', stopAuto);
      });
      pauseAuto = stopAuto;
    }
  }

  ready(function () {
    initProgress();
    initWind();
    setupRevealBase();
    if (reduce) return;
    setupSpotlight();
    if (page === 'index.html' || page === '') setupIndex();
    else if (page === 'briefing.html') setupBriefing();
    else if (page === 'future.html') {
      window.addEventListener('load', function () {
        // 等内联脚本把 levers / scenTable / stats4 渲染出来
        setTimeout(setupFuture, 120);
      });
    }
  });
})();
