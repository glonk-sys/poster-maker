// ===== State & Elements =====
const $ = (s) => document.querySelector(s);
const statusEl = $('#status');
const canvas = $('#posterCanvas');
const ctx = canvas.getContext('2d');

const sizes = {
  Web: { w: 1600, h: 2000 },
  A4:  { w: 2480, h: 3508 },
  A3:  { w: 3508, h: 4961 },
  Square: { w: 3000, h: 3000 },
};

const isSpotify    = (u) => /(^|\.)open\.spotify\.com\//i.test(u);
const isSoundCloud = (u) => /soundcloud\.com\//i.test(u);
const isYouTube    = (u) => /(youtube\.com|youtu\.be|music\.youtube\.com)\//i.test(u);
const isYTMusic    = (u) => /music\.youtube\.com\//i.test(u);

let state = {
  link: '', title: '', artist: '', coverRaw: '', cover: '', provider: '',
  layout: 'vinyl', sizeKey: 'Web',
  font: "Inter, ui-sans-serif, system-ui",
  textColor: '#ffffff', accent: '#7c3aed',
  titleSize: 72, artistSize: 28, align: 'left', track: -2,
  border: 16, radius: 24, bleed: true,
  coverScale: 1.00,
  showQR: true, qrSize: 112,
  palette: { avg: '#222', vibrant: '#7c3aed' },
  useProxy: true,
};

const el = {
  link: $('#inpLink'), load: $('#btnLoad'),
  file: $('#inpFile'), imgUrl: $('#inpImgUrl'), setImg: $('#btnSetImg'),
  proxy: $('#chkProxy'),

  size: $('#selSize'), layout: $('#selLayout'),
  bleed: $('#chkBleed'), radiusR: $('#rngRadius'), lblRadius: $('#lblRadius'),
  borderR: $('#rngBorder'), lblBorder: $('#lblBorder'),

  font: $('#selFont'), textColor: $('#inpTextColor'), accent: $('#inpAccent'),

  title: $('#inpTitle'), artist: $('#inpArtist'),
  titleR: $('#rngTitle'), artistR: $('#rngArtist'),
  lblTitle: $('#lblTitleSize'), lblArtist: $('#lblArtistSize'),

  align: $('#selAlign'), track: $('#rngTrack'),
  coverScaleR: $('#rngCoverScale'), lblCoverScale: $('#lblCoverScale'),
  showQR: $('#chkQR'), qrR: $('#rngQR'),

  export: $('#btnExport'),
};

// ===== Proxies & fetch helpers =====
function proxyWeserv(raw) {
  try { const u = new URL(raw); return 'https://images.weserv.nl/?url=' + encodeURIComponent(u.host + u.pathname + (u.search||'')) + '&w=1600&h=1600&fit=cover'; }
  catch { return raw; }
}
function proxyWsrv(raw) {
  try { const u = new URL(raw); return 'https://wsrv.nl/?url=' + encodeURIComponent(u.host + u.pathname + (u.search||'')) + '&w=1600&h=1600&fit=cover'; }
  catch { return raw; }
}
function tryLoadImage(url, timeoutMs = 8000) {
  return new Promise((resolve) => {
    const img = new Image();
    let done = false;
    const finish = ok => { if (!done) { done = true; resolve(ok); } };
    const t = setTimeout(() => finish(false), timeoutMs);
    img.onload = () => { clearTimeout(t); finish(true); };
    img.onerror = () => { clearTimeout(t); finish(false); };
    img.crossOrigin = 'anonymous';
    img.src = url;
  });
}
async function resolveCoverUrl(rawUrl, preferProxy = true) {
  if (!rawUrl) return '';
  const list = preferProxy
    ? [proxyWeserv(rawUrl), proxyWsrv(rawUrl), rawUrl]
    : [rawUrl, proxyWeserv(rawUrl), proxyWsrv(rawUrl)];
  for (const u of list) { try { if (await tryLoadImage(u)) return u; } catch {} }
  return rawUrl;
}

