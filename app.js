// link — save links, show previews, make QR codes.
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const KEY = 'link.v1';
  const MAX = 400;

  const state = { links: [] };

  /* ---------------- storage ---------------- */
  function load() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || '[]');
      state.links = Array.isArray(raw) ? raw.filter(l => l && l.url) : [];
    } catch { state.links = []; }
  }
  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify(state.links.slice(0, MAX))); } catch {}
  }

  /* ---------------- helpers ---------------- */
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  function extractUrl(text) {
    const t = String(text || '').trim();
    if (!t) return null;
    let m = t.match(/https?:\/\/[^\s<>"'`\u060C\u061B]+/i);
    if (m) return tidy(m[0]);
    m = t.match(/(?:^|[\s(\[])((?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?::\d+)?(?:\/[^\s<>"']*)?)/i);
    if (m) return tidy('https://' + m[1]);
    return null;
  }
  function tidy(u) {
    u = u.replace(/[)\].,;:!?'"]+$/, '');
    try { const p = new URL(u); if (!/^https?:$/.test(p.protocol)) return null; return p.href; }
    catch { return null; }
  }
  function hostOf(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } }
  function safeUrl(u) { try { const p = new URL(u); return /^https?:$/.test(p.protocol) ? p.href : ''; } catch { return ''; } }

  function timeAgo(ts) {
    const d = (Date.now() - ts) / 1000;
    if (d < 45) return 'دلوقتي';
    if (d < 3600) return `من ${Math.floor(d / 60)} دقيقة`;
    if (d < 86400) return `من ${Math.floor(d / 3600)} ساعة`;
    if (d < 172800) return 'امبارح';
    if (d < 2592000) return `من ${Math.floor(d / 86400)} يوم`;
    return new Date(ts).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long' });
  }

  let toastTimer;
  function toast(msg, actionLabel, action) {
    const el = $('#toast'), txt = $('#toastText'), act = $('#toastAct');
    txt.textContent = msg;
    if (actionLabel) {
      act.hidden = false; act.textContent = actionLabel;
      act.onclick = () => { action && action(); hideToast(); };
    } else act.hidden = true;
    el.hidden = false;
    el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, actionLabel ? 6000 : 3000);
  }
  function hideToast() { $('#toast').hidden = true; }

  /* ---------------- metadata ---------------- */
  const imgProxy = url => 'https://api.microlink.io/?url=' + encodeURIComponent(url) + '&embed=image.url';
  const faviconSvc = host => 'https://www.google.com/s2/favicons?domain=' + encodeURIComponent(host) + '&sz=128';

  async function fetchMeta(url) {
    return await fetchMetaClient(url);
  }

  /* metadata comes from a public metadata service (static host, no server of ours) */
  async function fetchMetaClient(url) {
    const enc = encodeURIComponent(url);
    const call = async () => {
      const r = await fetch('https://api.microlink.io/?url=' + enc + '&meta=true', { signal: AbortSignal.timeout(13000) });
      const j = await r.json();
      if (!j || j.status !== 'success' || !j.data) throw 0;
      const d = j.data;
      return {
        ok: true, url, finalUrl: url,
        title: d.title || '',
        description: d.description || '',
        image: (d.image && d.image.url) || '',
        icon: (d.logo && d.logo.url) || '',
        siteName: d.publisher || ''
      };
    };
    try {
      const m = await spaced(call);
      if (m && (m.image || m.title)) return m;
    } catch {
      await wait(2200);
      const m = await spaced(call).catch(() => null);
      if (m && (m.image || m.title)) return m;
    }
    throw new Error('no metadata');
  }

  async function resolve(link) {
    link.status = 'loading';
    try {
      const m = await fetchMeta(link.url);
      link.title = (m.title || '').trim() || hostOf(link.url);
      link.image = m.image ? safeUrl(m.image) : '';
      link.icon = m.icon ? safeUrl(m.icon) : '';
      link.desc = (m.description || '').trim();
      link.site = (m.siteName || '').trim();
      link.status = 'ready';
    } catch {
      link.title = link.title || hostOf(link.url);
      link.status = 'ready';
    }
    persist(); paint(link.id);
  }

  /* ---------------- add ---------------- */
  function addLink(raw) {
    const url = extractUrl(raw);
    if (!url) { toast('مفيش لينك واضح في اللي كتبته'); return null; }
    const dup = state.links.find(l => l.url === url);
    if (dup) { toast('اللينك ده محفوظ عندك أصلاً'); paint(dup.id, true); return dup; }

    const link = {
      id: uid(), url, host: hostOf(url), title: '', image: '', icon: '',
      desc: '', site: '', ts: Date.now(), status: 'loading'
    };
    state.links.unshift(link);
    persist(); render();
    resolve(link);
    return link;
  }

  /* ---------------- render ---------------- */
  let query = '';

  function visible() {
    const q = query.trim().toLowerCase();
    if (!q) return state.links;
    return state.links.filter(l =>
      (l.title + ' ' + l.host + ' ' + l.url + ' ' + (l.site || '')).toLowerCase().includes(q));
  }

  const QR_SVG = '<svg viewBox="0 0 24 24" fill="none"><rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1.4" stroke="currentColor" stroke-width="1.7"/><rect x="14" y="3.5" width="6.5" height="6.5" rx="1.4" stroke="currentColor" stroke-width="1.7"/><rect x="3.5" y="14" width="6.5" height="6.5" rx="1.4" stroke="currentColor" stroke-width="1.7"/><path d="M14 14h3v3h-3zM19.5 19.5h1v1h-1z" fill="currentColor"/></svg>';
  const EXT_SVG = '<svg viewBox="0 0 24 24" fill="none"><path d="M14 5h5v5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M19 5l-7.5 7.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M18 14.5V18a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 18V7.5A1.5 1.5 0 0 1 6 6h3.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
  const DEL_SVG = '<svg viewBox="0 0 24 24" fill="none"><path d="M5 7h14M10 7V5.5A1.5 1.5 0 0 1 11.5 4h1A1.5 1.5 0 0 1 14 5.5V7M7 7l.8 11.2A1.8 1.8 0 0 0 9.6 20h4.8a1.8 1.8 0 0 0 1.8-1.8L17 7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function cardNode(l) {
    const el = document.createElement('article');
    el.className = 'card' + (l.status === 'loading' ? ' loading' : '');
    el.dataset.id = l.id;
    el.innerHTML = `
      <a class="cover" href="${escapeAttr(safeUrl(l.url))}" target="_blank" rel="noopener noreferrer">
        <img class="shot" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">
        <div class="cover-fb">
          <div class="mono"><span class="mono-l"></span><img class="fb-ico" alt="" referrerpolicy="no-referrer"></div>
          <div class="fb-host"></div>
        </div>
        <span class="chip"><img alt="" referrerpolicy="no-referrer"><span></span></span>
      </a>
      <div class="body">
        <div class="nohdr"><span class="mono2"></span><span class="host2"></span></div>
        <h3 class="title"></h3>
        <div class="meta"><span class="time"></span><span class="sep">·</span><span class="host-sm"></span></div>
        <div class="acts">
          <button class="btn-qr" type="button">${QR_SVG}<span>QR</span></button>
          <span class="spacer"></span>
          <a class="icon-btn open" href="${escapeAttr(safeUrl(l.url))}" target="_blank" rel="noopener noreferrer" title="افتح">${EXT_SVG}</a>
          <button class="icon-btn del" type="button" title="حذف">${DEL_SVG}</button>
        </div>
      </div>`;
    return el;
  }

  function escapeAttr(s) { return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }

  function fillCard(el, l) {
    el.classList.toggle('loading', l.status === 'loading');
    const ttl = l.title || l.host;
    const tEl = $('.title', el);
    tEl.textContent = ttl;
    tEl.classList.toggle('title-dup', ttl === l.host);
    $('.time', el).textContent = timeAgo(l.ts);
    $('.host-sm', el).textContent = l.host;
    $('.fb-host', el).textContent = l.host;
    $('.mono-l', el).textContent = (l.host || '?').charAt(0).toUpperCase();

    const shot = $('.shot', el);
    const fb = $('.cover-fb', el);
    const fico = $('.fb-ico', el);
    const mono = $('.mono', el);

    const key = (l.image || '') + '|' + l.url;
    if (l._imgKey !== key) {
      l._imgKey = key;
      const attempts = [l.image, imgProxy(l.url)].filter(Boolean);
      let k = 0;
      const tile = () => {
        shot.style.display = 'none';
        fb.style.display = 'grid';
        const fav = faviconSvc(l.host);
        if (fico.getAttribute('src') !== fav) {
          fico.onload = () => { fico.style.display = 'block'; mono.classList.add('has-ico'); };
          fico.onerror = () => { fico.style.display = 'none'; mono.classList.remove('has-ico'); };
          fico.src = fav;
        }
      };
      const next = () => {
        if (k < attempts.length) {
          shot.style.display = '';
          shot.classList.remove('on');
          shot.src = attempts[k++];
        } else tile();
      };
      shot.onload = () => { shot.classList.add('on'); fb.style.display = 'none'; };
      shot.onerror = next;
      fb.style.display = 'none';
      next();
    }

    el.classList.toggle('noimg', !l.image);
    $('.mono2', el).textContent = (l.host || '?').charAt(0).toUpperCase();
    $('.host2', el).textContent = l.host;

    const chipImg = $('.chip img', el);
    const chipTxt = $('.chip span', el);
    chipTxt.textContent = l.host;
    if (l.icon) {
      chipImg.style.display = '';
      if (chipImg.getAttribute('src') !== l.icon) {
        chipImg.onerror = () => { chipImg.style.display = 'none'; };
        chipImg.src = l.icon;
      }
    } else chipImg.style.display = 'none';
  }

  function paint(id, pulse) {
    const l = state.links.find(x => x.id === id);
    const el = $(`.card[data-id="${id}"]`);
    if (!l || !el) { render(); return; }
    fillCard(el, l);
    if (pulse) {
      el.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-4px)' }, { transform: 'translateY(0)' }],
        { duration: 500, easing: 'cubic-bezier(.2,.8,.25,1)' });
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  function render() {
    const grid = $('#grid');
    const items = visible();

    $$('.card', grid).forEach(node => {
      if (!items.some(l => l.id === node.dataset.id)) node.remove();
    });

    items.forEach((l, i) => {
      let node = $(`.card[data-id="${l.id}"]`, grid);
      if (!node) { node = cardNode(l); node.classList.add('in'); }
      fillCard(node, l);
      if (grid.children[i] !== node) grid.insertBefore(node, grid.children[i] || null);
    });

    $('#count').textContent = state.links.length;
    $('#empty').hidden = items.length > 0;
    $('#searchWrap').hidden = state.links.length < 4;
    if (items.length === 0 && state.links.length > 0) {
      $('#empty').querySelector('h3').textContent = 'مفيش نتيجة للبحث';
      $('#empty').querySelector('p').textContent = 'جرّب كلمة تانية.';
    } else {
      $('#empty').querySelector('h3').textContent = 'لسّه مفيش لينكات';
      $('#empty').querySelector('p').textContent = 'الصق أول لينك فوق، وهيتحفظ هنا مع صورة الموقع.';
    }
  }

  /* ---------------- QR ---------------- */
  function qrModel(text) {
    const qr = qrcode(0, 'M');
    qr.addData(text, 'Byte');
    qr.make();
    return qr;
  }

  function drawQr(canvas, text, cssSize) {
    const qr = qrModel(text);
    const n = qr.getModuleCount();
    const quiet = 4;
    const total = n + quiet * 2;
    const px = Math.max(2, Math.round((cssSize * (window.devicePixelRatio > 1 ? 2 : 1)) / total));
    const size = px * total;
    canvas.width = size; canvas.height = size;
    canvas.style.width = cssSize + 'px'; canvas.style.height = cssSize + 'px';
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#08090A';
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (qr.isDark(r, c)) ctx.fillRect((c + quiet) * px, (r + quiet) * px, px, px);
      }
    }
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  async function downloadQr(url) {
    const W = 1080, H = 1320;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');

    // background
    ctx.fillStyle = '#08090A';
    ctx.fillRect(0, 0, W, H);
    const g = ctx.createRadialGradient(W * 0.5, -120, 60, W * 0.5, -120, 900);
    g.addColorStop(0, 'rgba(255,106,43,0.15)');
    g.addColorStop(1, 'rgba(255,106,43,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

    try { if (document.fonts && document.fonts.ready) await document.fonts.ready; } catch {}

    // wordmark
    ctx.textAlign = 'center';
    ctx.fillStyle = '#F4F5F6';
    ctx.font = '600 58px "IBM Plex Sans Arabic", sans-serif';
    ctx.fillText('link', W / 2, 120);
    ctx.fillStyle = '#FF6A2B';
    ctx.beginPath(); ctx.arc(W / 2 + 78, 100, 7, 0, Math.PI * 2); ctx.fill();

    // white card
    const card = 830, cx = (W - card) / 2, cy = 190;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 60; ctx.shadowOffsetY = 24;
    ctx.fillStyle = '#ffffff';
    roundRect(ctx, cx, cy, card, card, 44); ctx.fill();
    ctx.restore();

    // qr inside
    const qr = qrModel(url), n = qr.getModuleCount(), quiet = 4, total = n + quiet * 2;
    const box = card - 120;
    const px = Math.floor(box / total);
    const qsize = px * total;
    const ox = cx + (card - qsize) / 2, oy = cy + (card - qsize) / 2;
    ctx.fillStyle = '#08090A';
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (qr.isDark(r, c)) ctx.fillRect(ox + (c + quiet) * px, oy + (r + quiet) * px, px, px);
      }
    }

    // domain + url
    const host = hostOf(url);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#E9EBEC';
    ctx.font = '600 40px "IBM Plex Sans Arabic", sans-serif';
    ctx.fillText(host, W / 2, cy + card + 86);

    ctx.fillStyle = '#6B7075';
    ctx.font = '400 26px "IBM Plex Sans Arabic", sans-serif';
    let shown = url.replace(/^https?:\/\//, '');
    while (ctx.measureText(shown).width > W - 200 && shown.length > 8) shown = shown.slice(0, -2);
    if (shown !== url.replace(/^https?:\/\//, '')) shown = shown.trimEnd() + '…';
    ctx.fillText(shown, W / 2, cy + card + 130);

    ctx.fillStyle = '#3F4449';
    ctx.font = '400 22px "IBM Plex Sans Arabic", sans-serif';
    ctx.fillText('link · ZORG', W / 2, H - 52);

    cv.toBlob(blob => {
      if (!blob) { toast('مش عارف أنزّل الصورة، جرّب تاني'); return; }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'link-qr-' + (host || 'code') + '.png';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      toast('الصورة اتنزلت');
    }, 'image/png');
  }

  /* ---------------- sheet ---------------- */
  let sheetLink = null;

  function openSheet(link) {
    sheetLink = link;
    $('#sheetHost').textContent = link.host;
    $('#sheetTitle').textContent = link.title || link.host;
    $('#sheetUrl').textContent = link.url.replace(/^https?:\/\//, '');
    const open = $('#sheetOpen');
    open.href = safeUrl(link.url);
    const sheet = $('#sheet');
    sheet.hidden = false;
    document.body.style.overflow = 'hidden';
    const size = Math.min(300, Math.max(200, window.innerWidth - 150));
    drawQr($('#sheetCanvas'), link.url, size);
  }
  function closeSheet() {
    $('#sheet').hidden = true;
    document.body.style.overflow = '';
    sheetLink = null;
  }

  /* ---------------- qr view ---------------- */
  let qrCurrent = '';

  function qrMake(raw) {
    const url = extractUrl(raw);
    if (!url) { $('#qrResult').hidden = true; $('#qrIdle').hidden = false; qrCurrent = ''; return; }
    qrCurrent = url;
    $('#qrIdle').hidden = true;
    $('#qrResult').hidden = false;
    $('#qrHost').textContent = hostOf(url);
    $('#qrUrl').textContent = url.replace(/^https?:\/\//, '');
    const size = Math.min(300, Math.max(210, window.innerWidth - 140));
    drawQr($('#qrCanvas'), url, size);
  }

  /* ---------------- events ---------------- */
  function setView(v) {
    $$('.tab').forEach(t => {
      const on = t.dataset.view === v;
      t.classList.toggle('is-on', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $$('.view').forEach(s => { s.hidden = s.dataset.view !== v; });
    if (v === 'qr') setTimeout(() => $('#qrInput').focus({ preventScroll: true }), 120);
  }

  function wire() {
    $$('.tab').forEach(t => t.addEventListener('click', () => setView(t.dataset.view)));

    $('#addForm').addEventListener('submit', e => {
      e.preventDefault();
      const input = $('#urlInput');
      const link = addLink(input.value);
      if (link) { input.value = ''; input.blur(); }
    });

    $('#qrForm').addEventListener('submit', e => {
      e.preventDefault();
      qrMake($('#qrInput').value);
    });

    let qrTimer;
    $('#qrInput').addEventListener('input', e => {
      clearTimeout(qrTimer);
      const v = e.target.value;
      qrTimer = setTimeout(() => qrMake(v), 260);
    });

    $('#qrDownload').addEventListener('click', () => qrCurrent && downloadQr(qrCurrent));
    $('#qrCopy').addEventListener('click', () => copy(qrCurrent));

    $('#search').addEventListener('input', e => { query = e.target.value; render(); });

    $('#grid').addEventListener('click', e => {
      const card = e.target.closest('.card');
      if (!card) return;
      const link = state.links.find(l => l.id === card.dataset.id);
      if (!link) return;
      if (e.target.closest('.btn-qr')) { openSheet(link); return; }
      if (e.target.closest('.del')) { removeLink(link.id); return; }
    });

    $('#sheet').addEventListener('click', e => {
      if (e.target.dataset.close) closeSheet();
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#sheet').hidden) closeSheet(); });
    $('#sheetDownload').addEventListener('click', () => sheetLink && downloadQr(sheetLink.url));
    $('#sheetCopy').addEventListener('click', () => sheetLink && copy(sheetLink.url));
  }

  function copy(text) {
    if (!text) return;
    const done = () => toast('اللينك اتنسخ');
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done).catch(fallback);
    } else fallback();
    function fallback() {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch { toast('مش عارف أنسخ'); }
      ta.remove();
    }
  }

  function removeLink(id) {
    const i = state.links.findIndex(l => l.id === id);
    if (i < 0) return;
    const [gone] = state.links.splice(i, 1);
    persist(); render();
    toast('اللينك اتشال', 'رجّعه', () => {
      state.links.splice(i, 0, gone);
      persist(); render();
    });
  }

  /* ---------------- boot ---------------- */
  load();
  wire();
  render();

  // refresh relative times + retry anything stuck
  setInterval(() => {
    state.links.forEach(l => {
      const el = $(`.card[data-id="${l.id}"] .time`);
      if (el) el.textContent = timeAgo(l.ts);
    });
  }, 60000);

  window.addEventListener('load', () => {
    state.links.filter(l => l.status === 'loading').forEach(l => resolve(l));
  });
})();
