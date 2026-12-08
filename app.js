/* WebGIS Agropolitan Sapi Perah Batu–Pujon — app.js (tanpa build tool) */
(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = (v, d = 1) => Number(v).toLocaleString('id-ID', {minimumFractionDigits: d, maximumFractionDigits: d});
const isTouch = matchMedia('(pointer:coarse)').matches;
const isMobile = () => matchMedia('(max-width:820px)').matches;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const DEM = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

/* ---------------- data ---------------- */
const cache = {};
const J = n => cache[n] || (cache[n] = fetch('data/' + n).then(r => { if (!r.ok) throw new Error(n); return n.endsWith('.json') || n.endsWith('.geojson') ? r.json() : r.text(); }));

let S, P, BOUNDS;
const state = { onlyChange: false, paket: new Set(), swipe: 50, flow: true, stKelas: null, pending: null };

const colorOf = k => { if (!k) return '#ccc'; const kk = P.induk[k] || k; return P.pola[kk] || '#cccccc'; };
const namaOf = k => P.nama[k] || P.nama[(k || '').split('/').pop()] || '';
function polaExpr(field) {
  const m = ['match', ['get', field]];
  Object.entries(P.pola).forEach(([k, v]) => m.push(k, v));
  Object.entries(P.induk).forEach(([k, v]) => m.push(k, P.pola[v]));
  m.push('#cccccc'); return m;
}
const SAR_COL = {
  'Koperasi': '#1a237e', 'Pos Penampungan Susu (MCU)': '#1565c0', 'Rumah Susu': '#3949ab', 'Peternakan': '#6d4c41',
  'Pengolahan Susu': '#111111', 'Wisata Susu': '#ad1457', 'UMKM/Produk Olahan': '#8d6e63',
  'Perdagangan & Jasa': '#546e7a', 'Wisata & Rekreasi': '#880e4f', 'Pasar Hewan': '#263238'
};
const NET = {
  limbah: {c: '#795548', d: [3, 2], t: 'Jaringan sanitasi & limbah ternak'},
  airbersih: {c: '#1e88e5', d: null, t: 'Jaringan air bersih'},
  listrik: {c: '#212121', d: [1, 2], t: 'Jaringan listrik'},
  drainase: {c: '#00838f', d: [4, 2], t: 'Jaringan drainase'}
};
const SWP_COL = {'SWP I': '#9e9e9e', 'SWP II': '#a1887f', 'SWP III': '#90a4ae', 'SWP IV': '#bcaaa4'};

/* ---------------- map helpers ---------------- */
function baseStyle(osm) {
  const s = {version: 8, sources: {}, layers: [{id: 'bg', type: 'background', paint: {'background-color': '#f4f1ea'}}]};
  if (osm) {
    s.sources.osm = {type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors'};
    s.layers.push({id: 'osm', type: 'raster', source: 'osm', paint: {'raster-saturation': -0.3}});
  }
  return s;
}
function mkMap(el, osm = false) {
  const m = new maplibregl.Map({
    container: el, style: baseStyle(osm), bounds: BOUNDS, fitBoundsOptions: {padding: 24},
    attributionControl: {compact: true, customAttribution: 'Data: pipeline studio Skenario A'},
    cooperativeGestures: isTouch, maxPitch: 70, dragRotate: true, pitchWithRotate: true
  });
  m.addControl(new maplibregl.ScaleControl({unit: 'metric', maxWidth: 110}), 'bottom-left');
  m.addControl(new maplibregl.NavigationControl({visualizePitch: true}), 'bottom-right');
  return m;
}
function hatch(map) {
  if (map.hasImage('hatch')) return;
  const n = 8, c = document.createElement('canvas'); c.width = c.height = n;
  const x = c.getContext('2d'); x.strokeStyle = 'rgb(255,0,0)'; x.lineWidth = 1;
  x.beginPath(); x.moveTo(0, n); x.lineTo(n, 0); x.moveTo(-1, 1); x.lineTo(1, -1); x.moveTo(n - 1, n + 1); x.lineTo(n + 1, n - 1); x.stroke();
  map.addImage('hatch', x.getImageData(0, 0, n, n), {pixelRatio: 1});
}
const gone = m => !m || m._removed || !m.style;
async function addBase(map) {
  const [bat, wil] = await Promise.all([J('batas.geojson'), J('wilayah.geojson')]);
  if (gone(map)) return false;
  map.addSource('batas', {type: 'geojson', data: bat});
  map.addSource('wilayah', {type: 'geojson', data: wil});
  map.addLayer({id: 'batas-line', type: 'line', source: 'batas', paint: {'line-color': '#3a3a3a', 'line-width': 1.2, 'line-dasharray': [4, 2, 1, 2]}});
  map.addLayer({id: 'wilayah-line', type: 'line', source: 'wilayah', paint: {'line-color': '#111', 'line-width': 2.4}});
  return true;
}
async function addPola(map, kind, op) {
  const data = await J(kind === 'eks' ? 'eksisting.geojson' : 'rencana2036.geojson');
  if (gone(map)) return false;
  map.addSource('pola', {type: 'geojson', data, promoteId: 'ID'});
  map.addLayer({id: 'pola-fill', type: 'fill', source: 'pola', paint: {'fill-color': polaExpr(kind === 'eks' ? 'KODKWS' : 'KELAS_TAMPIL'), 'fill-opacity': op}});
  if (kind !== 'eks') {
    hatch(map);
    map.addLayer({id: 'pola-hz', type: 'fill', source: 'pola', filter: ['==', ['get', 'HOLDING'], 1], paint: {'fill-pattern': 'hatch', 'fill-opacity': op}});
  }
  map.addLayer({id: 'pola-line', type: 'line', source: 'pola', paint: {
    'line-color': kind === 'eks' ? 'rgba(70,70,70,0.35)' : ['case', ['==', ['get', 'HOLDING'], 1], 'rgb(104,104,104)', 'rgba(70,70,70,0.35)'],
    'line-width': kind === 'eks' ? 0.3 : ['case', ['==', ['get', 'HOLDING'], 1], 0.7, 0.3], 'line-opacity': Math.min(1, op + 0.2)}});
  map.addLayer({id: 'sel-halo', type: 'line', source: 'pola', filter: ['==', ['get', 'ID'], -1], paint: {'line-color': '#fff', 'line-width': 6}});
  map.addLayer({id: 'sel', type: 'line', source: 'pola', filter: ['==', ['get', 'ID'], -1], paint: {'line-color': '#000', 'line-width': 3}});
  return true;
}
function bboxOf(feats) {
  let b = [180, 90, -180, -90];
  const walk = c => { if (typeof c[0] === 'number') { b[0] = Math.min(b[0], c[0]); b[1] = Math.min(b[1], c[1]); b[2] = Math.max(b[2], c[0]); b[3] = Math.max(b[3], c[1]); } else c.forEach(walk); };
  feats.forEach(f => walk(f.geometry.coordinates));
  return [[b[0], b[1]], [b[2], b[3]]];
}
function set3D(map, on, polaLayers, restore) {
  if (on) {
    if (!map.getSource('esri')) {
      map.addSource('esri', {type: 'raster', tiles: [ESRI], tileSize: 256, maxzoom: 19, attribution: 'Esri, Maxar, Earthstar Geographics'});
      map.addSource('dem', {type: 'raster-dem', tiles: [DEM], encoding: 'terrarium', tileSize: 256, maxzoom: 15, attribution: 'Relief: AWS Terrain Tiles'});
      const first = map.getStyle().layers.find(l => l.id !== 'bg' && l.id !== 'osm');
      map.addLayer({id: 'esri', type: 'raster', source: 'esri'}, first && first.id);
    }
    map.setLayoutProperty('esri', 'visibility', 'visible');
    if (map.getLayer('osm')) map.setLayoutProperty('osm', 'visibility', 'none');
    map.setTerrain({source: 'dem', exaggeration: 1.5});
    polaLayers.forEach(l => map.getLayer(l) && map.setPaintProperty(l, 'fill-opacity', 0.35));
    map.easeTo({pitch: 60, bearing: -20, duration: reduced ? 0 : 1600});
  } else {
    map.setTerrain(null);
    if (map.getLayer('esri')) map.setLayoutProperty('esri', 'visibility', 'none');
    if (map.getLayer('osm')) map.setLayoutProperty('osm', 'visibility', 'visible');
    restore();
    map.easeTo({pitch: 0, bearing: 0, duration: reduced ? 0 : 800});
  }
}

/* ---------------- info peta ---------------- */
const lgPoly = (k) => `<div class="lg"><i style="background:${colorOf(k)}"></i>${esc(k)} – ${esc(namaOf(k))}</div>`;
const lgBase = () => `<h4>Unsur dasar</h4><div class="lg"><i class="ln" style="border-top-color:#111"></i>Batas wilayah studi</div><div class="lg"><i class="dash" style="border-top-color:#3a3a3a"></i>Batas kecamatan (indikatif)</div>`;
function lgPola(codes, hz = true) {
  const kab = S.legend['Kabupaten Malang'].filter(c => codes.has(c)), kota = S.legend['Kota Batu'].filter(c => codes.has(c));
  return `<h4>Pola ruang – Kab. Malang (Tab. IV.4)</h4>${kab.map(lgPoly).join('')}<h4>Pola ruang – Kota Batu (Tab. IV.6)</h4>${kota.map(lgPoly).join('')}` +
    (hz ? `<div class="lg"><i class="hz"></i>Holding zone</div>` : '');
}
const LOCMAP = () => {
  // kotak sederhana Jawa Timur (lon 110.9–114.6, lat -8.8– -6.8) + posisi wilayah studi
  const X = x => (x - 110.9) / 3.7 * 116 + 2, Y = y => (-6.8 - y) / 2.0 * 62 + 2;
  const [a, b, c, d] = S.bounds;
  return `<svg class="locmap" viewBox="0 0 120 70"><rect x="2" y="2" width="116" height="62" fill="#eef3e6" stroke="#555"/><text x="60" y="38" font-size="9" text-anchor="middle" fill="#555" font-family="Arial">Jawa Timur</text>
  <rect x="${X(a) - 2}" y="${Y(d) - 2}" width="${X(c) - X(a) + 4}" height="${Y(b) - Y(d) + 4}" fill="#f00" stroke="#900"/></svg>`;
};
function buildInfo(key, map, title, legend, source) {
  const el = $(`.infopeta[data-map="${key}"]`);
  el.innerHTML = `<div class="ip-head"><svg class="ip-north" viewBox="0 0 30 30" aria-label="Arah utara"><circle cx="15" cy="15" r="14" fill="#fff" stroke="#333"/><path d="M15 3 20 17H10z" fill="#111"/><path d="M15 27 10 17h10z" fill="#fff" stroke="#111"/><text x="15" y="12.5" font-size="6" fill="#fff" text-anchor="middle" font-family="Arial" font-weight="700">U</text></svg>
    <div class="ip-title">${esc(title)}</div><button class="ip-btn" type="button" aria-expanded="true">Legenda</button></div>
    <div class="ip-body">${legend}
    <h4>Skala &amp; proyeksi</h4><p>Skala batang di kiri bawah peta.<br>Skala acuan 1:50.000 (Pujon) / 1:25.000 (Kota Batu).<br>Data EPSG:32749, tampilan Web Mercator.</p>
    <h4>Lokasi</h4>${LOCMAP()}
    <h4>Sumber</h4><p>${source}</p></div>`;
  const btn = $('.ip-btn', el);
  const setC = c => { el.classList.toggle('collapsed', c); btn.setAttribute('aria-expanded', String(!c)); };
  setC(true);
  btn.onclick = () => setC(!el.classList.contains('collapsed'));
  const north = $('.ip-north', el);
  map.on('rotate', () => north.style.transform = `rotate(${-map.getBearing()}deg)`);
}
const SRC_POLA = 'Pola ruang berlaku: GDB RTRW Kab. Malang 2024 (1:50.000) dan SHP Kota Batu 2019 (1:25.000, sementara); rencana 2036: pipeline studio Skenario A (2026).';
const SRC_STR = 'Jaringan & sarana: Studio Perencanaan Wilayah 2026 (turunan jaringan jalan OSM); pola ruang 2036: pipeline studio Skenario A. Peta dasar: © OpenStreetMap contributors.';
const SRC_OSM = ' Peta dasar: © OpenStreetMap contributors.';

/* ---------------- map manager (≤2 WebGL) ---------------- */
const maps = {}; // key -> {list:[map], el}
const builders = {};
const near = {};
function destroy(key) {
  if (key === 'pr') { mapL = mapR = null; closeSheet(); }
  if (key === 'st') mapST = null;
  if (key === 'sw') { mapSW = null; if (flowRAF) { cancelAnimationFrame(flowRAF); flowRAF = null; } }
  if (key === 'pg') mapPG = null;
  (maps[key]?.list || []).forEach(m => m.remove()); delete maps[key];
}
function ensure(key) {
  if (maps[key]) return;
  const need = key === 'pr' ? 2 : 1;
  let used = Object.values(maps).reduce((a, v) => a + v.list.length, 0);
  for (const k of Object.keys(maps)) { if (used + need <= 2) break; if (k !== key) { used -= maps[k].list.length; destroy(k); } }
  maps[key] = {list: builders[key]()};
}
function watchMaps() {
  const io = new IntersectionObserver(es => es.forEach(e => {
    const key = e.target.dataset.key; near[key] = e.isIntersecting;
    if (e.isIntersecting) ensure(key);
  }), {rootMargin: '250px 0px'});
  const wraps = [['pr', '#pr-wrap'], ['st', '#st-wrap'], ['sw', '#sw-wrap'], ['pg', '#pg-wrap']].map(([k, s]) => { const el = $(s); el.dataset.key = k; io.observe(el); return [k, el]; });
  // cadangan bila IntersectionObserver tidak terpicu: cek posisi saat gulir
  let t = null;
  const check = () => { t = null; const H = innerHeight;
    for (const [k, el] of wraps) { const r = el.getBoundingClientRect(); if (r.bottom > -250 && r.top < H + 250) { ensure(k); break; } } };
  addEventListener('scroll', () => { if (!t) t = setTimeout(check, 150); }, {passive: true});
  addEventListener('hashchange', () => setTimeout(check, 300));
  setTimeout(check, 300);
}

/* ================= F2 POLA RUANG ================= */
let mapL, mapR, pr3d = false;
function prOpacity() {
  if (!mapR || !mapR.getLayer('pola-fill')) return;
  const sel = [...state.paket], dimming = state.onlyChange || sel.length;
  const act = sel.length ? ['all', ['==', ['get', 'BERUBAH'], 1], ['in', ['get', 'PAKET'], ['literal', sel]]] : ['==', ['get', 'BERUBAH'], 1];
  const op = pr3d ? 0.35 : 0.85;
  const exR = dimming ? ['case', act, op, 0.25 * op / 0.85] : op;
  mapR.setPaintProperty('pola-fill', 'fill-opacity', exR);
  mapR.setPaintProperty('pola-hz', 'fill-opacity', exR);
  if (mapL && mapL.getLayer('pola-fill')) mapL.setPaintProperty('pola-fill', 'fill-opacity', dimming ? ['case', ['==', ['get', 'BERUBAH'], 1], 0.85, 0.25] : 0.85);
}
function setSwipe(v) {
  state.swipe = v; const r = $('#map-r'); if (r) r.style.clipPath = `inset(0 0 0 ${v}%)`;
  $('#swipe-line').style.left = v + '%'; $('#swipe').value = v;
}
builders.pr = () => {
  mapL = mkMap('map-l', true); mapR = mkMap('map-r', true); pr3d = false; $('#btn-3d-pr').classList.remove('on');
  let lock = false;
  const sync = (a, b) => a.on('move', () => { if (lock) return; lock = true; b.jumpTo({center: a.getCenter(), zoom: a.getZoom(), bearing: a.getBearing(), pitch: a.getPitch()}); lock = false; });
  sync(mapL, mapR); sync(mapR, mapL);
  let ready = 0;
  const done = () => { if (++ready < 2) return; prOpacity(); if (state.pending) { const p = state.pending; state.pending = null; flyPR(p); } };
  mapL.on('load', async () => { if (await addPola(mapL, 'eks', 0.85) && await addBase(mapL)) done(); });
  mapR.on('load', async () => { if (await addPola(mapR, 'r36', 0.85) && await addBase(mapR)) done(); });
  [mapL, mapR].forEach(m => {
    m.on('click', e => prClick(e.point));
    m.on('mousemove', e => { const f = mapR.getLayer('pola-fill') && mapR.queryRenderedFeatures(e.point, {layers: ['pola-fill']}); m.getCanvas().style.cursor = f && f.length ? 'pointer' : ''; });
  });
  buildInfo('pr', mapR, 'Peta Perbandingan Pola Ruang Berlaku dan Rencana 2036', lgBase() + lgPola(new Set([...S.legend['Kabupaten Malang'], ...S.legend['Kota Batu']])), SRC_POLA + SRC_OSM);
  setSwipe(state.swipe);
  return [mapL, mapR];
};
function selectPR(idR, idL) {
  if (mapR?.getLayer('sel')) ['sel', 'sel-halo'].forEach(l => mapR.setFilter(l, ['==', ['get', 'ID'], idR ?? -1]));
  if (mapL?.getLayer('sel')) ['sel', 'sel-halo'].forEach(l => mapL.setFilter(l, ['==', ['get', 'ID'], idL ?? -1]));
}
function prClick(pt) {
  if (!mapR?.getLayer('pola-fill')) return;
  const f = mapR.queryRenderedFeatures(pt, {layers: ['pola-fill']})[0];
  const fl = mapL?.getLayer('pola-fill') && mapL.queryRenderedFeatures(pt, {layers: ['pola-fill']})[0];
  if (!f) { closeSheet(); return; }
  selectPR(f.properties.ID, fl?.properties.ID);
  showCard(f.properties);
}
const sw = (k, hz) => `<span class="sw${hz ? ' hz' : ''}" style="background-color:${colorOf(k)}"></span>`;
function showCard(p) {
  let h;
  if (+p.BERUBAH === 1) {
    const us = p.KODKWS_USULAN || p.KODKWS, to = us.split('/').pop();
    const sem = /sementara/i.test(p.STATUS_LANDASAN || '');
    h = `<div class="pc-head">${sw(p.KODKWS_SEMULA)} ${esc(p.KODKWS_SEMULA)} <span>→</span> ${sw(to, true)} ${esc(us)}</div>
      <div style="font-size:13px;color:#555;margin-bottom:6px">${esc(namaOf(p.KODKWS_SEMULA))} → ${esc(namaOf(to))} (holding zone)</div>
      <div class="pc-row"><b>Nama objek</b><span>${esc(p.NAMOBJ)}</span></div>
      <div class="pc-row"><b>Paket · tahap</b><span><span class="tag">${esc(p.PAKET)}</span> ${esc(S.paket_label[p.PAKET] || '')} · tahap ${esc(p.TAHAP)}</span></div>
      <div class="pc-row"><b>Luas · lokasi</b><span>${fmt(p.LUASHA, 2)} ha · ${esc(p.WADMKC)}<br>${esc(p.SWP)}</span></div>
      <div class="pc-row"><b>Dasar regulasi</b><span>${esc(p.KRITERIA_REGULASI)}</span></div>
      <div class="pc-row"><b>Bukti analisis</b><span>${esc(p.BUKTI_ANALISIS)}<br><i>AKL modus: ${esc(p.AKL_MODUS)} · C3 rerata: ${esc(p.C3_RERATA)}</i></span></div>
      <div class="pc-row"><b>Fakta</b><span>${esc(p.FAKTA_PENDUKUNG)}</span></div>
      <div class="pc-row"><b>Status</b><span>${sem ? '<span class="tag sem">SEMENTARA</span> ' : ''}${esc(p.STATUS_LANDASAN)}</span></div>`;
  } else {
    const k = p.KODKWS;
    h = `<div class="pc-head">${sw(k)} ${esc(k)}</div>
      <p class="pc-same"><b>Tetap sesuai RTRW</b> – ${esc(namaOf(k))}${k.includes('*') ? ' <span class="tag sem">sementara</span>' : ''}</p>
      <div class="pc-row"><b>Nama objek</b><span>${esc(p.NAMOBJ)}</span></div>
      <div class="pc-row"><b>Luas · lokasi</b><span>${fmt(p.LUASHA, 2)} ha · ${esc(p.WADMKC)}</span></div>
      <div class="pc-row"><b>KP2B</b><span>${esc(p.KP2B_2)}</span></div>
      <div class="pc-row"><b>Rawan bencana</b><span>${esc(p.KRB_03)}</span></div>`;
  }
  $('#sheet-body').innerHTML = h; $('#sheet-body').scrollTop = 0;
  const s = $('#sheet'); s.classList.remove('full', 'min'); s.classList.add('open');
}
function closeSheet() { $('#sheet').classList.remove('open', 'full', 'min'); selectPR(-1, -1); }
function initSheet() {
  const s = $('#sheet'), h = $('#sheet-handle');
  if (!isMobile()) $('#pr-wrap').appendChild(s);
  $('#sheet-x').onclick = closeSheet;
  let y0 = null, moved = 0;
  h.addEventListener('pointerdown', e => { y0 = e.clientY; moved = 0; h.setPointerCapture(e.pointerId); });
  h.addEventListener('pointermove', e => { if (y0 !== null) moved = e.clientY - y0; });
  h.addEventListener('pointerup', () => {
    if (y0 === null) return; y0 = null;
    if (Math.abs(moved) < 8) { s.classList.toggle('full'); s.classList.remove('min'); return; }
    if (moved < -40) { if (s.classList.contains('min')) s.classList.remove('min'); else s.classList.add('full'); }
    else if (moved > 40) { if (s.classList.contains('full')) s.classList.remove('full'); else if (s.classList.contains('min')) closeSheet(); else s.classList.add('min'); }
  });
}
function flyPR({bbox, ids}) {
  if (!mapR || !mapR.loaded() || !mapR.getLayer('sel')) { state.pending = {bbox, ids}; return; }
  mapR.fitBounds(bbox, {padding: 60, maxZoom: 15, duration: reduced ? 0 : 1200});
  if (mapR.getLayer('sel')) ['sel', 'sel-halo'].forEach(l => mapR.setFilter(l, ['in', ['get', 'ID'], ['literal', ids]]));
}
async function goToPaket(paket, swpId) {
  const r = await J('rencana2036.geojson');
  const fs = r.features.filter(f => f.properties.PAKET === paket && (!swpId || (f.properties.SWP || '').startsWith(swpId + ' ')));
  if (!fs.length) return;
  state.paket = new Set([paket]); renderChips(); prOpacity(); updatePanel();
  location.hash = '#pola-ruang'; document.getElementById('pola-ruang').scrollIntoView({behavior: reduced ? 'auto' : 'smooth'});
  const target = {bbox: bboxOf(fs), ids: fs.map(f => f.properties.ID)};
  if (maps.pr && mapR?.getLayer('sel')) flyPR(target); else state.pending = target;
}

/* chips + panel */
function renderChips() {
  const c = $('#chips');
  c.innerHTML = S.per_paket.map(p => `<button type="button" class="chip${state.paket.has(p.k) ? ' on' : ''}" data-p="${p.k}" aria-pressed="${state.paket.has(p.k)}" title="${esc(S.paket_label[p.k] || '')}">${p.k}</button>`).join('');
  $$('.chip', c).forEach(b => b.onclick = () => { const k = b.dataset.p; state.paket.has(k) ? state.paket.delete(k) : state.paket.add(k); renderChips(); prOpacity(); updatePanel(); });
}
let chP, chK, chS;
function updatePanel() {
  const sel = state.paket, inS = k => !sel.size || sel.has(k);
  const pp = S.per_paket.filter(p => inS(p.k));
  const ha = pp.reduce((a, p) => a + p.ha, 0), n = pp.reduce((a, p) => a + p.n, 0);
  $('#k-ha').textContent = fmt(ha, 2); $('#k-pct').textContent = fmt(ha / S.total_ha * 100, 3); $('#k-n').textContent = n;
  if (!window.echarts) return;
  const ax = {axisLabel: {fontFamily: 'Arial', color: '#3B2A1E'}};
  chP = chP || echarts.init($('#ch-paket')); chK = chK || echarts.init($('#ch-kec')); chS = chS || echarts.init($('#ch-sankey'));
  chP.setOption({grid: {left: 44, right: 50, top: 10, bottom: 24}, tooltip: {trigger: 'axis', valueFormatter: v => fmt(v, 2) + ' ha'},
    xAxis: {type: 'value', ...ax}, yAxis: {type: 'category', inverse: true, data: S.per_paket.map(p => p.k), ...ax},
    series: [{type: 'bar', data: S.per_paket.map(p => ({value: p.ha, itemStyle: {color: inS(p.k) ? '#2E4A2C' : '#d9c6a5'}})), label: {show: true, position: 'right', formatter: d => fmt(d.value, 1), fontFamily: 'Arial'}}]}, true);
  const kec = {}; S.per_paket_kec.filter(r => inS(r.p)).forEach(r => kec[r.kec] = (kec[r.kec] || 0) + r.ha);
  const kk = ['Kecamatan Pujon', 'Kecamatan Bumiaji', 'Kecamatan Batu', 'Kecamatan Junrejo'];
  chK.setOption({grid: {left: 70, right: 50, top: 10, bottom: 24}, tooltip: {trigger: 'axis', valueFormatter: v => fmt(v, 2) + ' ha'},
    xAxis: {type: 'value', ...ax}, yAxis: {type: 'category', inverse: true, data: kk.map(k => k.replace('Kecamatan ', '')), ...ax},
    series: [{type: 'bar', data: kk.map(k => +(kec[k] || 0).toFixed(2)), itemStyle: {color: '#A0703F'}, label: {show: true, position: 'right', formatter: d => fmt(d.value, 1), fontFamily: 'Arial'}}]}, true);
  const links = {}; S.sankey.filter(r => inS(r.p)).forEach(r => { const k = r.s + '|' + r.t; links[k] = (links[k] || 0) + r.ha; });
  const nodes = new Map();
  const L = Object.entries(links).map(([k, v]) => { const [s, t] = k.split('|'); const a = s + ' (berlaku)', b = t + ' (2036)';
    nodes.set(a, colorOf(s)); nodes.set(b, colorOf(t)); return {source: a, target: b, value: +v.toFixed(2)}; });
  chS.setOption({tooltip: {trigger: 'item', valueFormatter: v => fmt(v, 2) + ' ha'},
    series: [{type: 'sankey', left: 10, right: 110, top: 10, bottom: 10, nodeGap: 14, emphasis: {focus: 'adjacency'},
      data: [...nodes].map(([name, c]) => ({name, itemStyle: {color: c, borderColor: '#555', borderWidth: 1}})),
      links: L, lineStyle: {color: 'gradient', opacity: 0.45},
      label: {fontFamily: 'Arial', color: '#222', formatter: p => p.name}}]}, true);
}
function renderNeraca() {
  $('#tb-neraca tbody').innerHTML = S.neraca.map(r => { const d = r.r36 - r.eks;
    return `<tr><td>${r.k.includes('/') ? sw(r.k.split('/').pop(), true) : sw(r.k)} ${esc(r.k)}</td><td>${esc(r.nama)}</td><td class="n">${fmt(r.eks, 2)}</td><td class="n">${fmt(r.r36, 2)}</td><td class="n ${d > 0.005 ? 'pos' : d < -0.005 ? 'neg' : ''}">${d > 0 ? '+' : ''}${fmt(d, 2)}</td></tr>`; }).join('') +
    `<tr><th colspan="2">Total</th><th class="n">${fmt(S.neraca.reduce((a, r) => a + r.eks, 0), 2)}</th><th class="n">${fmt(S.neraca.reduce((a, r) => a + r.r36, 0), 2)}</th><th></th></tr>`;
}
function initPR() {
  renderChips(); updatePanel(); renderNeraca(); initSheet();
  $('#swipe').addEventListener('input', e => setSwipe(+e.target.value));
  $('#only-change').onchange = e => { state.onlyChange = e.target.checked; prOpacity(); };
  $('#btn-3d-pr').onclick = () => {
    if (!mapR?.getLayer('pola-fill')) return;
    pr3d = !pr3d; $('#btn-3d-pr').classList.toggle('on', pr3d); $('#btn-3d-pr').textContent = pr3d ? 'Kembali ke 2D' : 'Pratinjau 3D satelit';
    if (pr3d) { state.swipeBefore = state.swipe; setSwipe(0); } else setSwipe(state.swipeBefore ?? 50);
    $('#swipe').style.display = $('#swipe-line').style.display = pr3d ? 'none' : '';
    set3D(mapR, pr3d, ['pola-fill', 'pola-hz'], prOpacity);
    if (pr3d) prOpacity();
  };
  addEventListener('resize', () => [chP, chK, chS].forEach(c => c && c.resize()));
}

/* ================= F3 STRUKTUR ================= */
let mapST, st3d = false;
const JALAN_W = ['match', ['get', 'fungsi_jln'], 'Arteri Primer', 3.4, 'Kolektor Primer', 2.6, 'Kolektor Sekunder', 2.2, 'Lokal Primer', 1.7, 'Lokal Sekunder', 1.6, 'Lingkungan Primer', 1.0, 0.6];
function stOpacity() { const v = $('#st-op').value / 100; ['pola-fill', 'pola-hz'].forEach(l => mapST?.getLayer(l) && mapST.setPaintProperty(l, 'fill-opacity', st3d ? 0.35 : v)); }
async function stLayer(key, on) {
  const m = mapST; if (!m || !m.getLayer('pola-fill')) return;
  const id = 'net-' + key;
  if (!m.getLayer(id)) {
    if (!on) return;
    const data = await J(key + '.geojson'); if (m !== mapST || m.getLayer(id)) return;
    m.addSource(id, {type: 'geojson', data});
    const before = m.getLayer('sarana') ? 'sarana' : undefined;
    if (key === 'jalan') m.addLayer({id, type: 'line', source: id, layout: {'line-cap': 'round', 'line-join': 'round', 'line-sort-key': ['-', 10, ['coalesce', ['get', 'hierarki'], 4]]}, paint: {'line-color': ['match', ['get', 'fungsi_jln'], ...Object.entries(P.jalan).flat(), '#999'], 'line-width': JALAN_W}}, before);
    else { const n = NET[key]; const paint = {'line-color': n.c, 'line-width': ['interpolate', ['linear'], ['coalesce', ['get', 'hierarki'], 4], 1, 3, 4, 0.8]}; if (n.d) paint['line-dasharray'] = n.d;
      m.addLayer({id, type: 'line', source: id, paint}, before); }
  }
  m.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
}
function stFilter() { if (mapST?.getLayer('sarana')) mapST.setFilter('sarana', ['in', ['get', 'KELAS'], ['literal', [...state.stKelas]]]); }
builders.st = () => {
  const m = mapST = mkMap('map-st', true); st3d = false; $('#btn-3d-st').classList.remove('on'); $('#btn-3d-st').textContent = 'Pratinjau 3D satelit';
  m.on('load', async () => {
    if (!(await addPola(m, 'r36', $('#st-op').value / 100) && await addBase(m))) return;
    const sar = await J('sarana.geojson'); if (gone(m)) return;
    m.addSource('sarana', {type: 'geojson', data: sar});
    m.addLayer({id: 'sarana', type: 'circle', source: 'sarana', paint: {'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 5, 15, 9], 'circle-color': ['match', ['get', 'KELAS'], ...Object.entries(SAR_COL).flat(), '#333'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2}});
    stFilter();
    for (const cb of $$('#st-layers input')) { if (gone(m)) return; await stLayer(cb.dataset.lyr, cb.checked); }
  });
  const pop = new maplibregl.Popup({maxWidth: '300px'});
  m.on('click', e => {
    const layers = ['sarana', 'net-jalan', 'net-limbah', 'net-airbersih', 'net-listrik', 'net-drainase'].filter(l => m.getLayer(l) && m.getLayoutProperty(l, 'visibility') !== 'none');
    const bb = [[e.point.x - 6, e.point.y - 6], [e.point.x + 6, e.point.y + 6]];
    const f = m.queryRenderedFeatures(bb, {layers})[0]; if (!f) return;
    const p = f.properties; let h;
    if (f.layer.id === 'sarana') h = `<b>${esc(p.NAMA)}</b><br>Kelas: ${esc(p.KELAS)}`;
    else if (f.layer.id === 'net-jalan') h = `<b>${esc(p.nama && p.nama !== 'None' ? p.nama : 'Jalan tanpa nama')}</b><br>Fungsi: ${esc(p.fungsi_jln)}<br>Hierarki: ${esc(p.hierarki)}`;
    else h = `<b>${esc(NET[f.layer.id.slice(4)].t)}</b><br>${Object.entries(p).map(([k, v]) => `${esc(k)}: ${esc(v)}`).join('<br>')}`;
    pop.setLngLat(e.lngLat).setHTML(h).addTo(m);
  });
  m.on('mousemove', e => { const l = ['sarana', 'net-jalan'].filter(x => m.getLayer(x)); m.getCanvas().style.cursor = l.length && m.queryRenderedFeatures(e.point, {layers: l}).length ? 'pointer' : ''; });
  const codes = new Set([...S.legend['Kabupaten Malang'], ...S.legend['Kota Batu']]);
  buildInfo('st', m, 'Peta Struktur Ruang Usulan Studio (Turunan Jaringan Jalan)',
    lgBase() + `<h4>Titik – sarana</h4>${Object.entries(SAR_COL).map(([k, c]) => `<div class="lg"><i class="pt" style="background:${c}"></i>${esc(k)}</div>`).join('')}
    <h4>Garis – jaringan jalan (Tab. VII.11)</h4>${Object.entries(P.jalan).filter(([k]) => k !== 'Lokal Primer').map(([k, c]) => `<div class="lg"><i class="ln" style="border-top-color:${c}"></i>${esc(k)}</div>`).join('')}
    <h4>Garis – utilitas</h4>${Object.entries(NET).map(([k, n]) => `<div class="lg"><i class="${n.d ? 'dash' : 'ln'}" style="border-top-color:${n.c}"></i>${esc(n.t)}</div>`).join('')}` +
    lgPola(codes), SRC_STR);
  return [m];
};
function initST() {
  const kel = Object.keys(SAR_COL); state.stKelas = new Set(kel);
  const box = $('#st-kelas');
  box.innerHTML = kel.map(k => `<button type="button" class="chip on" data-k="${esc(k)}" aria-pressed="true"><i style="background:${SAR_COL[k]}"></i>${esc(k)}</button>`).join('');
  $$('.chip', box).forEach(b => b.onclick = () => { const k = b.dataset.k; const on = !state.stKelas.has(k); on ? state.stKelas.add(k) : state.stKelas.delete(k); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); stFilter(); });
  $$('#st-layers input').forEach(cb => cb.onchange = () => stLayer(cb.dataset.lyr, cb.checked));
  $('#st-op').oninput = stOpacity;
  $('#st-reset').onclick = () => { if (!mapST) return; if (st3d) $('#btn-3d-st').click(); mapST.fitBounds(BOUNDS, {padding: 24, pitch: 0, bearing: 0}); };
  $('#btn-3d-st').onclick = () => { if (!mapST?.getLayer('pola-fill')) return; st3d = !st3d; const b = $('#btn-3d-st'); b.classList.toggle('on', st3d); b.textContent = st3d ? 'Kembali ke 2D' : 'Pratinjau 3D satelit'; set3D(mapST, st3d, ['pola-fill', 'pola-hz'], stOpacity); };
}

/* ================= F4 SWP ================= */
let mapSW, flowRAF = null;
const DASH = [[0, 4, 3], [0.5, 4, 2.5], [1, 4, 2], [1.5, 4, 1.5], [2, 4, 1], [2.5, 4, 0.5], [3, 4, 0], [0, 0.5, 3, 3.5], [0, 1, 3, 3], [0, 1.5, 3, 2.5], [0, 2, 3, 2], [0, 2.5, 3, 1.5], [0, 3, 3, 1], [0, 3.5, 3, 0.5]];
function flowLoop() {
  let step = -1, last = 0;
  const tick = t => {
    if (!mapSW || !mapSW.getLayer('aliran')) { flowRAF = null; return; }
    if (t - last > 70) { step = (step + 1) % DASH.length; mapSW.setPaintProperty('aliran', 'line-dasharray', DASH[step]); last = t; }
    flowRAF = requestAnimationFrame(tick);
  };
  if (flowRAF) cancelAnimationFrame(flowRAF);
  flowRAF = requestAnimationFrame(tick);
}
builders.sw = () => {
  const m = mapSW = mkMap('map-sw');
  m.on('load', async () => {
    if (!await addBase(m)) return;
    const [swp, al] = await Promise.all([J('swp.geojson'), J('aliran.geojson')]); if (gone(m)) return;
    m.addSource('swp', {type: 'geojson', data: swp}); m.addSource('aliran', {type: 'geojson', data: al});
    const isW = ['==', ['get', 'JENIS'], 'wilayah'];
    m.addLayer({id: 'swp-fill', type: 'fill', source: 'swp', filter: isW, paint: {'fill-color': ['match', ['get', 'SWP_ID'], ...Object.entries(SWP_COL).flat(), '#999'], 'fill-opacity': 0.18}}, 'batas-line');
    m.addLayer({id: 'swp-line', type: 'line', source: 'swp', filter: isW, paint: {'line-color': '#37474f', 'line-width': 2.2, 'line-dasharray': [3, 2]}});
    m.addLayer({id: 'aliran-bg', type: 'line', source: 'aliran', paint: {'line-color': '#1a237e', 'line-width': 5, 'line-opacity': 0.2}});
    m.addLayer({id: 'aliran', type: 'line', source: 'aliran', paint: {'line-color': '#1a237e', 'line-width': 4, 'line-dasharray': [0, 4, 3]}});
    m.addLayer({id: 'swp-simpul', type: 'circle', source: 'swp', filter: ['==', ['get', 'JENIS'], 'simpul'], paint: {'circle-radius': 6, 'circle-color': '#1565c0', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2}});
    m.addLayer({id: 'swp-pusat', type: 'circle', source: 'swp', filter: ['==', ['get', 'JENIS'], 'pusat'], paint: {'circle-radius': 9, 'circle-color': '#212121', 'circle-stroke-color': '#fff', 'circle-stroke-width': 3}});
    if (state.flow && !reduced) flowLoop();
  });
  const pop = new maplibregl.Popup({maxWidth: '300px'});
  m.on('click', e => {
    const f = m.queryRenderedFeatures(e.point, {layers: ['swp-pusat', 'swp-simpul', 'aliran', 'swp-fill'].filter(l => m.getLayer(l))})[0]; if (!f) return;
    const p = f.properties; let h;
    if (f.layer.id === 'swp-fill') h = `<b>${esc(p.NAMA_SWP)}</b><br>Pusat: ${esc(p.PUSAT)}<br>Fungsi: ${esc(p.FUNGSI_UTAMA)}<br>Luas: ${fmt(p.LUAS_HA, 1)} ha`;
    else if (f.layer.id === 'aliran') h = `<b>Aliran susu</b><br>${esc(p.DARI)} → ${esc(p.KE)}<br>± ${fmt(p.JARAK_M / 1000, 1)} km (garis lurus)`;
    else h = `<b>${esc(p.PUSAT)}</b><br>${f.layer.id === 'swp-pusat' ? 'Pusat SWP' : 'Simpul susu'} · ${esc(p.NAMA_SWP)}${p.LOKASI ? '<br>Lokasi: ' + esc(p.LOKASI) : ''}`;
    pop.setLngLat(e.lngLat).setHTML(h).addTo(m);
  });
  buildInfo('sw', m, 'Peta SWP Agropolitan Sapi Perah (Hipotesis)',
    lgBase() + `<h4>Titik</h4><div class="lg"><i class="pt" style="background:#212121"></i>Pusat SWP</div><div class="lg"><i class="pt" style="background:#1565c0"></i>Simpul susu</div>
    <h4>Garis</h4><div class="lg"><i class="dash" style="border-top-color:#1a237e;border-top-width:3px"></i>Aliran susu ke koperasi/pengolahan terdekat</div><div class="lg"><i class="dash" style="border-top-color:#37474f"></i>Batas SWP (hipotesis, batas kecamatan)</div>
    <h4>Poligon – fungsi SWP</h4>${Object.entries(SWP_COL).map(([k, c]) => `<div class="lg"><i style="background:${c};opacity:.6"></i>${esc(k)}</div>`).join('')}`,
    'SWP: pipeline studio Skenario A (output3, 2026); sarana: Studio Perencanaan Wilayah 2026.');
  return [m];
};
async function initSW() {
  $('#flow-btn').onclick = () => { state.flow = !state.flow; $('#flow-btn').textContent = state.flow ? 'Jeda aliran' : 'Putar aliran';
    if (state.flow && !reduced) flowLoop(); else if (flowRAF) { cancelAnimationFrame(flowRAF); flowRAF = null; } };
  if (reduced) { state.flow = false; $('#flow-btn').textContent = 'Putar aliran'; }
  const swp = await J('swp.geojson');
  const ws = swp.features.filter(f => f.properties.JENIS === 'wilayah').map(f => f.properties);
  $('#swpcards').innerHTML = ws.map(p => {
    const pk = S.per_swp_paket.filter(r => r.swp === p.SWP_ID);
    return `<article class="swpcard"><h3>${esc(p.NAMA_SWP)}</h3><dl>
      <dt>Pusat</dt><dd>${esc(p.PUSAT)}</dd><dt>Fungsi</dt><dd>${esc(p.FUNGSI_UTAMA)}</dd>
      <dt>Luas</dt><dd>${fmt(p.LUAS_HA, 1)} ha</dd></dl>
      <div style="margin-top:6px"><b style="font-size:13px">Paket di dalamnya:</b><br>${pk.length ? pk.map(r => `<button type="button" class="pk-btn" data-p="${r.p}" data-s="${esc(p.SWP_ID)}">${r.p} · ${fmt(r.ha, 1)} ha</button>`).join('') : '<i>–</i>'}</div></article>`;
  }).join('');
  $$('#swpcards .pk-btn').forEach(b => b.onclick = () => goToPaket(b.dataset.p, b.dataset.s));
  $('#swpmini').innerHTML = ws.map(p => `<div><b>${esc(p.NAMA_SWP)}</b>${esc(p.FUNGSI_UTAMA)}</div>`).join('');
}

/* ================= F6 PROGRAM ================= */
let mapPG, PROG = [], pgSel = null;
builders.pg = () => {
  const m = mapPG = mkMap('map-pg');
  m.on('load', async () => {
    if (!(await addPola(m, 'r36', 0.85) && await addBase(m))) return;
    m.addLayer({id: 'kec-sel-halo', type: 'line', source: 'batas', filter: ['==', ['get', 'WADMKC'], ''], paint: {'line-color': '#fff', 'line-width': 7}});
    m.addLayer({id: 'kec-sel', type: 'line', source: 'batas', filter: ['==', ['get', 'WADMKC'], ''], paint: {'line-color': '#000', 'line-width': 3.5}});
    if (pgSel) pgShow(pgSel);
  });
  m.on('click', e => { const f = m.queryRenderedFeatures(e.point, {layers: ['pola-fill']})[0]; if (f) new maplibregl.Popup().setLngLat(e.lngLat).setHTML(`<b>${esc(f.properties.KODKWS)}</b> ${esc(namaOf(f.properties.KELAS_TAMPIL))}${f.properties.PAKET ? '<br>Paket ' + esc(f.properties.PAKET) + ' · ' + fmt(f.properties.LUASHA, 2) + ' ha' : ''}`).addTo(m); });
  buildInfo('pg', m, 'Peta Lokasi Indikasi Program', lgBase() + lgPola(new Set([...S.legend['Kabupaten Malang'], ...S.legend['Kota Batu']])) + `<div class="lg"><i style="background:none;border:3px solid #000"></i>Lokasi program terpilih</div>`, SRC_POLA + ' Program: tabel indikasi program Bab 14.');
  return [m];
};
async function pgShow(p) {
  pgSel = p; const m = mapPG; if (!m || !m.getLayer('kec-sel')) return;
  const kec = p.Kecamatan_dilayani.map(k => 'Kecamatan ' + k);
  const r = await J('rencana2036.geojson'); if (m !== mapPG || gone(m)) return;
  const fs = p.PAKET.length ? r.features.filter(f => p.PAKET.includes(f.properties.PAKET) && kec.includes(f.properties.WADMKC)) : [];
  if (fs.length) {
    ['sel', 'sel-halo'].forEach(l => m.setFilter(l, ['in', ['get', 'ID'], ['literal', fs.map(f => f.properties.ID)]]));
    ['kec-sel', 'kec-sel-halo'].forEach(l => m.setFilter(l, ['==', ['get', 'WADMKC'], '']));
    m.fitBounds(bboxOf(fs), {padding: 40, maxZoom: 15, duration: reduced ? 0 : 1000});
  } else {
    ['sel', 'sel-halo'].forEach(l => m.setFilter(l, ['==', ['get', 'ID'], -1]));
    ['kec-sel', 'kec-sel-halo'].forEach(l => m.setFilter(l, ['in', ['get', 'WADMKC'], ['literal', kec]]));
    const b = await J('batas.geojson'); const bf = b.features.filter(f => kec.includes(f.properties.WADMKC));
    if (bf.length) m.fitBounds(bboxOf(bf), {padding: 30, duration: reduced ? 0 : 1000});
  }
}
function renderProg() {
  const fk = $('#f-kec').value, fp = $('#f-paket').value, ft = $('#f-tahap').value;
  const ok = p => (!fk || p.Kecamatan_dilayani.includes(fk)) && (!fp || p.PAKET.includes(fp)) &&
    (!ft || p.Tahun.some(y => ft === '1' ? y <= 2031 : y >= 2032));
  const list = PROG.filter(ok);
  $('#p-count').textContent = `${list.length} dari ${PROG.length} program`;
  const groups = new Map();
  list.forEach(p => { const g = `${p.Bagian} — ${p.Kelompok}`; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(p); });
  $('#proglist').innerHTML = [...groups].map(([g, ps]) => `<div class="pgroup"><h3>${esc(g)}</h3>${ps.map(p => `
    <button type="button" class="pcard" data-no="${p.No}"><h4>${p.No}. ${esc(p.Program_utama)}</h4>
    <div class="meta">${p.PAKET.length ? p.PAKET.map(k => `<span class="pkt">${k}</span>`).join('') : '<span class="pkt ns">non-spasial</span>'} ${esc(p.Lokasi)}</div>
    <div class="years">${Array.from({length: 10}, (_, i) => 2027 + i).map(y => `<span class="${p.Tahun.includes(y) ? (y <= 2031 ? 'on1' : 'on2') : ''}">${String(y).slice(2)}</span>`).join('')}</div>
    <div class="meta"><b>Besaran:</b> ${esc(p.Besaran)} · <b>Pelaksana:</b> ${esc(p.Instansi_pelaksana)}</div></button>`).join('')}</div>`).join('');
  $$('.pcard').forEach(b => b.onclick = () => {
    $$('.pcard.on').forEach(x => x.classList.remove('on')); b.classList.add('on');
    const p = PROG.find(x => x.No === +b.dataset.no); pgShow(p);
    if (isMobile()) $('#pg-wrap').scrollIntoView({behavior: reduced ? 'auto' : 'smooth', block: 'center'});
  });
}
async function initPG() {
  PROG = await J('program.json');
  const pk = [...new Set(PROG.flatMap(p => p.PAKET))].sort();
  $('#f-paket').insertAdjacentHTML('beforeend', pk.map(k => `<option>${k}</option>`).join(''));
  ['#f-kec', '#f-paket', '#f-tahap'].forEach(s => $(s).onchange = renderProg);
  renderProg();
}

/* ================= F1 BERANDA ================= */
async function initHero() {
  const d = await J('outline.svgpath');
  const svg = $('#hero-svg'), path = $('#hero-path');
  svg.setAttribute('viewBox', S.svg_box.join(' ')); path.setAttribute('d', d);
  $$('[data-count]').forEach(el => { el.dataset.val = S[el.dataset.count]; });
  const tk = S.terkunci;
  $('#t-pct').textContent = fmt(tk.pct, 1); $('#t-ha').textContent = fmt(tk.ha, 1);
  const tot = tk.ha + tk.dikendalikan + tk.didorong;
  const segs = [['Terkunci (lindung, hutan, KP2B, veto fisik)', tk.ha, '#2E4A2C'], ['Dikendalikan', tk.dikendalikan, '#A0703F'], ['Didorong (boleh berubah bila layak)', tk.didorong, '#A7B88A']];
  $('#lockbar').innerHTML = segs.map(([t, v, c]) => `<div title="${t}" style="width:${v / tot * 100}%;background:${c}"></div>`).join('');
  $('#locklist').innerHTML = segs.map(([t, v, c]) => `<li><i style="background:${c}"></i>${t}: <b>${fmt(v, 1)} ha</b></li>`).join('') +
    `<li style="margin-top:6px">Termasuk: kawasan lindung ${fmt(tk.lindung, 1)} ha · hutan produksi ${fmt(tk.hutan_produksi, 1)} ha · KP2B ${fmt(tk.kp2b, 1)} ha</li>`;
  $('#w-pct').textContent = fmt(S.pct_berubah, 2);
  $('#paketlist').innerHTML = S.per_paket.map(p => `<div><b class="p">${p.k}</b><span>${esc(S.paket_label[p.k] || '')}</span><span><b>${fmt(p.ha, 1)}</b> ha · ${p.n} pol.</span></div>`).join('');
  const setFinal = () => $$('[data-count]').forEach(el => el.textContent = fmt(+el.dataset.val, +el.dataset.dec));
  if (!window.gsap) { setFinal(); return; }
  if (window.ScrollTrigger) gsap.registerPlugin(ScrollTrigger);
  if (reduced) {
    setFinal(); gsap.from('.hero-svg,.hero-text', {opacity: 0, duration: 0.5});
    $$('.reveal').forEach(el => gsap.from(el, {opacity: 0, duration: 0.5, scrollTrigger: {trigger: el, start: 'top 90%'}}));
    return;
  }
  const len = path.getTotalLength();
  gsap.set(path, {strokeDasharray: len, strokeDashoffset: len, fillOpacity: 0});
  const tl = gsap.timeline();
  tl.to(path, {strokeDashoffset: 0, duration: 1.5, ease: 'power1.inOut'})
    .to(path, {fillOpacity: 1, duration: 0.4}, '-=0.3')
    .from('.hero-text h1, .hero-text .eyebrow, .hero-text .lead', {y: 20, opacity: 0, duration: 0.5, stagger: 0.1}, 0.3);
  $$('[data-count]').forEach((el, i) => {
    const o = {v: 0}; el.textContent = fmt(0, +el.dataset.dec);
    tl.to(o, {v: +el.dataset.val, duration: 0.8, ease: 'power2.out', onUpdate: () => el.textContent = fmt(o.v, +el.dataset.dec)}, 1.0 + i * 0.1);
  });
  if (window.ScrollTrigger) {
    $$('.reveal').forEach(el => gsap.from(el, {y: 40, opacity: 0, duration: 0.5, ease: 'power2.out', scrollTrigger: {trigger: el, start: 'top 88%'}}));
    gsap.from('#chain li', {x: -20, opacity: 0, duration: 0.4, stagger: 0.15, scrollTrigger: {trigger: '#chain', start: 'top 85%'}});
  }
}

/* ================= NAV ================= */
function initNav() {
  const links = $$('.navlinks a');
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) links.forEach(a => a.classList.toggle('on', a.dataset.sec === e.target.id)); }), {rootMargin: '-45% 0px -50% 0px'});
  $$('main > section').forEach(s => io.observe(s));
}

/* ================= START ================= */
async function start() {
  initNav();
  [S, P] = await Promise.all([J('stats.json'), J('palette.json')]);
  const b = S.bounds; BOUNDS = [[b[0], b[1]], [b[2], b[3]]];
  $('#site-url').textContent = location.origin + location.pathname.replace(/index\.html$/, '');
  initHero().catch(console.warn);
  initPR(); initST(); initSW().catch(console.warn); initPG().catch(console.warn);
  if (window.maplibregl) watchMaps();
}
start();
})();