// robust OG fetch: tests https + http paths
async function fetchOG(url) {
  const stripped = url.replace(/^https?:\/\//i, '');
  const tries = [
    'https://r.jina.ai/http/https://' + stripped,
    'https://r.jina.ai/http/http://'  + stripped,
  ];
  let txt = '';
  for (const prox of tries) {
    try {
      const res = await fetch(prox, { redirect: 'follow' });
      if (res.ok) { txt = await res.text(); break; }
    } catch {}
  }
  if (!txt) return { image:'', title:'', desc:'' };
  const pick = (re) => { const m = txt.match(re); return m ? m[1] : ''; };
  const image = pick(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i);
  const title = pick(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
  const desc  = pick(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i);
  return { image, title, desc };
}

function extractYouTubeId(url) {
  try {
    const u = new URL(url);
    if (u.hostname === 'youtu.be') return u.pathname.slice(1);
    if (u.searchParams.get('v')) return u.searchParams.get('v');
    const m  = u.pathname.match(/\/shorts\/([\w-]{6,})/); if (m) return m[1];
    const m2 = u.pathname.match(/\/embed\/([\w-]{6,})/);  if (m2) return m2[1];
  } catch {}
  const m3 = (url || '').match(/(?:v=|youtu\.be\/)([\w-]{6,})/);
  return m3 ? m3[1] : null;
}

async function fetchMeta(url) {
  try {
    if (isSpotify(url)) {
      const og = await fetchOG(url);
      let author = '';
      if (og.desc) {
        const m = og.desc.match(/by\s+([^·|]+)|By\s+([^·|]+)/);
        author = (m && (m[1]||m[2])) ? (m[1]||m[2]).trim() : '';
      }
      return { title: og.title || '', author, image: og.image || '', provider: 'Spotify' };
    }
    if (isSoundCloud(url)) {
      const og = await fetchOG(url);
      let author = '';
      if (og.desc) {
        const m = og.desc.match(/by\s+([^·|]+)|By\s+([^·|]+)/);
        author = (m && (m[1]||m[2])) ? (m[1]||m[2]).trim() : '';
      }
      return { title: og.title || '', author, image: og.image || '', provider: 'SoundCloud' };
    }
    if (isYTMusic(url)) {
      const og = await fetchOG(url);
      return { title: og.title || '', author: '', image: og.image || '', provider: 'YouTube Music' };
    }
    if (isYouTube(url)) {
      const id = extractYouTubeId(url);
      const img = id ? `https://i.ytimg.com/vi/${id}/maxresdefault.jpg` : '';
      let title = '', author = '';
      try {
        const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(url));
        if (r.ok) { const j = await r.json(); title = j.title || ''; author = j.author_name || ''; }
      } catch {}
      return { title, author, image: img, provider: 'YouTube' };
    }
  } catch (e) {
    console.warn('fetchMeta error', e);
  }
  return null;
}

// ===== Color palette =====
function extractColors(src, cb) {
  if (!src) { cb({ avg: '#222', vibrant: '#7c3aed' }); return; }
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    try {
      const c = document.createElement('canvas'); c.width = 80; c.height = 80;
      const cx = c.getContext('2d'); cx.drawImage(img, 0, 0, 80, 80);
      const d = cx.getImageData(0, 0, 80, 80).data;
      let r=0,g=0,b=0,n=0; const buckets = new Map();
      for (let i=0;i<d.length;i+=4) {
        const R=d[i],G=d[i+1],B=d[i+2],A=d[i+3];
        if (A<200) continue;
        r+=R; g+=G; b+=B; n++;
        const key=`${R>>4},${G>>4},${B>>4}`; buckets.set(key,(buckets.get(key)||0)+1);
      }
      const avg=`rgb(${Math.round(r/n)||30}, ${Math.round(g/n)||30}, ${Math.round(b/n)||30})`;
      let topKey=null, topCount=-1;
      buckets.forEach((cnt,key)=>{ if(cnt>topCount){ topCount=cnt; topKey=key; } });
      let vibrant=avg;
      if (topKey) { const [rr,gg,bb] = topKey.split(',').map(v => (parseInt(v,10)<<4)+8); vibrant = `rgb(${rr}, ${gg}, ${bb})`; }
      cb({ avg, vibrant });
    } catch { cb({ avg: '#222', vibrant: '#7c3aed' }); }
  };
  img.onerror = () => cb({ avg: '#222', vibrant: '#7c3aed' });
  img.src = src;
}

