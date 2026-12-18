/* link — QR templates.
   Ten designed looks for the same code. Everything that keeps a code scannable is fixed here,
   not left to a template: a 4 module quiet zone in the ground colour, modules drawn at no less
   than 84% of the cell, and a logo only at error correction H. */
(function () {
  'use strict';

  const ACCENT = '#FF6A2B';

  // dot: how a module is drawn. eye: how the three finders are drawn.
  // ground/ink/accent: colours. glow: the orange light behind dark grounds.
  // frame: none | line | card. caption: the host under the code. logo: the chain mark, EC H.
  const T = [
    { id: 'print', name: 'ورق أبيض', ground: '#FFFFFF', ink: '#08090A', accent: '#08090A',
      dot: 'square', eye: 'square', frame: 'none', caption: false, logo: false, inkOnLight: true },
    { id: 'paper', name: 'ورق دافي', ground: '#F5F0E8', ink: '#14110E', accent: '#14110E',
      dot: 'rounded', eye: 'rounded', frame: 'none', caption: false, logo: false, inkOnLight: true },
    { id: 'night', name: 'ليل', ground: '#08090A', ink: '#F4F5F6', accent: '#F4F5F6',
      dot: 'square', eye: 'square', frame: 'line', caption: true, logo: false },
    { id: 'ember', name: 'جمر', ground: '#08090A', ink: '#FFFFFF', accent: ACCENT,
      dot: 'dot', eye: 'ring', frame: 'none', caption: true, logo: false, glow: true },
    { id: 'chain', name: 'سلسلة', ground: '#08090A', ink: ACCENT, accent: ACCENT,
      dot: 'rounded', eye: 'leaf', frame: 'line', caption: true, logo: true, glow: true },
    { id: 'grid', name: 'شبكة', ground: '#111214', ink: '#F4F5F6', accent: ACCENT,
      dot: 'rounded', eye: 'rounded', frame: 'line', caption: false, logo: false },
    { id: 'bars', name: 'أعمدة', ground: '#FFFFFF', ink: '#08090A', accent: '#08090A',
      dot: 'dash', eye: 'square', frame: 'none', caption: false, logo: false, inkOnLight: true },
    { id: 'ring', name: 'حلقة', ground: '#0B0C0E', ink: '#F4F5F6', accent: ACCENT,
      dot: 'dot', eye: 'ring', frame: 'none', caption: false, logo: false, glow: true },
    { id: 'card', name: 'بطاقة', ground: '#0F1012', ink: '#08090A', accent: '#08090A',
      dot: 'rounded', eye: 'rounded', frame: 'card', caption: true, logo: false },
    { id: 'stamp', name: 'ختم', ground: '#0B0C0E', ink: ACCENT, accent: '#F4F5F6',
      dot: 'square', eye: 'square', frame: 'line', caption: true, logo: false }
  ];

  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // the same shape as corners(), without opening a new path, so several shapes can share one fill
  function cornersPath(ctx, x, y, w, h, r) {
    const [tl, tr, br, bl] = r;
    ctx.moveTo(x + tl, y);
    ctx.lineTo(x + w - tr, y);
    if (tr) ctx.arcTo(x + w, y, x + w, y + tr, tr); else ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + h - br);
    if (br) ctx.arcTo(x + w, y + h, x + w - br, y + h, br); else ctx.lineTo(x + w, y + h);
    ctx.lineTo(x + bl, y + h);
    if (bl) ctx.arcTo(x, y + h, x, y + h - bl, bl); else ctx.lineTo(x, y + h);
    ctx.lineTo(x, y + tl);
    if (tl) ctx.arcTo(x, y, x + tl, y, tl); else ctx.lineTo(x, y);
    ctx.closePath();
  }

  // a rectangle path with a radius per corner: [tl, tr, br, bl]
  function corners(ctx, x, y, w, h, r) {
    const [tl, tr, br, bl] = r;
    ctx.beginPath();
    ctx.moveTo(x + tl, y);
    ctx.lineTo(x + w - tr, y);
    if (tr) ctx.arcTo(x + w, y, x + w, y + tr, tr); else ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + h - br);
    if (br) ctx.arcTo(x + w, y + h, x + w - br, y + h, br); else ctx.lineTo(x + w, y + h);
    ctx.lineTo(x + bl, y + h);
    if (bl) ctx.arcTo(x, y + h, x, y + h - bl, bl); else ctx.lineTo(x, y + h);
    ctx.lineTo(x, y + tl);
    if (tl) ctx.arcTo(x, y, x + tl, y, tl); else ctx.lineTo(x, y);
    ctx.closePath();
  }

  function drawDot(ctx, x, y, cell, kind) {
    if (kind === 'rounded') { roundRect(ctx, x, y, cell, cell, cell * 0.22); ctx.fill(); return; }
    if (kind === 'dot') {
      ctx.beginPath();
      ctx.arc(x + cell / 2, y + cell / 2, cell * 0.54, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    if (kind === 'dash') {
      roundRect(ctx, x, y + cell * 0.08, cell, cell * 0.84, cell * 0.42);
      ctx.fill();
      return;
    }
    ctx.fillRect(x, y, cell, cell);
  }

  // one finder. The square 7x7 silhouette is kept at every scan line - that is what a reader
  // locks on to - and the styles differ in the outer corner radius and the shape of the 3x3
  // centre. A finder drawn as a circle or a thin ring is prettier and scans worse, so it is not
  // offered.
  function drawEye(ctx, x, y, cell, kind, ink, accent) {
    const s = cell * 7;
    const ring = cell;
    const mid = cell * 2;
    const centre = cell * 3;
    const col = accent || ink;
    ctx.fillStyle = col;
    ctx.strokeStyle = col;

    if (kind === 'square') {
      ctx.fillRect(x, y, s, ring);
      ctx.fillRect(x, y + s - ring, s, ring);
      ctx.fillRect(x, y, ring, s);
      ctx.fillRect(x + s - ring, y, ring, s);
      ctx.fillRect(x + mid, y + mid, centre, centre);
      return;
    }

    const r = kind === 'leaf' ? s * 0.22 : s * 0.26;
    const radii = kind === 'leaf' ? [r, 0, r, 0] : [r, r, r, r];

    ctx.beginPath();
    cornersPath(ctx, x, y, s, s, radii);
    ctx.moveTo(x + ring, y + ring);
    ctx.lineTo(x + ring, y + s - ring);
    ctx.lineTo(x + s - ring, y + s - ring);
    ctx.lineTo(x + s - ring, y + ring);
    ctx.closePath();
    ctx.fill('evenodd');

    if (kind === 'ring') {
      ctx.beginPath();
      ctx.arc(x + s / 2, y + s / 2, centre / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      roundRect(ctx, x + mid, y + mid, centre, centre, centre * 0.18);
      ctx.fill();
    }
  }

  // the chain mark, drawn from the same numbers as icon.svg: two stadiums in a 512 box, each
  // cut where it passes under the other. The cuts are erased on a scratch canvas so they never
  // bite the link that is supposed to be in front.
  function cutAt(o, x, y, ang) {
    o.save();
    o.translate(x, y);
    o.rotate((ang * Math.PI) / 180);
    o.globalCompositeOperation = 'destination-out';
    o.lineWidth = 44;
    o.strokeStyle = '#000';
    o.beginPath();
    o.moveTo(-42, 0);
    o.lineTo(42, 0);
    o.stroke();
    o.restore();
  }

  function drawMark(ctx, cx, cy, box, ink) {
    const S = Math.ceil(box * 2);
    const off = document.createElement('canvas');
    off.width = S;
    off.height = S;
    const o = off.getContext('2d');
    const k = (box * 0.94) / 271;                 // the mark itself is 271 units tall
    o.setTransform(k, 0, 0, k, S / 2 - 264 * k, S / 2 - 255.5 * k);
    o.lineCap = 'butt';
    o.strokeStyle = ink;
    o.lineWidth = 32;
    roundRect(o, 227, 227, 90, 148, 45); o.stroke();   // bottom link
    cutAt(o, 317, 237.6, 40.1);                        // it passes under here
    roundRect(o, 211, 136, 90, 148, 45); o.stroke();   // top link
    cutAt(o, 227, 273.4, 220.1);                       // it passes under here
    ctx.drawImage(off, cx - S / 2, cy - S / 2, S, S);
  }

  function model(text, ec) {
    const qr = qrcode(0, ec || 'M');
    qr.addData(text, 'Byte');
    qr.make();
    return qr;
  }

  // draw one code into a canvas. width is in css px; the canvas is scaled by dpr.
  function draw(canvas, text, tpl, width, opts) {
    opts = opts || {};
    const t = typeof tpl === 'string' ? (T.find(x => x.id === tpl) || T[0]) : (tpl || T[0]);
    const dpr = opts.dpr || Math.min(3, Math.max(2, window.devicePixelRatio || 1));
    const ec = t.logo ? 'H' : 'M';
    const qr = model(text, ec);
    const n = qr.getModuleCount();
    const quiet = 4;
    const cardPad = t.frame === 'card' ? 3 : 0;
    // a frame is drawn outside the quiet zone, never inside it
    const margin = t.frame === 'line' ? 2 : 0;
    const total = n + quiet * 2 + cardPad * 2 + margin * 2;
    const capH = opts.caption === false ? 0 : (t.caption ? Math.round(width * 0.13) : 0);

    const W = Math.round(width * dpr);
    const cell = Math.floor(W / total);
    const code = cell * total;
    const H = code + Math.round(capH * dpr);
    canvas.width = code;
    canvas.height = H;
    canvas.style.width = (code / dpr) + 'px';
    canvas.style.height = (H / dpr) + 'px';
    const ctx = canvas.getContext('2d');

    // ground
    ctx.fillStyle = t.ground;
    ctx.fillRect(0, 0, code, H);
    if (t.glow) {
      const g = ctx.createRadialGradient(code / 2, code * 0.42, code * 0.05, code / 2, code * 0.42, code * 0.72);
      g.addColorStop(0, 'rgba(255,106,43,0.16)');
      g.addColorStop(1, 'rgba(255,106,43,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, code, code);
    }

    // a light card behind the code for the print-on-dark templates
    const ox = (margin + cardPad + quiet) * cell;
    const oy = (margin + cardPad + quiet) * cell;
    if (t.frame === 'card') {
      const pad = cardPad * cell;
      ctx.save();
      ctx.fillStyle = '#FFFFFF';
      roundRect(ctx, pad, pad, code - pad * 2, code - pad * 2, cell * 1.6);
      ctx.fill();
      ctx.restore();
    }

    const light = t.frame === 'card';
    const ink = light ? '#08090A' : t.ink;
    const accent = light ? '#08090A' : (t.accent || t.ink);

    // modules, finders left out
    const inEye = (r, c) => (r < 8 && c < 8) || (r < 8 && c >= n - 8) || (r >= n - 8 && c < 8);
    ctx.fillStyle = ink;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (!qr.isDark(r, c) || inEye(r, c)) continue;
        drawDot(ctx, ox + c * cell, oy + r * cell, cell, t.dot);
      }
    }

    // the three finders
    drawEye(ctx, ox, oy, cell, t.eye, ink, accent);
    drawEye(ctx, ox + (n - 7) * cell, oy, cell, t.eye, ink, accent);
    drawEye(ctx, ox, oy + (n - 7) * cell, cell, t.eye, ink, accent);

    // the logo, only at EC H
    if (t.logo) {
      const m = cell * 7.2;
      const mcx = code / 2, mcy = code / 2;
      ctx.save();
      ctx.fillStyle = light ? '#FFFFFF' : t.ground;
      roundRect(ctx, mcx - m / 2, mcy - m / 2, m, m, m * 0.24);
      ctx.fill();
      drawMark(ctx, mcx, mcy, m * 1.02, accent);
      ctx.restore();
    }

    // frame
    if (t.frame === 'line') {
      const inset = cell * 0.6;
      ctx.strokeStyle = 'rgba(255,106,43,0.55)';
      ctx.lineWidth = Math.max(1, cell * 0.28);
      roundRect(ctx, inset, inset, code - inset * 2, code - inset * 2, cell * 2);
      ctx.stroke();
    }

    // caption
    if (capH && opts.host) {
      ctx.fillStyle = t.inkOnLight ? '#14110E' : '#F4F5F6';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '600 ' + Math.round(width * 0.052 * dpr) + 'px "IBM Plex Sans Arabic", system-ui, sans-serif';
      ctx.fillText(opts.host, code / 2, code + (H - code) * 0.44);
      if (opts.url) {
        ctx.fillStyle = t.inkOnLight ? '#6B6560' : '#8A9095';
        ctx.font = '400 ' + Math.round(width * 0.034 * dpr) + 'px "IBM Plex Sans Arabic", system-ui, sans-serif';
        ctx.fillText(opts.url, code / 2, code + (H - code) * 0.82);
      }
    }
    return t;
  }

  window.QRTPL = { T, draw, model };
})();
