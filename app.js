// link — save links, show previews, make QR codes.
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const KEY = 'link.v1';
  const LAYOUT_KEY = 'link.layout.v1';
  const LAYOUTS = ['grid', 'wide', 'line'];
  const LAYOUT_NAMES = { grid: 'اتنين جنب بعض', wide: 'عريض', line: 'سطر' };
  const MAX = 400;
  // Bump this when the image chain changes: every stored picture is looked up once more.
  const META_KEY = 'link.meta.v';
  const META_V = '2';

  // A stored value only counts as a picture if it came from the page itself or a screenshot
  // service. A favicon or a letter tile is not a preview, so it is never kept: the chain runs
  // again on the next load instead of leaving the card empty forever.
  function isRealImage(u) {
    if (!u || typeof u !== 'string') return false;
    if (!/^https?:|^data:image\//i.test(u)) return false;
    if (/favicon\.ico|\/favicon|s2\/favicons|faviconV2|google\.com\/s2/i.test(u)) return false;
    return true;
  }

  const state = { links: [] };

  /* ---------------- storage ---------------- */
  // His own work, every address checked live before shipping. Fresh install only.
  const SEED = [
    { title: 'عيادة بريق للأسنان — ديمو', url: 'https://bariq-dental-demo.surge.sh' },
    { title: 'مطعم نار — منيو سموحة', url: 'https://nar-smouha.surge.sh' },
    { title: 'عيادة سمايل كير — ديمو', url: 'https://smile-care-demo-eg.surge.sh' },
    { title: 'مطبخ لينجويني — جولة 3D', url: 'https://nourmagdy864-lang.github.io/zorg-os/tour/linguini/' },
    { title: 'موقع ZORG ميديا', url: 'https://nourmagdy864-lang.github.io/zorg-site/' },
    { title: 'بورتفوليو ZORG', url: 'https://nourmagdy864-lang.github.io/zorg-portfolio/' },
    { title: 'ZORG OS — المكتب الافتراضي', url: 'https://nourmagdy864-lang.github.io/zorg-os/' }
  ];

  function load() {
    const stored = localStorage.getItem(KEY);
    if (stored === null) {
      state.links = SEED.map((s, i) => ({
        id: uid(), url: s.url, host: hostOf(s.url), title: s.title, locked: true,
        image: '', icon: '', desc: '', site: '',
        ts: Date.now() - i * 60000, status: 'loading', tries: 0
      }));
      persist();
      return;
    }
    try {
      const raw = JSON.parse(stored || '[]');
      state.links = Array.isArray(raw) ? raw.filter(l => l && l.url) : [];
    } catch { state.links = []; }
  }
  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify(state.links.slice(0, MAX))); } catch {}
  }

  /* ---------------- card layout ---------------- */
  // grid (default, two side by side) | wide (one full-width per row) | line (one per line).
  // Lives on <html data-layout>, so CSS does the work and the switch is instant.
  // Saved on its own key and carried in the export file.
  function getLayout() {
    const t = document.documentElement.getAttribute('data-layout');
    return LAYOUTS.indexOf(t) >= 0 ? t : 'grid';
  }
  function setLayout(t, quiet) {
    if (LAYOUTS.indexOf(t) < 0) return;
    document.documentElement.setAttribute('data-layout', t);
    try { localStorage.setItem(LAYOUT_KEY, t); } catch {}
    $$('#menu .layout-opt').forEach(b => {
      const on = b.dataset.layout === t;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    render();
    if (!quiet) toast('العرض: ' + LAYOUT_NAMES[t]);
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
  const MULTI = ['github.io','surge.sh','netlify.app','vercel.app','pages.dev','web.app','firebaseapp.com','blogspot.com','herokuapp.com','onrender.com','glitch.me','wixsite.com','co.uk','com.au','com.br'];
  function shortHost(host) {
    const h = String(host || '').replace(/^www\./, '');
    for (const s of MULTI) {
      if (h === s) return s;
      if (h.endsWith('.' + s)) return h.slice(0, -(s.length + 1));
    }
    const p = h.split('.');
    return p.length > 1 ? p[0] : h;
  }
  function canon(u) { return String(u || '').replace(/\/+$/, '').toLowerCase(); }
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
  // No paid key anywhere in this chain.
  //   1. the page's own og:image, read from the page's html through a keyless proxy
  //   2. a real screenshot of the page from WordPress' public mshots endpoint
  //   3. the site's favicon (google's service), 4. the letter tile - both in fillCard()
  const faviconSvc = host => 'https://www.google.com/s2/favicons?domain=' + encodeURIComponent(host) + '&sz=128';
  const shotSvc = url => 'https://s0.wp.com/mshots/v1/' + encodeURIComponent(url) + '?w=800';

  const READERS = [
    u => ['https://r.jina.ai/' + u, { 'X-Return-Format': 'html' }],
    u => ['https://api.allorigins.win/raw?url=' + encodeURIComponent(u), null]
  ];

  function metaAttrs(tag) {
    const out = {};
    const re = /([a-zA-Z:_-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
    let m;
    while ((m = re.exec(tag))) out[m[1].toLowerCase()] = m[3] !== undefined ? m[3] : (m[4] !== undefined ? m[4] : (m[5] || ''));
    return out;
  }

  function pickOg(html, base) {
    const found = [];
    const metas = html.match(/<meta\b[^>]*>/gi) || [];
    for (const tag of metas) {
      const a = metaAttrs(tag);
      if (!a.content) continue;
      const k = (a.property || a.name || '').toLowerCase();
      if (k === 'og:image' || k === 'og:image:secure_url' || k === 'og:image:url' ||
          k === 'twitter:image' || k === 'twitter:image:src') found.push(a.content);
    }
    const lk = html.match(/<link\b[^>]*rel=["']image_src["'][^>]*>/i);
    if (lk) { const a = metaAttrs(lk[0]); if (a.href) found.push(a.href); }
    for (const v of found) {
      try { const u = new URL(v, base); if (/^https?:$/.test(u.protocol)) return u.href; } catch {}
    }
    return '';
  }

  function decodeEntities(str) {
    return String(str || '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function pickTitle(html) {
    let m = html.match(/<meta[^>]+(?:property|name)=["']og:title["'][^>]*>/i);
    if (m) { const a = metaAttrs(m[0]); if (a.content) return decodeEntities(a.content); }
    m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    return m ? decodeEntities(m[1]) : '';
  }

  function pickDesc(html) {
    for (const key of ['og:description', 'twitter:description', 'description']) {
      const re = new RegExp('<meta[^>]+(?:property|name)=["\']' + key + '["\'][^>]*>', 'i');
      const m = html.match(re);
      if (m) { const a = metaAttrs(m[0]); if (a.content) return decodeEntities(a.content); }
    }
    return '';
  }

  async function readPage(url) {
    for (const read of READERS) {
      const [u, headers] = read(url);
      try {
        const res = await fetch(u, { headers: headers || {}, signal: AbortSignal.timeout(14000) });
        if (!res.ok) continue;
        const html = await res.text();
        if (!html || html.length < 200) continue;
        return { title: pickTitle(html), description: pickDesc(html), image: pickOg(html, url) };
      } catch {}
    }
    return null;
  }

  function imgLoads(url, ms) {
    return new Promise(done => {
      if (!url) return done(false);
      const im = new Image();
      let settled = false;
      const finish = ok => { if (!settled) { settled = true; clearTimeout(timer); done(ok); } };
      const timer = setTimeout(() => finish(false), ms || 8000);
      im.onload = () => finish(im.naturalWidth > 2 && im.naturalHeight > 2);
      im.onerror = () => finish(false);
      im.referrerPolicy = 'no-referrer';
      im.src = url;
    });
  }

  async function fetchMeta(url) {
    let page = null;
    let image = '';
    try {
      page = await readPage(url);
      image = (page && page.image) || '';
      if (image && !(await imgLoads(image))) image = '';
    } catch { image = ''; }
    // never leave a card without a next step: a page with no picture, or a chain that throws,
    // falls through to the screenshot service.
    return {
      ok: true, url, finalUrl: url,
      title: (page && page.title) || '',
      description: (page && page.description) || '',
      image: image || shotSvc(url),
      icon: '',
      siteName: ''
    };
  }

  async function resolve(link) {
    link.status = 'loading';
    try {
      const m = await fetchMeta(link.url);
      if (!link.locked) link.title = (m.title || '').trim() || hostOf(link.url);
      link.image = m.image ? safeUrl(m.image) : '';
      // a screenshot is the fallback, not the final word: re-check it once a day so a page that
      // later publishes its own picture is picked up without the person doing anything.
      link.shotAt = (link.image && link.image.indexOf('mshots') >= 0) ? Date.now() : 0;
      link.icon = m.icon ? safeUrl(m.icon) : '';
      link.desc = (m.description || '').trim();
      link.site = (m.siteName || '').trim();
      link.status = 'ready';
      link.tries = 0;
    } catch {
      link.title = link.title || hostOf(link.url);
      link.status = 'partial';
      link.tries = (link.tries || 0) + 1;
    }
    persist(); paint(link.id);

    // a screenshot service answers with a placeholder while it renders: ask again until the real shot lands
    if (link.image && link.image.indexOf('mshots') >= 0 && !link._shotRetry) {
      link._shotRetry = true;
      shotRetry(link, 0);
    }
  }

  function shotRetry(link, n) {
    if (n >= 3) return;
    setTimeout(() => {
      if (!state.links.some(x => x.id === link.id)) return;
      const el = $(`.card[data-id="${link.id}"] img.shot`);
      if (el && el.naturalWidth > 500) return;          // the real shot arrived, stop asking
      link.image = link.image.split('&r=')[0] + '&r=' + Date.now();
      persist(); paint(link.id);
      shotRetry(link, n + 1);
    }, 8000 + n * 4000);
  }

  /* ---------------- add ---------------- */
  function addLink(raw) {
    const url = extractUrl(raw);
    if (!url) { toast('مفيش لينك واضح في اللي كتبته'); return null; }
    const dup = state.links.find(l => canon(l.url) === canon(url));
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
    if (q) {
      return state.links
        .filter(l => (l.title + ' ' + l.host + ' ' + l.url + ' ' + (l.site || '')).toLowerCase().includes(q))
        .sort((a, b) => b.ts - a.ts);
    }
    const pinned = state.links.filter(l => l.pinned).sort((a, b) => (a.pinAt || 0) - (b.pinAt || 0));
    const rest = state.links.filter(l => !l.pinned).sort((a, b) => b.ts - a.ts);
    return [...pinned, ...rest];
  }

  const QR_SVG = '<svg viewBox="0 0 24 24" fill="none"><rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1.4" stroke="currentColor" stroke-width="1.7"/><rect x="14" y="3.5" width="6.5" height="6.5" rx="1.4" stroke="currentColor" stroke-width="1.7"/><rect x="3.5" y="14" width="6.5" height="6.5" rx="1.4" stroke="currentColor" stroke-width="1.7"/><path d="M14 14h3v3h-3zM19.5 19.5h1v1h-1z" fill="currentColor"/></svg>';
  const EXT_SVG = '<svg viewBox="0 0 24 24" fill="none"><path d="M14 5h5v5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M19 5l-7.5 7.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M18 14.5V18a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 18V7.5A1.5 1.5 0 0 1 6 6h3.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
  const PIN_SVG = '<svg viewBox="0 0 24 24" fill="none"><path d="M14.6 3.4l6 6-2.2.7-3.4 3.4.4 3.3-1.4 1.4-4.3-4.3-4.9 4.9-1-1 4.9-4.9-4.3-4.3 1.4-1.4 3.3.4L13.9 5.6l.7-2.2z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  const DEL_SVG = '<svg viewBox="0 0 24 24" fill="none"><path d="M5 7h14M10 7V5.5A1.5 1.5 0 0 1 11.5 4h1A1.5 1.5 0 0 1 14 5.5V7M7 7l.8 11.2A1.8 1.8 0 0 0 9.6 20h4.8a1.8 1.8 0 0 0 1.8-1.8L17 7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function cardNode(l) {
    const el = document.createElement('article');
    el.className = 'card' + (l.status === 'loading' ? ' loading' : '');
    el.dataset.id = l.id;
    el.innerHTML = `
      <button class="pin" type="button" aria-label="ثبّت اللينك" title="ثبّت فوق">${PIN_SVG}</button>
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
    const sh = shortHost(l.host);
    const ttl = (l.title || '').trim() || sh || 'لينك';
    const tEl = $('.title', el);
    tEl.textContent = ttl;
    const named = ttl !== sh && ttl !== l.host;
    el.classList.toggle('named', named);
    tEl.classList.toggle('title-dup', !named);
    $('.time', el).textContent = timeAgo(l.ts);
    $('.host-sm', el).textContent = shortHost(l.host);
    $('.fb-host', el).textContent = shortHost(l.host);
    $('.mono-l', el).textContent = (l.host || '?').charAt(0).toUpperCase();

    const shot = $('.shot', el);
    const fb = $('.cover-fb', el);
    const fico = $('.fb-ico', el);
    const mono = $('.mono', el);

    const key = (l.image || '') + '|' + l.url;
    if (l._imgKey !== key) {
      l._imgKey = key;
      const attempts = [l.image, shotSvc(l.url)].filter((v, i, a) => v && a.indexOf(v) === i);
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
    el.classList.toggle('pinned', !!l.pinned);
    const pinBtn = $('.pin', el);
    pinBtn.title = l.pinned ? 'شيل التثبيت' : 'ثبّت فوق';
    pinBtn.setAttribute('aria-label', pinBtn.title);
    $('.mono2', el).textContent = (l.host || '?').charAt(0).toUpperCase();
    $('.host2', el).textContent = shortHost(l.host);

    const chipImg = $('.chip img', el);
    const chipTxt = $('.chip span', el);
    chipTxt.textContent = shortHost(l.host);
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

  function matches(l, q) {
    return (l.title + ' ' + l.host + ' ' + l.url + ' ' + (l.site || '')).toLowerCase().includes(q);
  }

  function paintList(container, items) {
    $$('.card', container).forEach(node => {
      if (!items.some(l => l.id === node.dataset.id)) node.remove();
    });
    items.forEach((l, i) => {
      let node = $(`.card[data-id="${l.id}"]`, container);
      if (!node) { node = cardNode(l); node.classList.add('in'); }
      fillCard(node, l);
      if (container.children[i] !== node) container.insertBefore(node, container.children[i] || null);
    });
  }

  function render() {
    const q = query.trim().toLowerCase();

    let gridItems, bandItems;
    if (q) {
      gridItems = state.links.filter(l => matches(l, q)).sort((a, b) => b.ts - a.ts);
      bandItems = [];
    } else {
      bandItems = state.links.filter(l => l.pinned).sort((a, b) => (a.pinAt || 0) - (b.pinAt || 0));
      gridItems = state.links.filter(l => !l.pinned).sort((a, b) => b.ts - a.ts);
    }

    $('#pins').hidden = bandItems.length === 0;
    paintList($('#pinsTrack'), bandItems);
    paintList($('#grid'), gridItems);

    const track = $('#pinsTrack');
    requestAnimationFrame(() => {
      const over = track.scrollWidth - track.clientWidth > 6;
      $('#pins').classList.toggle('scrolls', over);
    });

    $('#count').textContent = state.links.length;
    const shown = gridItems.length + bandItems.length;
    $('#empty').hidden = shown > 0;
    $('#searchWrap').hidden = state.links.length < 4;
    if (shown === 0 && state.links.length > 0) {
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
    ctx.fillText('links', W / 2, 120);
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
    ctx.fillText('links · ZORG', W / 2, H - 52);

    cv.toBlob(blob => {
      if (!blob) { toast('مش عارف أنزّل الصورة، جرّب تاني'); return; }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'links-qr-' + (host || 'code') + '.png';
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

  /* ---------------- clipboard ---------------- */
  async function readClip() {
    try {
      if (!navigator.clipboard || !navigator.clipboard.readText) return '';
      const t = await navigator.clipboard.readText();
      return String(t || '').trim();
    } catch { return ''; }
  }

  function offerClipboard(text) {
    const url = extractUrl(text);
    if (!url) return false;
    if (state.links.some(l => canon(l.url) === canon(url))) return false;
    const box = $('#suggest');
    if (!box.hidden) return false;
    $('.sg-host', box).textContent = hostOf(url);
    box.dataset.url = url;
    box.hidden = false;
    return true;
  }

  /* ---------------- export / import ---------------- */
  function stamp() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function save(name, text, type) {
    const blob = new Blob([text], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  function exportJson() {
    const payload = {
      app: 'links', version: 1, exportedAt: new Date().toISOString(),
      layout: getLayout(),
      links: state.links.map(l => ({ url: l.url, title: l.title, image: l.image, icon: l.icon, desc: l.desc, site: l.site, ts: l.ts, pinned: !!l.pinned, pinAt: l.pinAt || 0 }))
    };
    save('links-' + stamp() + '.json', JSON.stringify(payload, null, 2), 'application/json');
    toast('النسخة اتنزلت');
  }
  function exportTxt() {
    save('links-' + stamp() + '.txt', state.links.map(l => l.url).join('\n'), 'text/plain');
    toast('قائمة اللينكات اتنزلت');
  }

  async function importFile(file) {
    let text = '';
    try { text = await file.text(); } catch { toast('مش عارف أقرا الملف'); return; }
    let incoming = [];
    try {
      const j = JSON.parse(text);
      if (j && LAYOUTS.indexOf(j.layout) >= 0) setLayout(j.layout, true);
      const arr = Array.isArray(j) ? j : (j && Array.isArray(j.links) ? j.links : null);
      if (arr) incoming = arr.map(x => (typeof x === 'string' ? { url: x } : x)).filter(x => x && x.url);
    } catch {
      incoming = text.split(/\s+/).filter(x => /^https?:\/\//i.test(x)).map(u => ({ url: u }));
    }
    if (!incoming.length) { toast('الملف مفيهوش لينكات'); return; }

    let added = 0;
    for (const raw of incoming) {
      const url = extractUrl(raw.url);
      if (!url) continue;
      const dup = state.links.find(l => canon(l.url) === canon(url));
      if (dup) {
        if (!dup.title && raw.title) dup.title = raw.title;
        if (!dup.image && raw.image) dup.image = safeUrl(raw.image);
        continue;
      }
      state.links.push({
        id: uid(), url, host: hostOf(url),
        title: raw.title || '', image: raw.image ? safeUrl(raw.image) : '',
        icon: raw.icon || '', desc: raw.desc || '', site: raw.site || '',
        ts: Number(raw.ts) || Date.now(),
        pinned: !!raw.pinned, pinAt: Number(raw.pinAt) || 0,
        status: (raw.title || raw.image) ? 'ready' : 'loading'
      });
      added++;
    }
    state.links.sort((a, b) => b.ts - a.ts);
    persist(); render();
    state.links.filter(l => l.status === 'loading').forEach(resolve);
    toast(added ? `تم استيراد ${added} لينك` : 'اللينكات دي موجودة عندك بالفعل');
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

    $('#pasteBtn').addEventListener('click', async () => {
      const text = await readClip();
      const url = extractUrl(text);
      if (url) { addLink(url); $('#urlInput').value = ''; }
      else $('#urlInput').focus({ preventScroll: true });
    });

    $('#sgAdd').addEventListener('click', () => {
      const url = $('#suggest').dataset.url;
      $('#suggest').hidden = true;
      if (url) addLink(url);
    });
    $('#sgX').addEventListener('click', () => { $('#suggest').hidden = true; });

    $('#menuBtn').addEventListener('click', e => {
      e.stopPropagation();
      $('#menu').hidden = !$('#menu').hidden;
    });
    document.addEventListener('click', e => {
      if (!e.target.closest('.listtools')) $('#menu').hidden = true;
    });
    $('#menu').addEventListener('click', e => {
      const lay = e.target.closest('[data-layout]');
      if (lay) { $('#menu').hidden = true; setLayout(lay.dataset.layout); return; }
      const btn = e.target.closest('[data-act]');
      if (!btn) return;
      $('#menu').hidden = true;
      const act = btn.dataset.act;
      if (act === 'export-json') exportJson();
      if (act === 'export-txt') exportTxt();
      if (act === 'import') $('#fileInput').click();
    });
    $('#fileInput').addEventListener('change', e => {
      const f = e.target.files && e.target.files[0];
      if (f) importFile(f);
      e.target.value = '';
    });

    const onCardClick = e => {
      const card = e.target.closest('.card');
      if (!card) return;
      const link = state.links.find(l => l.id === card.dataset.id);
      if (!link) return;
      if (e.target.closest('.pin')) { togglePin(link.id); return; }
      if (e.target.closest('.btn-qr')) { openSheet(link); return; }
      if (e.target.closest('.del')) { removeLink(link.id); return; }
    };
    $('#grid').addEventListener('click', onCardClick);
    $('#pinsTrack').addEventListener('click', onCardClick);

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

  function togglePin(id) {
    const l = state.links.find(x => x.id === id);
    if (!l) return;
    l.pinned = !l.pinned;
    l.pinAt = l.pinned ? Date.now() : 0;
    persist(); render();
    toast(l.pinned ? 'اللينك اتثبّت فوق' : 'اللينك رجع مكانه');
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
  // repair on every open: a favicon or an empty tile is not a preview, so look again
  (function repairImages() {
    let changed = false;
    let version = null;
    try { version = localStorage.getItem(META_KEY); } catch {}
    state.links.forEach(l => {
      if (version !== META_V) { l.image = ''; l.tries = 0; changed = true; }
      if (!isRealImage(l.image)) {
        if (l.image) { l.image = ''; changed = true; }
        l.tries = 0;
        if (l.status !== 'loading') l.status = 'loading';
      }
      if (l.image && l.image.indexOf('mshots') >= 0) {
        l._shotRetry = false;
        if (!l.shotAt) { l.shotAt = Date.now(); changed = true; }
        else if (Date.now() - l.shotAt > 864e5) { l.image = ''; l.status = 'loading'; l.shotAt = 0; changed = true; }
      }
    });
    if (version !== META_V) { try { localStorage.setItem(META_KEY, META_V); } catch {} changed = true; }
    if (changed) persist();
  })();

  wire();
  setLayout(getLayout(), true);
  render();

  // refresh relative times + retry anything stuck
  setInterval(() => {
    state.links.forEach(l => {
      const el = $(`.card[data-id="${l.id}"] .time`);
      if (el) el.textContent = timeAgo(l.ts);
    });
  }, 60000);

  // one clipboard read per open, never on a timer, silent on refusal
  setTimeout(() => { readClip().then(offerClipboard).catch(() => {}); }, 800);

  window.addEventListener('load', () => {
    const todo = state.links
      .filter(l => l.status === 'loading' || !isRealImage(l.image))
      .slice(0, 12);
    todo.forEach(l => { l.tries = (l.tries || 0) + 1; resolve(l); });
  });
})();