// ===== Canvas helpers =====
function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, Math.min(w,h)/2));
  ctx.beginPath();
  ctx.moveTo(x+rr, y);
  ctx.arcTo(x+w, y,   x+w, y+h, rr);
  ctx.arcTo(x+w, y+h, x,   y+h, rr);
  ctx.arcTo(x,   y+h, x,   y,   rr);
  ctx.arcTo(x,   y,   x+w, y,   rr);
  ctx.closePath();
}
function drawCoverFit(ctx, img, x, y, w, h) {
  const ir = img.width / img.height, wr = w / h;
  let dw, dh, dx, dy;
  if (ir > wr) { dh = h; dw = dh * ir; dx = x + (w - dw)/2; dy = y; }
  else { dw = w; dh = dw / ir; dx = x; dy = y + (h - dh)/2; }
  ctx.drawImage(img, dx, dy, dw, dh);
}
function drawRoundedImage(ctx, img, x, y, w, h, r) {
  ctx.save(); roundRectPath(ctx, x, y, w, h, r); ctx.clip(); drawCoverFit(ctx, img, x, y, w, h); ctx.restore();
}
function fillTrackedText(ctx, text, x, y, trackingPx) {
  if (!trackingPx) { ctx.fillText(text, x, y); return; }
  let curX = x, adv;
  if (ctx.textAlign === 'center') curX = x - measureTracked(ctx, text, trackingPx)/2;
  if (ctx.textAlign === 'right')  curX = x - measureTracked(ctx, text, trackingPx);
  for (const ch of text) {
    ctx.fillText(ch, curX, y);
    adv = ctx.measureText(ch).width + trackingPx;
    curX += adv;
  }
}
function measureTracked(ctx, text, trackingPx) {
  let w = 0; for (const ch of text) w += ctx.measureText(ch).width + trackingPx; return w - trackingPx;
}
function loadImage(src, useCORS = true) {
  return new Promise((res, rej) => {
    const img = new Image();
    if (useCORS) img.crossOrigin = 'anonymous';
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = src;
  });
}

// ===== Main renderer =====
let coverImg = null;

async function render() {
  const { w:W, h:H } = sizes[state.sizeKey];
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }

  // background
  ctx.clearRect(0,0,W,H);
  if (state.layout === 'full-bleed' && coverImg) {
    drawCoverFit(ctx, coverImg, 0, 0, W, H);
  } else {
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, state.palette.avg);
    grad.addColorStop(1, state.accent || state.palette.vibrant);
    ctx.fillStyle = grad; ctx.fillRect(0,0,W,H);
  }

  // cover layouts
  if (coverImg) {
    if (state.layout === 'grid') {
      const pad = Math.round(W * 0.06);
      const cellW = (W - pad*2 - 2*8) / 3;
      const cellH = (H - pad*2 - 2*8) / 3;
      ctx.save(); ctx.globalAlpha = 0.85;
      for (let r=0;r<3;r++) for (let c=0;c<3;c++) {
        const x = pad + c*(cellW+8), y = pad + r*(cellH+8);
        drawRoundedImage(ctx, coverImg, x, y, cellW, cellH, 12);
      }
      ctx.restore();
    }
    if (state.layout === 'stripe') {
      const w = Math.round(W*0.86*state.coverScale);
      const h = Math.round(H*0.70*state.coverScale);
      const x = (W - w)/2, y = (H - h)/2;
      drawRoundedImage(ctx, coverImg, x, y, w, h, 24);
    }
    if (state.layout === 'vinyl') {
      const base = Math.min(W,H)*0.78;
      const side = Math.round(base*state.coverScale);
      const x = (W - side)/2, y = (H - side)/2;
      drawRoundedImage(ctx, coverImg, x, y, side, side, 24);
    }
  }

  // white border
  if (state.bleed && state.border > 0) {
    ctx.save();
    ctx.lineWidth = state.border*2;
    ctx.strokeStyle = '#ffffff';
    const r = Math.max(0, state.radius - state.border);
    roundRectPath(ctx, state.border, state.border, W - state.border*2, H - state.border*2, r);
    ctx.stroke();
    ctx.restore();
  }

  // text + QR
  const pad = 32 + state.border;
  const textX = (state.align === 'left') ? pad : (state.align === 'right' ? W - pad : W/2);
  const anchor = (state.align === 'left') ? 'left' : (state.align === 'right' ? 'right' : 'center');

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = 24; ctx.shadowOffsetY = 12;
  ctx.fillStyle = state.textColor;

  ctx.font = `800 ${state.titleSize}px ${state.font}`;
  ctx.textAlign = anchor; ctx.textBaseline = 'alphabetic';
  fillTrackedText(ctx, state.title || 'Album Title', textX, H - pad - state.artistSize - 8, state.track);

  ctx.font = `400 ${state.artistSize}px ${state.font}`;
  fillTrackedText(ctx, state.artist || 'Artist Name', textX, H - pad, state.track * 0.4);
  ctx.restore();

  if (state.showQR && state.link) {
    const qrData = await QRCode.toDataURL(state.link, { margin: 0, width: state.qrSize*2 });
    const qrImg = await loadImage(qrData, false);
    const s = state.qrSize;
    const x = W - pad - s, y = H - pad - s;
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    roundRectPath(ctx, x-12, y-12, s+24, s+24, 10); ctx.fill();
    ctx.drawImage(qrImg, x, y, s, s);
  }
}

// ===== Actions (race-protected) =====
let requestId = 0;

