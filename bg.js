/* ============================================================
   links — animated background layer
   One canvas, drawn behind the app. No blur, no images.
   Every knob lives in SETTINGS.
   ============================================================ */
(function () {
  'use strict';
  var SETTINGS = {
    node:      { x: 0.50, y: 0.295 }, // where the lines converge, 0..1 of the viewport
    strength:  0.42,                  // overall opacity of the whole layer over the near-black
    lines:     true,
    particles: true,
    water:     true,
    fps:       30,
    reducedMotion: true               // draw one still frame when the user asked for less motion
  };

  var BASE = [8, 9, 10];
  var ACC  = [255, 106, 43];
  var WARM = [143, 138, 135];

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

  /* the trace network: verticals from the top edge that step inward, plus two
     side feeders, all landing on the node */
  function paths() {
    var nx = SETTINGS.node.x * W, ny = SETTINGS.node.y * H, out = [];
    var top = [
      [0.12, 0.22, 1.00, 0.20], [0.24, 0.30, 0.80, 0.55],
      [0.38, 0.42, 0.70, 0.85], [0.62, 0.58, 0.70, 0.85],
      [0.76, 0.70, 0.80, 0.55], [0.88, 0.78, 1.00, 0.20]
    ];
    for (var i = 0; i < top.length; i++) {
      var sx = top[i][0] * W, st = top[i][1] * W, w = top[i][2], tint = top[i][3];
      var y1 = ny - 140 - 30 * Math.sin(i * 1.7 + t * 0.25);
      out.push({ p: [[sx, -10], [sx, y1], [st, y1], [st, ny - 34], [nx, ny - 34]], w: w, tint: tint });
    }
    for (var s = -1; s <= 1; s += 2) {
      var y0 = 0.30 * H + (s > 0 ? 0.06 * H : 0);
      out.push({ p: [[nx + s * 0.55 * W, y0], [nx + s * 0.26 * W, y0], [nx + s * 0.26 * W, ny - 14], [nx, ny - 14]], w: 0.8, tint: 0.45 });
    }
    for (var k = 0; k < 6; k++) {
      var yy = ny - 150 - k * 46;
      out.push({ p: [[nx - 30 - 8 * k, yy], [nx - 8, yy + 18]], w: 0.55, tint: 1.0 });
    }
    return out;
  }

  function drawBase() {
    ctx.fillStyle = 'rgb(' + BASE.join(',') + ')';
    ctx.fillRect(0, 0, W, H);
  }

  function drawWater() {
    if (!SETTINGS.water) return;
    var hor = 0.735, hy = hor * H;
    var g = ctx.createLinearGradient(0, hy - H * 0.10, 0, H);
    g.addColorStop(0, rgba(BASE, 0));
    g.addColorStop(0.35, rgba([12, 11, 12], 0.30 * SETTINGS.strength));
    g.addColorStop(1, rgba([15, 12, 11], 0.42 * SETTINGS.strength));
    ctx.fillStyle = g;
    ctx.fillRect(0, hy - H * 0.10, W, H - hy + H * 0.10);

    // broken reflection of the node on the water
    var nx = SETTINGS.node.x * W;
    for (var i = 0; i < 10; i++) {
      var y = hy + (i / 10) * (H - hy);
      var wob = Math.sin(i * 1.7 + t * 0.9) * (2 + i * 0.6);
      var a = Math.max(0, 0.055 * (1 - i / 10)) * SETTINGS.strength;
      var w = W * 0.07 * (1 - i / 16);
      ctx.fillStyle = rgba(ACC, a);
      ctx.fillRect(nx - w / 2 + wob, y, w, Math.max(1, H * 0.006));
    }
  }

  function drawLines() {
    if (!SETTINGS.lines) return;
    var P = paths(), nx = SETTINGS.node.x * W, ny = SETTINGS.node.y * H;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (var i = 0; i < P.length; i++) {
      var seg = P[i], p = seg.p;
      // grey high up, orange as it nears the node
      var near = Math.max(0, Math.min(1, (p[p.length - 1][1] - (ny - H * 0.30)) / (H * 0.30)));
      var c = [
        Math.round(WARM[0] * (1 - near) + ACC[0] * near),
        Math.round(WARM[1] * (1 - near) + ACC[1] * near),
        Math.round(WARM[2] * (1 - near) + ACC[2] * near)
      ];
      var fade = (0.28 + 0.72 * near) * SETTINGS.strength;
      ctx.beginPath();
      ctx.moveTo(p[0][0], p[0][1]);
      for (var j = 1; j < p.length; j++) ctx.lineTo(p[j][0], p[j][1]);
      ctx.strokeStyle = rgba(c, 0.055 * fade);
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.strokeStyle = rgba(c, 0.19 * fade);
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }
  }

  function drawNode() {
    var nx = SETTINGS.node.x * W, ny = SETTINGS.node.y * H;
    var pulse = 0.9 + 0.1 * Math.sin(t * 2);
    var halo = ctx.createRadialGradient(nx, ny, 0, nx, ny, W * 0.55);
    halo.addColorStop(0, rgba(ACC, 0.17 * SETTINGS.strength * pulse));
    halo.addColorStop(0.25, rgba(ACC, 0.055 * SETTINGS.strength));
    halo.addColorStop(1, rgba(ACC, 0));
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, W, H);
    var core = ctx.createRadialGradient(nx, ny, 0, nx, ny, W * 0.055);
    core.addColorStop(0, rgba([255, 226, 200], 0.60 * SETTINGS.strength * pulse));
    core.addColorStop(0.35, rgba(ACC, 0.30 * SETTINGS.strength));
    core.addColorStop(1, rgba(ACC, 0));
    ctx.fillStyle = core;
    ctx.fillRect(nx - W * 0.06, ny - W * 0.06, W * 0.12, W * 0.12);
  }

  var dots = null;
  function makeDots() {
    dots = [];
    for (var i = 0; i < 120; i++) {
      dots.push({
        x: Math.random(), y: Math.random(),
        s: 0.6 + Math.random() * 1.4,
        v: 0.004 + Math.random() * 0.014,
        ph: Math.random() * 6.28
      });
    }
  }

  function drawParticles() {
    if (!SETTINGS.particles) return;
    if (!dots) makeDots();
    for (var i = 0; i < dots.length; i++) {
      var d = dots[i];
      var y = (d.y - t * d.v) % 1; if (y < 0) y += 1;
      var x = (d.x + 0.012 * Math.sin(d.ph + t * 0.7)) % 1;
      ctx.fillStyle = rgba(ACC, (0.12 + 0.28 * (d.s / 2)) * SETTINGS.strength);
      ctx.beginPath();
      ctx.arc(x * W, y * H, d.s * 0.7, 0, 6.2832);
      ctx.fill();
    }
  }

  function draw() {
    drawBase();
    drawWater();
    drawLines();
    drawNode();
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
