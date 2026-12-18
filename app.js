// link — save links, show previews, make QR codes.
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const KEY = 'link.v1';
  const LAYOUT_KEY = 'link.layout.v1';
  const DISMISS_KEY = 'link.dismissed.v1';
  const LAYOUTS = ['grid', 'wide', 'line'];
  const LAYOUT_NAMES = { grid: 'اتنين جنب بعض', wide: 'عريض', line: 'سطر' };
  const MAX = 400;
  // Bump this when the image chain changes: every stored picture is looked up once more.
  const META_KEY = 'link.meta.v';
  const META_V = '3';

  // A stored value only counts as a picture if it came from the page itself or a screenshot
  // service. A favicon or a letter tile is not a preview, so it is never kept: the chain runs
  // again on the next load instead of leaving the card empty forever.
  function isRealImage(u) {
    if (!u || typeof u !== 'string') return false;
    if (!/^(https?:|data:image\/|file:|capacitor:|ionic:|app:|blob:)/i.test(u)) return false;
    if (/favicon\.ico|\/favicon|s2\/favicons|faviconV2|google\.com\/s2/i.test(u)) return false;
    return true;
  }

  const state = { links: [] };

  /* ---------------- storage ---------------- */
  // His own work, every address checked live before shipping. Fresh install only.
  // Our own sites. Each one ships with a cover file in this repo, so its card has a real
  // picture the instant the app opens: no network request and no third party involved.
  // One map, used twice - as the picture for a matching link, and as the set the list is
  // topped up with on boot.
  const SITES = [
    { host: 'nar-smouha.surge.sh', path: '', title: 'مطعم نار — منيو سموحة', cover: 'covers/nar.jpg' },
    { host: 'bariq-dental-demo.surge.sh', path: '', title: 'عيادة بريق للأسنان — ديمو', cover: 'covers/bariq.jpg' },
    { host: 'smile-care-demo-eg.surge.sh', path: '', title: 'عيادة سمايل كير — ديمو', cover: 'covers/smile-care.jpg' },
    { host: 'nourmagdy864-lang.github.io', path: '/zorg-os/tour/linguini', title: 'مطبخ لينجويني — جولة 3D', cover: 'covers/linguini.jpg' },
    { host: 'nourmagdy864-lang.github.io', path: '/zorg-os/tour/clinic', title: 'عيادة سمارت دنت — جولة 3D', cover: 'covers/clinic.jpg' },
    { host: 'nourmagdy864-lang.github.io', path: '/zorg-os/tour/gym', title: 'فورمة جيم — جولة 3D', cover: 'covers/gym.jpg' },
    { host: 'nourmagdy864-lang.github.io', path: '/zorg-portfolio', title: 'بورتفوليو ZORG', cover: 'covers/zorg-portfolio.jpg' },
    { host: 'nourmagdy864-lang.github.io', path: '/zorg-site', title: 'موقع ZORG ميديا', cover: 'covers/zorg-site.jpg' },
    { host: 'nourmagdy864-lang.github.io', path: '/zorg-os', title: 'ZORG OS — المكتب الافتراضي', cover: 'covers/zorg-os.jpg' }
  ];
  const siteUrl = s => 'https://' + s.host + (s.path || '/');
  const SEED = SITES.map(s => ({ title: s.title, url: siteUrl(s) }));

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

  // A link he deleted on purpose must stay deleted. mergeDefaults tops the list up with our own
  // sites on every open, so without this list a deleted site walks straight back in and the
  // delete looks like it never saved. Only an explicit "رجّع المواقع" in the menu clears it.
  function getDismissed() {
    try {
      const raw = JSON.parse(localStorage.getItem(DISMISS_KEY) || '[]');
      return Array.isArray(raw) ? raw.filter(x => typeof x === 'string') : [];
    } catch { return []; }
  }
  function setDismissed(list) {
    try { localStorage.setItem(DISMISS_KEY, JSON.stringify(list.slice(-100))); } catch {}
  }
  function isSeedUrl(url) {
    const c = canon(url);
    return SITES.some(s => canon(siteUrl(s)) === c);
  }
  function dismiss(url) {
    if (!isSeedUrl(url)) return;              // only the seeded sites can come back
    const c = canon(url), list = getDismissed();
    if (!list.some(x => canon(x) === c)) { list.push(c); setDismissed(list); }
  }
  function undismiss(url) {
    const c = canon(url), list = getDismissed();
    const next = list.filter(x => canon(x) !== c);
    if (next.length !== list.length) setDismissed(next);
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
  function safeUrl(u) { try { const p = new URL(u); return /^(https?|file|capacitor|ionic|app|blob):$/.test(p.protocol) ? p.href : ''; } catch { return ''; } }

  // facebook and instagram publish no og:image, but both expose the page's own picture:
  // facebook through the graph picture endpoint (a 302 to the real image, no token), instagram
  // through the profile picture inside its embed page. Both fall back to the designed cover.
  function pageHandle(url) {
    let u;
    try { u = new URL(url); } catch (e) { return ''; }
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    const id = u.searchParams.get('id');
    if (/profile\.php$/.test(u.pathname) && id && /^\d+$/.test(id)) return id;
    const skip = ['profile.php', 'pages', 'groups', 'watch', 'reel', 'reels', 'video', 'videos',
      'events', 'marketplace', 'gaming', 'stories', 'story', 'photo', 'photos', 'share', 'sharer',
      'login', 'help', 'policies', 'business', 'p', 'explore', 'accounts', 'about', 'ads'];
    const seg = u.pathname.split('/').filter(Boolean);
    if (!seg.length) return '';
    const h = decodeURIComponent(seg[0]);
    if (skip.indexOf(h.toLowerCase()) >= 0) return '';
    if (!/^[A-Za-z0-9._-]{2,60}$/.test(h)) return '';
    return h;
  }
  const FB_PIC = h => 'https://graph.facebook.com/' + encodeURIComponent(h) + '/picture?type=large&width=720&height=720';

  // the cover that ships with the app for one of our own pages: longest host+path wins,
  // so /zorg-os never swallows /zorg-os/tour/linguini
  function bundledFor(url) {
    let key;
    try {
      const u = new URL(url);
      key = (u.hostname.replace(/^www\./, '') + u.pathname).toLowerCase().replace(/\/+$/, '');
    } catch { return ''; }
    let hit = null, len = -1;
    for (const s of SITES) {
      const pre = (s.host + (s.path || '')).toLowerCase();
      if ((key === pre || key.startsWith(pre + '/')) && pre.length > len) { hit = s; len = pre.length; }
    }
    return hit ? new URL(hit.cover, location.href).href : '';
  }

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
  /* ---------------- hosts that never hand out a picture ----------------
     facebook, instagram, tiktok and linkedin answer a server with a title and nothing else:
     there is no picture to fetch and there never will be. Those cards get a designed cover in
     the house style with the platform's own mark, which is a finished state, not a failure. */
  const PLATFORMS = [
    { id: 'facebook',  test: /(^|\.)(facebook|fb)\.(com|me)$/i },
    { id: 'instagram', test: /(^|\.)instagram\.com$/i },
    { id: 'tiktok',    test: /(^|\.)tiktok\.com$/i },
    { id: 'linkedin',  test: /(^|\.)linkedin\.com$/i }
  ];
  const MARKS = {
    facebook: '<svg viewBox="0 0 24 24" fill="none"><path d="M15.2 8.6V6.9c0-.9.3-1.4 1.5-1.4h1.6V2.4c-.3 0-1.4-.1-2.6-.1-2.6 0-4.3 1.5-4.3 4.3v2h-2.8v3.1h2.8V21h3.8v-9.3h2.8l.4-3.1h-3.2z" fill="currentColor"/></svg>',
    instagram: '<svg viewBox="0 0 24 24" fill="none"><rect x="3.1" y="3.1" width="17.8" height="17.8" rx="5.2" stroke="currentColor" stroke-width="1.7"/><circle cx="12" cy="12" r="4.2" stroke="currentColor" stroke-width="1.7"/><circle cx="17.2" cy="6.9" r="1.25" fill="currentColor"/></svg>',
    tiktok: '<svg viewBox="0 0 24 24" fill="none"><path d="M13.6 3.2c.4 2.5 2 4.1 4.5 4.3v2.9c-1.7 0-3.1-.5-4.5-1.6v6.2c0 3.2-2.3 5.6-5.5 5.6-3 0-5.4-2.4-5.4-5.4 0-3.1 2.4-5.5 5.4-5.5.3 0 .6 0 .9.1v3c-.3-.1-.6-.2-.9-.2-1.4 0-2.4 1.1-2.4 2.5 0 1.5 1 2.5 2.4 2.5 1.5 0 2.5-1.1 2.5-2.7V3.2h3z" fill="currentColor"/></svg>',
    linkedin: '<svg viewBox="0 0 24 24" fill="none"><rect x="3.1" y="3.1" width="17.8" height="17.8" rx="3.6" stroke="currentColor" stroke-width="1.7"/><path d="M7.7 10.1v6.6M7.7 7.2v.1M11.7 16.7v-6.6m0 2.5c0-1.5 1-2.6 2.4-2.6 1.5 0 2.4 1 2.4 2.8v3.9" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>'
  };
  function platformOf(url) {
    try {
      const h = new URL(url).hostname.replace(/^www\./i, '');
      const p = PLATFORMS.find(x => x.test.test(h));
      return p ? p.id : '';
    } catch { return ''; }
  }
  // a facebook url has no title to fetch: facebook.com/zorgmedia -> "zorgmedia"
  function slugTitle(url) {
    try {
      const u = new URL(url);
      const host = u.hostname.replace(/^www\./i, '').toLowerCase();
      const id = u.searchParams.get('id');
      // a facebook profile link carries no name: show the id, never the word profile.php
      if (/profile\.php$/i.test(u.pathname) && id) return id;
      if (/facebook\.com$/.test(host) && /^\/(share|p|reel|reels|story|permalink\.php)/i.test(u.pathname)) return 'فيسبوك';
      const seg = u.pathname.split('/').filter(Boolean).pop() || host;
      return decodeURIComponent(seg).replace(/[-_+]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
    } catch { return ''; }
  }

  /* ---------------- pictures ----------------
     The order below is deliberate. Nothing in it can hang the card, and nothing in it needs a
     key or a paid plan:
       1. microlink's embed url is the page's own og:image, served as a bare <img> - no fetch,
          no CORS, no key, about 0.3-0.7 s.
       2. the page's own html through the keyless jina reader - og:image, title, description.
          Free, about 0.5 s, and it keeps working when microlink's small daily quota is spent.
       3. a real screenshot (thum.io) for a page that publishes no picture.
       0. for our own pages, the cover file that ships in this repo - no request at all.
       4. the branded placeholder - never a blank card and never a bare letter.
     A step that fails returns without touching a picture that already loaded. */

  const MICRO = u => 'https://api.microlink.io/?url=' + encodeURIComponent(u);
  const MICRO_IMG = u => MICRO(u) + '&embed=image.url';
  const THUM = u => 'https://image.thum.io/get/width/800/crop/600/' + u;
  const READERS = [u => ['https://r.jina.ai/' + u, { 'X-Return-Format': 'html' }]];
  const RANK = { bundle: 0, shot: 1, og: 2 };

  function withTimeout(promise, ms) {
    return new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error('timeout')), ms);
      promise.then(v => { clearTimeout(t); res(v); }, e => { clearTimeout(t); rej(e); });
    });
  }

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

  // resolves with {ok, w, h}; never rejects, never takes longer than ms
  function imgLoads(url, ms) {
    return new Promise(done => {
      if (!url) return done({ ok: false, w: 0, h: 0 });
      const im = new Image();
      let settled = false;
      const finish = ok => { if (!settled) { settled = true; clearTimeout(timer); done({ ok, w: im.naturalWidth, h: im.naturalHeight }); } };
      const timer = setTimeout(() => finish(false), ms || 8000);
      im.onload = () => finish(im.naturalWidth > 2 && im.naturalHeight > 2);
      im.onerror = () => finish(false);
      im.referrerPolicy = 'no-referrer';
      im.src = url;
    });
  }

  // the page's own html: og:image, title, description. Free, keyless, 20 reads a minute.
  async function readMeta(url) {
    for (const read of READERS) {
      const [u, headers] = read(url);
      try {
        const res = await withTimeout(fetch(u, { headers: headers || {} }), 7000);
        if (!res || !res.ok) continue;
        const html = await res.text();
        if (!html || html.length < 200) continue;
        return { title: pickTitle(html), description: pickDesc(html), image: pickOg(html, url) };
      } catch {}
    }
    return null;
  }

  // title, description and picture in one request, when the card has no title yet
  async function microMeta(url) {
    try {
      const res = await withTimeout(fetch(MICRO(url)), 6000);
      if (!res || !res.ok) return null;
      const j = await res.json();
      const d = (j && j.data) || {};
      return {
        title: d.title || '',
        description: d.description || '',
        image: (d.image && (d.image.url || d.image)) || ''
      };
    } catch { return null; }
  }

  function applyText(link, m) {
    if (!m) return;
    let changed = false;
    if (!link.locked && m.title && (!link.title || link.title === link.host)) { link.title = m.title.trim(); changed = true; }
    if (m.description && !link.desc) { link.desc = m.description.trim(); changed = true; }
    if (changed) { persist(); paint(link.id); }
  }

  // only ever called with a url that just loaded; a better kind may replace a worse one
  function setPicture(link, url, kind) {
    const clean = safeUrl(url);
    if (!clean) return false;
    if (link.image === clean) return false;
    if (link.image && (RANK[kind] || 0) <= (RANK[link.imgKind] || 0)) return false;
    link.image = clean;
    link.imgKind = kind;
    link.shotAt = kind === 'shot' ? Date.now() : 0;
    link.status = 'ready';
    persist();
    paint(link.id);
    return true;
  }

  async function resolve(link) {
    if (!link || link._busy) return;
    if (!state.links.some(x => x.id === link.id)) return;
    link._busy = true;
    if (!link.image) link.status = 'loading';
    paint(link.id);

    // hosts that block every preview service: no picture exists, so do not waste a request
    const plat = platformOf(link.url);
    if (plat) {
      link.platform = plat;
      // these pages carry no og:image, but facebook and instagram both expose the page's own
      // picture. If it does not come, the designed cover stays as the finished state.
      // facebook exposes the page's own picture through the graph endpoint, no token needed.
      // instagram does not: the only thing it hands back without one is a signed 150x150
      // thumbnail, which is soft at card size - so instagram keeps the designed cover.
      if (plat === 'facebook') {
        const handle = pageHandle(link.url);
        if (handle) {
          const pic = FB_PIC(handle);
          const r = await imgLoads(pic, 8000);
          if (r.ok) setPicture(link, pic, 'og');
        }
      }
      if (!link.title) {
        const m = await microMeta(link.url);          // title only; these pages carry no picture
        if (m) applyText(link, m);
      }
      if (!link.title) link.title = slugTitle(link.url) || hostOf(link.url);
      link._busy = false;
      link.status = 'ready';
      persist();
      paint(link.id);
      return;
    }

    // our own pages: the cover ships with the app, so the card has its picture at once,
    // before a single request goes out
    const bundled = bundledFor(link.url);
    if (bundled && !isRealImage(link.image)) setPicture(link, bundled, 'bundle');

    let read = false;          // did any service manage to read the page at all?
    const jobs = [];

    // a) the page's own picture, as a bare image
    if (!bundled) jobs.push((async () => {
      const u = MICRO_IMG(link.url);
      const r = await imgLoads(u, 9000);
      if (r.ok) { read = true; setPicture(link, u, 'og'); }
    })());

    // b) the page html: picture, title, description
    jobs.push((async () => {
      const m = await readMeta(link.url);
      if (!m) return;
      read = true;
      applyText(link, m);
      if (m.image) {
        const r = await imgLoads(m.image, 7000);
        if (r.ok) setPicture(link, m.image, 'og');
      }
    })());

    // c) one microlink call for title + description when the card has neither
    if (!bundled) jobs.push((async () => {
      if (link.locked || (link.title && link.desc)) return;
      const m = await microMeta(link.url);
      if (!m) return;
      read = true;
      applyText(link, m);
      if (m.image && !link.image) {
        const r = await imgLoads(m.image, 7000);
        if (r.ok) setPicture(link, m.image, 'og');
      }
    })());

    await Promise.allSettled(jobs);

    // one more try at the page's own picture before falling back to a screenshot:
    // the readers are rate limited and a burst of links can push one out.
    if (!link.image && read) {
      await new Promise(r => setTimeout(r, 2500));
      const m = await readMeta(link.url);
      if (m && m.image) {
        const r = await imgLoads(m.image, 7000);
        if (r.ok) setPicture(link, m.image, 'og');
      }
    }

    // d) a page that publishes no picture: a real screenshot, never a thumbnail.
    //    If nothing could read the page at all, the link is probably dead and a screenshot
    //    would only be the browser's error page - the branded placeholder is better.
    if (!link.image && read) {
      for (const u of [THUM(link.url)]) {
        const r = await imgLoads(u, 9000);
        if (r.ok && r.w >= 500) { setPicture(link, u, 'shot'); break; }
      }
    }

    link._busy = false;
    link.tries = (link.tries || 0) + 1;
    if (!link.image) link.status = 'partial';
    if (!link.locked && !link.title) link.title = hostOf(link.url);
    persist();
    paint(link.id);
  }

  // the card's own retry control: one tap, no page reload, nothing else on the screen is lost
  function retryLink(link) {
    if (!link) return;
    link._busy = false;
    link._autoRetried = false;
    link.tries = 0;
    toast('بنجيب الصورة تاني…');
    resolve(link);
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
  const COPY_SVG = '<svg viewBox="0 0 24 24" fill="none"><rect x="8.5" y="8.5" width="11" height="11" rx="2.4" stroke="currentColor" stroke-width="1.7"/><path d="M15.5 5.5A2 2 0 0 0 13.6 4H6.4A2.4 2.4 0 0 0 4 6.4v7.2a2 2 0 0 0 1.5 1.9" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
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
          <svg class="fb-art" viewBox="0 0 300 170" preserveAspectRatio="none" aria-hidden="true">
            <g fill="none" stroke="#FF6A2B" stroke-width="0.8" stroke-opacity="0.30">
              <path d="M28 -6 V58 H122 V86"/><path d="M78 -6 V44 H128 V86"/><path d="M150 -6 V66 H134 V86"/>
              <path d="M222 -6 V50 H140 V86"/><path d="M272 -6 V68 H148 V86"/>
            </g>
            <circle cx="133" cy="88" r="1.9" fill="#FFC0A0"/>
            <circle cx="133" cy="88" r="9" fill="none" stroke="#FF6A2B" stroke-opacity="0.38" stroke-width="0.8"/>
          </svg>
          <div class="fb-mark" aria-hidden="true"></div>
          <div class="fb-name"></div>
          <div class="fb-host"></div>
        </div>
        <button class="cover-retry" type="button" aria-label="جرّب تجيب الصورة تاني" title="جرّب تاني" hidden><svg viewBox="0 0 24 24" fill="none"><path d="M20 12a8 8 0 1 1-2.3-5.6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M20 4v4.5h-4.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        <span class="chip"><img alt="" referrerpolicy="no-referrer"><span></span></span>
      </a>
      <div class="body">
        <div class="nohdr"><span class="mono2"></span><span class="host2"></span></div>
        <h3 class="title"></h3>
        <div class="meta"><span class="time"></span><span class="sep">·</span><span class="host-sm"></span></div>
        <div class="acts">
          <button class="btn-qr" type="button">${QR_SVG}<span>QR</span></button>
          <span class="spacer"></span>
          <button class="icon-btn copy" type="button" title="انسخ اللينك" aria-label="انسخ اللينك">${COPY_SVG}</button>
          <a class="icon-btn open" href="${escapeAttr(safeUrl(l.url))}" target="_blank" rel="noopener noreferrer" title="افتح">${EXT_SVG}</a>
          <button class="icon-btn del" type="button" title="حذف">${DEL_SVG}</button>
        </div>
      </div>`;
    return el;
  }

  // a latin handle like @zorgmedia has to keep its @ in front: in an RTL box the browser
  // moves it to the end and the name reads backwards
  function bidiDir(txt) { return /[\u0600-\u06FF]/.test(String(txt || '')) ? 'rtl' : 'ltr'; }
  // the attribute alone loses to any stylesheet rule, so set the property inline as well
  function setDir(el, txt) {
    if (!el) return;
    const d = bidiDir(txt);
    el.setAttribute('dir', d);
    el.style.direction = d;
    el.style.unicodeBidi = d === 'ltr' ? 'isolate' : 'normal';
  }

  function escapeAttr(s) { return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }

  function fillCard(el, l) {
    el.classList.toggle('loading', l.status === 'loading');
    const sh = shortHost(l.host);
    const ttl = (l.title || '').trim() || sh || 'لينك';
    const tEl = $('.title', el);
    tEl.textContent = ttl;
    setDir(tEl, ttl);
    const named = ttl !== sh && ttl !== l.host;
    el.classList.toggle('named', named);
    tEl.classList.toggle('title-dup', !named);
    $('.time', el).textContent = timeAgo(l.ts);
    $('.host-sm', el).textContent = shortHost(l.host);
    $('.fb-host', el).textContent = shortHost(l.host);
    const fbName = (l.title || '').trim() || shortHost(l.host);
    $('.fb-name', el).textContent = fbName;
    setDir($('.fb-name', el), fbName);
    const markEl = $('.fb-mark', el);
    const mark = MARKS[l.platform || platformOf(l.url)] || '';
    if (markEl.innerHTML !== mark) markEl.innerHTML = mark;
    el.classList.toggle('has-mark', !!mark);

    const shot = $('.shot', el);
    const fb = $('.cover-fb', el);
    const retryBtn = $('.cover-retry', el);

    // the key is kept on the card element, not on the link: render() builds a fresh element
    // every time, and a link level cache made the new element skip its src - which is how a
    // card lost a picture that was already there.
    const key = (l.image || '') + '|' + l.url;
    if (el.dataset.imgKey !== key) {
      el.dataset.imgKey = key;
      if (l.image) {
        shot.style.display = '';
        // the designed cover stays underneath until the picture has actually decoded, so a
        // picture that never arrives leaves a finished cover, never an empty rectangle
        fb.style.display = 'grid';
        shot.classList.remove('on');
        shot.onload = () => {
          shot.classList.add('on');
          fb.style.display = 'none';
          retryBtn.hidden = true;
          el.classList.remove('loading');
        };
        shot.onerror = () => {
          // a stored picture that will not load on this device: keep it, try the chain once more
          shot.classList.remove('on');
          shot.style.display = 'none';
          fb.style.display = 'grid';
          retryBtn.hidden = false;
          if (!l._autoRetried) { l._autoRetried = true; resolve(l); }
        };
        shot.src = l.image;
      } else {
        shot.classList.remove('on');
        shot.style.display = 'none';
        fb.style.display = 'grid';
        // a platform cover is a finished state: there is no picture to retry for
        retryBtn.hidden = !!l.platform && !!l.title;
      }
    }

    // the retry control follows the card's real state on every paint, not just when the
    // picture changes: hidden while it is trying, hidden when a picture is showing, hidden on a
    // platform cover (a finished state, nothing to retry for), visible only when the chain gave up
    const showing = !!l.image && shot.style.display !== 'none';
    retryBtn.hidden = showing || (!!l.platform && !!l.title) || l.status === 'loading';

    el.classList.remove('noimg');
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

  // the retry control on a cover: one tap re-runs the chain for that card only
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('.cover-retry');
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    const el = b.closest('.card');
    const l = el && state.links.find(x => x.id === el.dataset.id);
    if (l) retryLink(l);
  }, true);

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
  // ten templates live in qr-tpl.js; the choice is remembered per device
  const QR_TPL_KEY = 'link.qr.tpl';
  let qrTpl = 'night';
  try { const v = localStorage.getItem(QR_TPL_KEY); if (v && window.QRTPL && QRTPL.T.some(t => t.id === v)) qrTpl = v; } catch (e) {}

  function setQrTpl(id) {
    if (!window.QRTPL || !QRTPL.T.some(t => t.id === id)) return;
    qrTpl = id;
    try { localStorage.setItem(QR_TPL_KEY, id); } catch (e) {}
    paintTplStrip();
    if (qrCurrent) qrMake(qrCurrent);
    if (sheetLink) drawQr($('#sheetCanvas'), sheetLink.url, sheetQrSize());
  }

  function drawQr(canvas, text, cssSize) {
    if (window.QRTPL) {
      const host = hostOf(text);
      QRTPL.draw(canvas, text, qrTpl, cssSize, { caption: false, host, url: text.replace(/^https?:\/\//, '') });
      return;
    }
    // a stale qr-tpl.js must never leave the sheet empty: plain code, same quiet zone
    const qr = qrcode(0, 'M');
    qr.addData(text, 'Byte');
    qr.make();
    const n = qr.getModuleCount(), quiet = 4, total = n + quiet * 2;
    const dpr = Math.min(3, Math.max(2, window.devicePixelRatio || 1));
    const cell = Math.floor((cssSize * dpr) / total);
    const size = cell * total;
    canvas.width = size; canvas.height = size;
    canvas.style.width = (size / dpr) + 'px'; canvas.style.height = (size / dpr) + 'px';
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#08090A';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      if (qr.isDark(r, c)) ctx.fillRect((c + quiet) * cell, (r + quiet) * cell, cell, cell);
    }
  }

  function sheetQrSize() { return Math.min(300, Math.max(200, window.innerWidth - 150)); }

  // One strip, two mount points: the card sheet and the QR tab. Same buttons, same thumbnails,
  // same selected state, and the choice is shared because both read the one qrTpl variable.
  // A stale qr-tpl.js must not leave the strip empty: without QRTPL we still show one chip so
  // there is always something to pick.
  function paintTplStrip() {
    const wraps = $$('[data-tpls]');
    if (!wraps.length) return;
    const list = (window.QRTPL && Array.isArray(QRTPL.T) && QRTPL.T.length)
      ? QRTPL.T
      : [{ id: 'night', name: 'ليلي' }];
    wraps.forEach(wrap => {
      if (!wrap.children.length) {
        list.forEach(t => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'tpl';
          b.dataset.tpl = t.id;
          b.setAttribute('role', 'tab');
          const cv = document.createElement('canvas');
          b.appendChild(cv);
          const sp = document.createElement('span');
          sp.textContent = t.name;
          b.appendChild(sp);
          if (window.QRTPL) QRTPL.draw(cv, 'https://links', t, 42, { caption: false });
          wrap.appendChild(b);
        });
      }
      [...wrap.children].forEach(b => b.setAttribute('aria-selected', String(b.dataset.tpl === qrTpl)));
    });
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

    ctx.fillStyle = '#08090A';
    ctx.fillRect(0, 0, W, H);
    const g = ctx.createRadialGradient(W * 0.5, -120, 60, W * 0.5, -120, 900);
    g.addColorStop(0, 'rgba(255,106,43,0.15)');
    g.addColorStop(1, 'rgba(255,106,43,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

    try { if (document.fonts && document.fonts.ready) await document.fonts.ready; } catch (e) {}

    ctx.textAlign = 'center';
    ctx.fillStyle = '#F4F5F6';
    ctx.font = '600 58px "IBM Plex Sans Arabic", sans-serif';
    ctx.fillText('links', W / 2, 120);
    ctx.fillStyle = '#FF6A2B';
    ctx.beginPath(); ctx.arc(W / 2 + 78, 100, 7, 0, Math.PI * 2); ctx.fill();

    // the code, drawn in whichever template he picked
    const code = document.createElement('canvas');
    QRTPL.draw(code, url, qrTpl, 880, { caption: false, dpr: 1, host: hostOf(url) });
    const cw = code.width, ch = code.height;
    const ox = Math.round((W - cw) / 2), oy = 200;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 60; ctx.shadowOffsetY = 24;
    ctx.drawImage(code, ox, oy, cw, ch);
    ctx.restore();

    const host = hostOf(url);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#E9EBEC';
    ctx.font = '600 40px "IBM Plex Sans Arabic", sans-serif';
    ctx.fillText(host, W / 2, oy + ch + 84);

    ctx.fillStyle = '#6B7075';
    ctx.font = '400 26px "IBM Plex Sans Arabic", sans-serif';
    let shown = url.replace(/^https?:\/\//, '');
    while (ctx.measureText(shown).width > W - 200 && shown.length > 8) shown = shown.slice(0, -2);
    if (shown !== url.replace(/^https?:\/\//, '')) shown = shown.trimEnd() + '…';
    ctx.fillText(shown, W / 2, oy + ch + 128);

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
    paintTplStrip();
    drawQr($('#sheetCanvas'), link.url, sheetQrSize());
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
    incoming.forEach(raw => { const u = extractUrl(raw.url); if (u) undismiss(u); });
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
      if (act === 'restore') restoreDefaults();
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
      if (e.target.closest('.copy')) { copy(link.url); return; }
      if (e.target.closest('.del')) { removeLink(link.id); return; }
    };
    $('#grid').addEventListener('click', onCardClick);
    $('#pinsTrack').addEventListener('click', onCardClick);

    $('#sheet').addEventListener('click', e => {
      if (e.target.dataset.close) closeSheet();
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#sheet').hidden) closeSheet(); });
    $('#sheetDownload').addEventListener('click', () => sheetLink && downloadQr(sheetLink.url));
    document.addEventListener('click', e => {
      const b = e.target.closest && e.target.closest('[data-tpls] .tpl');
      if (b && b.dataset.tpl) setQrTpl(b.dataset.tpl);
    });
    $('#sheetCopy').addEventListener('click', () => sheetLink && copy(sheetLink.url));
  }

  // one copy path for the whole app: the async clipboard first, the old execCommand path when
  // the api is missing, refused, or never answers at all - and a message either way, never silence
  function copy(text) {
    if (!text) { toast('مفيش لينك أنسخه'); return; }
    let finished = false;
    const done = () => { if (finished) return; finished = true; toast('اللينك اتنسخ'); };
    const legacy = () => {
      if (finished) return;
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { ta.setSelectionRange(0, ta.value.length); } catch (e) {}
      let copied = false;
      try { copied = document.execCommand('copy'); } catch (e) { copied = false; }
      ta.remove();
      if (copied) done(); else { finished = true; toast('مش عارف أنسخ اللينك ده'); }
    };
    if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) {
      const timer = setTimeout(legacy, 1200);   // an api that neither resolves nor rejects must not hang
      navigator.clipboard.writeText(text).then(
        function () { clearTimeout(timer); done(); },
        function () { clearTimeout(timer); legacy(); }
      );
    } else legacy();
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
    dismiss(gone.url);                 // so the boot top-up cannot bring it back
    persist(); render();
    toast('اللينك اتشال', 'رجّعه', () => {
      undismiss(gone.url);
      state.links.splice(i, 0, gone);
      persist(); render();
    });
  }

  // the one way a deleted site comes back: he asks for it
  function restoreDefaults() {
    setDismissed([]);
    const added = mergeDefaults();
    persist(); render();
    toast(added ? 'رجّعت ' + added + ' من مواقعك' : 'كل المواقع موجودة');
  }

  // top the list up with our own sites: one he does not have is added with its cover and its
  // name; one he has is left exactly as it is - never duplicated, never renamed over him.
  function mergeDefaults() {
    const have = new Set(state.links.map(l => canon(l.url)));
    const gone = new Set(getDismissed().map(canon));   // he deleted these: never seed them again
    let added = 0;
    SITES.forEach((s, i) => {
      const url = siteUrl(s);
      if (have.has(canon(url))) return;
      if (gone.has(canon(url))) return;
      state.links.push({
        id: uid(), url, host: hostOf(url), title: s.title, locked: true,
        image: new URL(s.cover, location.href).href, imgKind: 'bundle',
        icon: '', desc: '', site: '', ts: Date.now() - (i + 1) * 60000,
        status: 'ready', tries: 0
      });
      added++;
    });
    if (added) persist();
    return added;
  }

  /* ---------------- boot ---------------- */
  load();
  mergeDefaults();
  // on every open: fill what has no picture, and re-check a screenshot once a day.
  // a picture that already works is never cleared - a failed lookup may not overwrite it.
  (function repairImages() {
    state.links.forEach(l => {
      if (!isRealImage(l.image)) { l.image = ''; l.imgKind = ''; l.status = 'loading'; }
      const b = bundledFor(l.url);
      if (b && !isRealImage(l.image)) { l.image = b; l.imgKind = 'bundle'; l.status = 'ready'; }
      if (l.image && l.imgKind === 'shot' && l.shotAt && Date.now() - l.shotAt > 864e5) {
        l.status = 'loading';          // stale screenshot: look again, but keep showing it meanwhile
        l.stale = true;
      }
    });
  })();

  // the version stamp runs once per build. It only marks pictureless links for another look -
  // it never clears an image, and it writes itself back, so it cannot re-fire on every open.
  (function metaVersion() {
    let seen = '';
    try { seen = localStorage.getItem(META_KEY) || ''; } catch (e) {}
    if (seen === META_V) return;
    state.links.forEach(l => { if (!isRealImage(l.image)) l.status = 'loading'; });
    try { localStorage.setItem(META_KEY, META_V); } catch (e) {}
  })();

  wire();
  setLayout(getLayout(), true);
  paintTplStrip();     // both strips are in the page from the start, so paint them at boot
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
      .filter(l => l.status === 'loading' || l.stale || !isRealImage(l.image))
      .slice(0, 12);
    todo.forEach(l => { l.stale = false; resolve(l); });
  });
})();