el.load.onclick = async () => {
  const my = ++requestId;
  const url = (el.link.value || '').trim();
  state.link = url;
  statusEl.textContent = 'Fetching metadata…';
  const info = await fetchMeta(url);
  if (my !== requestId) return;
  if (!info) { statusEl.textContent = "Couldn't read that link. Try another, or upload/paste image."; return; }

  state.title  = info.title  || state.title;
  state.artist = info.author || state.artist;
  state.coverRaw = info.image || state.coverRaw;

  statusEl.textContent = 'Resolving artwork…';
  const resolved = await resolveCoverUrl(state.coverRaw, state.useProxy);
  if (my !== requestId) return;
  state.cover = resolved;

  try { coverImg = await loadImage(state.cover, true); } catch { coverImg = null; }
  extractColors(state.cover, pal => { state.palette = pal; render(); });

  el.title.value = state.title;
  el.artist.value = state.artist;

  statusEl.textContent = `Loaded from ${info.provider}.`;
  render();
};

el.file.onchange = async (e) => {
  const f = e.target.files && e.target.files[0]; if (!f) return;
  const url = URL.createObjectURL(f);
  state.coverRaw = url; state.cover = url;
  coverImg = await loadImage(url, false);
  statusEl.textContent = 'Using uploaded image.';
  extractColors(state.cover, pal => { state.palette = pal; render(); });
  render();
};

el.setImg.onclick = async () => {
  const my = ++requestId;
  const url = (el.imgUrl.value || '').trim(); if (!url) return;
  statusEl.textContent = 'Resolving artwork…';
  const resolved = await resolveCoverUrl(url, state.useProxy);
  if (my !== requestId) return;
  state.coverRaw = url; state.cover = resolved;
  try { coverImg = await loadImage(state.cover, true); } catch { coverImg = null; }
  statusEl.textContent = 'Using pasted image URL.';
  extractColors(state.cover, pal => { state.palette = pal; render(); });
  render();
};

el.proxy.onchange = async () => {
  state.useProxy = el.proxy.checked;
  if (state.coverRaw) {
    const my = ++requestId;
    statusEl.textContent = 'Re-resolving artwork…';
    const resolved = await resolveCoverUrl(state.coverRaw, state.useProxy);
    if (my !== requestId) return;
    state.cover = resolved;
    try { coverImg = await loadImage(state.cover, true); } catch { coverImg = null; }
    extractColors(state.cover, pal => { state.palette = pal; render(); });
    render();
  }
};

// design bindings
el.size.onchange   = () => { state.sizeKey  = el.size.value;  render(); };
el.layout.onchange = () => { state.layout   = el.layout.value; render(); };
el.bleed.onchange  = () => { state.bleed    = el.bleed.checked; render(); };
el.radiusR.oninput = () => { state.radius   = +el.radiusR.value; el.lblRadius.textContent = el.radiusR.value; render(); };
el.borderR.oninput = () => { state.border   = +el.borderR.value; el.lblBorder.textContent = el.borderR.value; render(); };

el.font.onchange   = () => { state.font     = el.font.value;    render(); };
el.textColor.oninput = () => { state.textColor = el.textColor.value; render(); };
el.accent.oninput  = () => { state.accent   = el.accent.value;  render(); };

el.title.oninput   = () => { state.title    = el.title.value;   render(); };
el.artist.oninput  = () => { state.artist   = el.artist.value;  render(); };
el.titleR.oninput  = () => { state.titleSize = +el.titleR.value; el.lblTitle.textContent  = el.titleR.value;  render(); };
el.artistR.oninput = () => { state.artistSize= +el.artistR.value; el.lblArtist.textContent = el.artistR.value; render(); };
el.align.onchange  = () => { state.align    = el.align.value;   render(); };
el.track.oninput   = () => { state.track    = +el.track.value;  render(); };

el.coverScaleR.oninput = () => { state.coverScale = +el.coverScaleR.value / 100; el.lblCoverScale.textContent = el.coverScaleR.value; render(); };

el.showQR.onchange = () => { state.showQR   = el.showQR.checked; render(); };
el.qrR.oninput     = () => { state.qrSize   = +el.qrR.value;     render(); };

// export: download the current canvas
el.export.onclick = () => {
  try {
    statusEl.textContent = 'Exporting PNG…';
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    const safe = (state.title || 'poster').replace(/[^a-z0-9]+/gi, '_');
    a.href = url; a.download = `${safe}.png`; a.click();
    statusEl.textContent = 'PNG saved.';
  } catch (e) {
    console.error(e);
    statusEl.textContent = 'Export failed. Try keeping proxy ON or upload the artwork.';
  }
};

// init
(function init(){
  const { w, h } = sizes[state.sizeKey];
  canvas.width = w; canvas.height = h;
  render();
})();
