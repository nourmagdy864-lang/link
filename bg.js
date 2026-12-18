/* ============================================================
   links — animated background layer
   Lines fall from the top edge and converge on a bright node,
   a single stem drops from the node to the water, and the water
   carries the hot spot, the ripples and the red reflection.
   One canvas, drawn behind the app. No blur, no images.
   Every knob lives in SETTINGS.
   ============================================================ */
(function () {
  'use strict';
  var SETTINGS = {
    node:      { x: 0.50, y: 0.34 },  // where the lines converge, 0..1 of the viewport
    water:     0.82,                  // horizon line, 0..1 of the viewport
    strength:  1.00,                  // master opacity of the whole layer
    lines:     true,
    particles: true,
    surface:   true,
    fps:       30,
    reducedMotion: true               // draw one still frame when the user asked for less motion
  };

  var BASE = [8, 9, 10];
  var ACC  = [255, 106, 43];          // the app's own orange
  var HOT  = [255, 208, 186];         // hot core of the node and the stem
  var COOL = [126, 104, 98];          // the lines far from the node

  var cv = document.getElementById('bgfx');
  if (!cv || !cv.getContext) return;
  var ctx = cv.getContext('2d');
  var W = 0, H = 0, dpr = 1, t = 0, raf = 0, running = false;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = cv.clientWidth || window.innerWidth;
    H = cv.clientHeight || window.innerHeight;
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }

  function rgba(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  function mix(a, b, k) {
    return [Math.round(a[0] + (b[0] - a[0]) * k), Math.round(a[1] + (b[1] - a[1]) * k), Math.round(a[2] + (b[2] - a[2]) * k)];
  }
  function S(a) { return a * SETTINGS.strength; }

  function nx() { return SETTINGS.node.x * W; }
  function ny() { return SETTINGS.node.y * H; }
  function hy() { return SETTINGS.water * H; }

  /* ---------- the traces: verticals from the top edge that step inward ---------- */
  var TOPS = [0.155, 0.235, 0.315, 0.395, 0.605, 0.685, 0.765, 0.845];

  function tracePath(i) {
    var x0 = TOPS[i] * W;
    var k = Math.abs(i - 3.5) / 3.5;                 // 0 centre, 1 outer
    var breathe = Math.sin(t * 0.35 + i * 1.9);
    var yA = H * (0.10 + 0.20 * ((i * 3) % 5) / 4) + breathe * H * 0.005;    // the one step
    var xA = x0 + (nx() - x0) * (0.28 + 0.22 * k);
    return [[x0, -14], [x0, yA], [xA, yA], [xA, ny() - H * 0.062], [nx(), ny() - 3]];
  }
  function sidePath(s) {
    var y0 = H * (s > 0 ? 0.26 : 0.34);
    return [[nx() + s * 0.62 * W, y0], [nx() + s * 0.30 * W, y0], [nx() + s * 0.30 * W, ny() - 26], [nx() + s * 0.08 * W, ny() - 26], [nx() + s * 0.04 * W, ny() - 6]];
  }

  function roundPath(pts, r) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length - 1; i++) {
      var p0 = pts[i - 1], p1 = pts[i], p2 = pts[i + 1];
      var d1 = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1;
      var d2 = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) || 1;
      var rr = Math.min(r, d1 / 2, d2 / 2);
      var ax = p1[0] + (p0[0] - p1[0]) * (rr / d1), ay = p1[1] + (p0[1] - p1[1]) * (rr / d1);
      var bx = p1[0] + (p2[0] - p1[0]) * (rr / d2), by = p1[1] + (p2[1] - p1[1]) * (rr / d2);
      ctx.lineTo(ax, ay);
      ctx.quadraticCurveTo(p1[0], p1[1], bx, by);
    }
    var last = pts[pts.length - 1];
    ctx.lineTo(last[0], last[1]);
  }

  function drawTraces() {
    if (!SETTINGS.lines) return;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    var all = [];
    for (var i = 0; i < TOPS.length; i++) all.push({ p: tracePath(i), w: 0.75, near: 1 - Math.abs(i - 3.5) / 3.5 * 0.35 });
    for (var s = -1; s <= 1; s += 2) all.push({ p: sidePath(s), w: 0.55, near: 0.40 });

    for (var j = 0; j < all.length; j++) {
      var seg = all[j], pts = seg.p;
      var endY = pts[pts.length - 1][1];
      var g = ctx.createLinearGradient(0, 0, 0, endY);
      g.addColorStop(0, rgba(COOL, 0.22 * S(1)));
      g.addColorStop(0.62, rgba(mix(COOL, ACC, 0.45), 0.44 * S(1)));
      g.addColorStop(1, rgba(ACC, 0.88 * S(seg.near)));
      roundPath(pts, 16);
      ctx.strokeStyle = g;
      ctx.lineWidth = seg.w;
      ctx.stroke();


    }
  }

  /* ---------- the convergence point ---------- */
  function drawNode() {
    var cx = nx(), cy = ny();
    var pulse = 0.92 + 0.08 * Math.sin(t * 1.7);

    // a tight halo, nothing structural around the point
    var halo = ctx.createRadialGradient(cx, cy, 0, cx, cy, W * 0.30);
    halo.addColorStop(0, rgba(ACC, 0.13 * S(pulse)));
    halo.addColorStop(0.30, rgba(ACC, 0.045 * S(1)));
    halo.addColorStop(1, rgba(ACC, 0));
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, W, H);

    // the point itself: a pinhead of hot light
    var core = ctx.createRadialGradient(cx, cy, 0, cx, cy, W * 0.022);
    core.addColorStop(0, rgba(HOT, 0.98 * S(pulse)));
    core.addColorStop(0.30, rgba(ACC, 0.72 * S(1)));
    core.addColorStop(0.70, rgba(ACC, 0.18 * S(1)));
    core.addColorStop(1, rgba(ACC, 0));
    ctx.fillStyle = core;
    ctx.beginPath(); ctx.arc(cx, cy, W * 0.022, 0, 6.2832); ctx.fill();
  }

  /* ---------- the stem ---------- */
  /* On a wide screen the stem drops straight down the middle and runs in the
     gutter between the two card columns, which reads as part of the layout.
     A phone shows one card per row with no gutter, so there the stem would cut
     down the middle of every card. Narrow: the branch stops at the node, above
     the card list. Nothing decorative is drawn across a card. */
  function narrow() {
    return window.matchMedia ? window.matchMedia('(max-width:400px)').matches : false;
  }

  function drawStem() {
    if (narrow()) return;
    var x = nx(), y0 = ny() + H * 0.012, y1 = hy();
    var pulse = 0.9 + 0.1 * Math.sin(t * 1.9 + 1);

    ctx.save();
    var g = ctx.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, rgba(ACC, 0.22 * S(pulse)));
    g.addColorStop(0.6, rgba(ACC, 0.13 * S(1)));
    g.addColorStop(1, rgba(ACC, 0.26 * S(1)));
    ctx.strokeStyle = g;
    ctx.lineWidth = 6.5;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y1); ctx.stroke();

    var core = ctx.createLinearGradient(0, y0, 0, y1);
    core.addColorStop(0, rgba(HOT, 0.98 * S(1)));
    core.addColorStop(0.55, rgba([255, 176, 140], 0.95 * S(1)));
    core.addColorStop(1, rgba([255, 146, 104], 0.90 * S(1)));
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.moveTo(x - 1.05, y0);
    ctx.lineTo(x + 1.05, y0);
    ctx.lineTo(x + 0.55, y1);
    ctx.lineTo(x - 0.55, y1);
    ctx.closePath();
    ctx.fill();

    var beads = [0.30, 0.52, 0.70, 0.86];
    for (var i = 0; i < beads.length; i++) {
      var by = y0 + (y1 - y0) * beads[i];
      var r = 2.2 + 1.4 * Math.sin(t * 2.2 + i * 1.3);
      var bg = ctx.createRadialGradient(x, by, 0, x, by, r * 4);
      bg.addColorStop(0, rgba(HOT, 0.95 * S(1)));
      bg.addColorStop(0.35, rgba(ACC, 0.55 * S(1)));
      bg.addColorStop(1, rgba(ACC, 0));
      ctx.fillStyle = bg;
      ctx.beginPath(); ctx.arc(x, by, r * 4, 0, 6.2832); ctx.fill();
    }
    ctx.restore();
  }

  /* ---------- the water ---------- */
  function drawWater() {
    if (!SETTINGS.surface) return;
    var y = hy(), cx = nx();

    var g = ctx.createLinearGradient(0, y - H * 0.04, 0, H);
    g.addColorStop(0, rgba([13, 12, 13], 0.55 * S(1)));
    g.addColorStop(0.45, rgba([12, 10, 10], 0.80 * S(1)));
    g.addColorStop(1, rgba([10, 9, 9], 0.92 * S(1)));
    ctx.fillStyle = g;
    ctx.fillRect(0, y - H * 0.04, W, H - y + H * 0.04);

    for (var i = 0; i < 16; i++) {
      var ly = y + Math.pow(i / 16, 1.5) * (H - y);
      var wob = Math.sin(t * 0.8 + i * 0.7) * 3;
      ctx.strokeStyle = rgba([150, 140, 138], 0.035 * S(1) * (1 - i / 18));
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, ly + wob);
      ctx.lineTo(W, ly - wob);
      ctx.stroke();
    }

    for (var k = 0; k < 16; k++) {
      var f = k / 15;
      var ry2 = y + f * (H - y) * 0.92;
      var w = W * (0.115 - 0.055 * f) * (1 + 0.10 * Math.sin(t * 2.2 + k * 1.4));
      var off = Math.sin(t * 1.9 + k * 1.1) * (1.5 + k * 0.9);
      var a = Math.pow(1 - f, 1.5) * 0.58 * S(1);
      ctx.fillStyle = rgba([255, 92, 52], a);
      ctx.fillRect(cx - w / 2 + off, ry2, w, Math.max(1.2, H * 0.007));
    }

    for (var r = 0; r < 11; r++) {
      var ph = ((t * 0.30 + r / 11) % 1);
      var rx = W * (0.05 + 0.70 * ph);
      var ry = H * (0.004 + 0.017 * ph);
      var ra = Math.pow(1 - ph, 1.6) * 0.42 * S(1);
      ctx.strokeStyle = rgba([255, 138, 96], ra);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(cx, y + H * 0.006, rx, ry, 0, 0, 6.2832);
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(cx, y);
    ctx.scale(1, 0.26);
    var hs = ctx.createRadialGradient(0, 0, 0, 0, 0, W * 0.34);
    hs.addColorStop(0, rgba([255, 226, 206], 0.95 * S(1)));
    hs.addColorStop(0.18, rgba([255, 150, 100], 0.62 * S(1)));
    hs.addColorStop(0.55, rgba(ACC, 0.20 * S(1)));
    hs.addColorStop(1, rgba(ACC, 0));
    ctx.fillStyle = hs;
    ctx.beginPath(); ctx.arc(0, 0, W * 0.34, 0, 6.2832); ctx.fill();
    ctx.restore();
  }

  /* ---------- the falling specks ---------- */
  var dots = null;
  function makeDots() {
    dots = [];
    for (var i = 0; i < 155; i++) {
      var g = (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
      dots.push({
        dx: g * (0.10 + 0.26 * Math.random()),
        y: Math.random(),
        s: 0.6 + Math.random() * 1.9,
        v: 0.005 + Math.random() * 0.020,
        ph: Math.random() * 6.2832,
        hot: Math.random() < 0.18
      });
    }
  }

  function drawParticles() {
    if (!SETTINGS.particles) return;
    if (!dots) makeDots();
    var cx = nx(), limit = SETTINGS.water * 0.97;
    for (var i = 0; i < dots.length; i++) {
      var d = dots[i];
      var y = (d.y + t * d.v) % 1;
      if (y > limit) continue;
      var x = cx + d.dx * W + Math.sin(d.ph + t * 0.8) * 2.5;
      var tw = 0.55 + 0.45 * Math.sin(d.ph + t * 1.6);
      var a = (0.20 + 0.62 * (d.s / 2.4)) * tw * S(1);
      ctx.fillStyle = rgba(d.hot ? HOT : ACC, a);
      ctx.beginPath();
      ctx.arc(x, y * H, d.s, 0, 6.2832);
      ctx.fill();
      if (d.s > 1.8) {
        var gg = ctx.createRadialGradient(x, y * H, 0, x, y * H, d.s * 4);
        gg.addColorStop(0, rgba(ACC, a * 0.5));
        gg.addColorStop(1, rgba(ACC, 0));
        ctx.fillStyle = gg;
        ctx.beginPath(); ctx.arc(x, y * H, d.s * 4, 0, 6.2832); ctx.fill();
      }
    }
  }

  function draw() {
    ctx.fillStyle = 'rgb(' + BASE.join(',') + ')';
    ctx.fillRect(0, 0, W, H);
    drawWater();
    drawTraces();
    drawNode();
    drawStem();
    drawParticles();
  }

  var last = 0, acc = 0, step = 1000 / SETTINGS.fps;
  function loop(now) {
    if (!running) return;
    raf = requestAnimationFrame(loop);
    if (!last) last = now;
    acc += now - last; last = now;
    if (acc < step) return;
    acc = 0;
    t += 0.045;
    draw();
  }

  function start() {
    if (running) return;
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce && SETTINGS.reducedMotion) { draw(); return; }
    running = true; last = 0; raf = requestAnimationFrame(loop);
  }
  function stop() { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; }

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) stop(); else start();
  });
  window.addEventListener('resize', resize);
  resize();
  start();
})();
