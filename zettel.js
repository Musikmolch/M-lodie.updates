/* Mölodie – Zettel-Ansicht
   Liest einen analogen Notenzettel (PDF, aus Excel gedruckt), gleicht seine Zahlen mit den Griffen der MXL ab
   und zeigt den Zettel blockweise mit Cursor. Datei: songs/<Name der MXL>.pdf  (oder "zettel" in index.json). */
(function (root) {
  'use strict';
  const VR = /^\s*(sopran|bariton|akkord)\s*\d?\s*$/i;

  /* ---------- 1. PDF-Textelemente -> Zettel-Blöcke ---------- */
  // Jede Ziffer bekommt ihre x-Position (Ziffer = 2 Einheiten, Leerzeichen = 1 Einheit breit)
  function chars(items) {
    const out = [];
    for (const it of items) {
      const s = it.str;
      if (!s || !/[0-9#]/.test(s)) continue;
      let tot = 0;
      for (const c of s) tot += c === ' ' ? 1 : 2;
      const k = it.w / tot;
      let cum = 0;
      for (const c of s) {
        const w = c === ' ' ? 1 : 2;
        if (c !== ' ' && /[0-9#]/.test(c)) out.push({ t: c, x: it.x + (cum + w / 2) * k, y: it.y, s: it.s });
        cum += w;
      }
    }
    return out;
  }

  function parseSheet(items) {
    const runs = items.filter(i => /^[0-9# ]+$/.test(i.str) && i.str.replace(/ /g, '').length >= 2);
    if (!runs.length) return null;
    const xmin = Math.min(...runs.map(r => r.x));
    // Blockbeschriftungen (A, B, C1 …) stehen links neben den Ziffern
    const labItems = items.filter(i => i.x < xmin - 4 && /\S/.test(i.str)).sort((a, b) => b.y - a.y || a.x - b.x);
    const labels = [];
    for (const it of labItems) {
      const l = labels[labels.length - 1];
      if (l && Math.abs(l.y - it.y) < 3) l.t += it.str.trim(); else labels.push({ y: it.y, t: it.str.trim() });
    }
    const labs = labels.filter(l => /^[A-Za-z][0-9]{0,2}$/.test(l.t));
    if (!labs.length) labs.push({ y: Infinity, t: '' });
    const rest = items.filter(i => !(i.x < xmin - 4));
    const dg = chars(rest).sort((a, b) => b.y - a.y || a.x - b.x);
    // Zeilen (gleiche y)
    const rows = [];
    for (const c of dg) {
      const r = rows[rows.length - 1];
      if (r && Math.abs(r.y - c.y) < 2.5) r.ch.push(c); else rows.push({ y: c.y, s: c.s, ch: [c] });
    }
    const blocks = labs.map(l => ({ label: l.t, y: l.y, note: '', rows: [] }));
    for (const r of rows) {
      let b = null, bd = Infinity;
      for (const k of blocks) { const d = k.y - r.y; if (d >= -4 && d < bd) { bd = d; b = k } }
      if (b) b.rows.push(r);
    }
    for (const it of rest) {
      if (/[A-Za-zÄÖÜäöü]{3,}/.test(it.str) && it.s <= 10.5) {
        let b = null, bd = Infinity;
        for (const k of blocks) { const d = k.y - it.y; if (d >= -4 && d < bd) { bd = d; b = k } }
        if (b) b.note = (b.note + ' ' + it.str.trim()).trim();
      }
    }
    const out = [];
    for (const b of blocks) {
      if (!b.rows.length) continue;
      const lines = [];
      for (const r of b.rows) {
        const l = lines[lines.length - 1];
        if (l && l.y - r.y < 1.45 * r.s) { l.ch.push(...r.ch); l.y = r.y } else lines.push({ y: r.y, ch: [...r.ch] });
      }
      const L = lines.map(l => {
        const cs = l.ch.sort((a, b) => a.x - b.x), tol = 0.3 * cs[0].s, cl = [];
        for (const c of cs) {
          const k = cl[cl.length - 1];
          if (k && c.x - k.x < tol) { k.c.push(c); k.x = k.c.reduce((a, q) => a + q.x, 0) / k.c.length } else cl.push({ x: c.x, c: [c] });
        }
        const dx = cl.slice(1).map((k, i) => k.x - cl[i].x).sort((a, b) => a - b), cw = dx.length ? dx[dx.length >> 1] : 1;
        return cl.map((k, i) => ({
          g: k.c.sort((a, b) => b.y - a.y).map(q => q.t).join(''),
          gap: i ? Math.max(0, Math.round((k.x - cl[i - 1].x) / cw) - 1) : 0
        }));
      });
      out.push({ label: b.label, note: b.note, lines: L });
    }
    return out.length ? out : null;
  }

  // pages: [[{str,x,y,w,s}]]  ->  [{voice, blocks}]   (je Stimme das erste Blatt)
  function parseSheets(pages) {
    const stream = [];
    pages.forEach((its, p) => its.forEach(it => stream.push({ ...it, y: it.y - p * 5000 })));
    stream.sort((a, b) => b.y - a.y || b.x - a.x);
    const sheets = [];
    let cur = null;
    for (const it of stream) {
      if (VR.test(it.str) && it.s >= 10.5) { cur = { voice: it.str.trim(), items: [] }; sheets.push(cur); continue }
      if (!cur) { cur = { voice: '', items: [] }; sheets.push(cur) }
      cur.items.push(it);
    }
    const res = [], seen = new Set();
    for (const s of sheets) {
      const k = s.voice.toLowerCase();
      if (seen.has(k)) continue;
      const bl = parseSheet(s.items);
      if (bl) { seen.add(k); res.push({ voice: s.voice, blocks: bl }) }
    }
    return res;
  }

  /* ---------- 2. Blöcke den Noten der MXL zuordnen ---------- */
  // "#" … "#" auf dem Zettel = Wiederholungsklammer: der Abschnitt dazwischen wird zweimal gespielt
  function expand(block) {
    const cells = [];
    block.lines.forEach((l, li) => l.forEach((c, ci) => cells.push({ li, ci, g: c.g })));
    const out = [];
    let open = -1;
    cells.forEach((c, i) => {
      if (c.g === '#') {
        if (open < 0) open = out.length; else { out.push(...out.slice(open)); open = -1 }
      } else out.push(i);
    });
    block.cells = cells;
    block.exp = out;
    block.seq = out.map(i => cells[i].g);
    return block;
  }

  const eq = (a, b) => a === b || a === '?' || b === '?';

  function band(seq, G, i, B) {
    const L = seq.length, M = Math.min(L + B, G.length - i);
    let prev = new Array(M + 1);
    for (let m = 0; m <= M; m++) prev[m] = m;
    for (let k = 1; k <= L; k++) {
      const cur = new Array(M + 1);
      cur[0] = k;
      for (let m = 1; m <= M; m++) {
        const s = prev[m - 1] + (eq(seq[k - 1], G[i + m - 1]) ? 0 : 1);
        cur[m] = Math.min(s, prev[m] + 1, cur[m - 1] + 1);
      }
      prev = cur;
    }
    return prev;
  }

  function trace(seq, G, i, j) {
    const L = seq.length, M = j - i, D = [];
    for (let k = 0; k <= L; k++) { D.push(new Array(M + 1)); D[k][0] = k }
    for (let m = 0; m <= M; m++) D[0][m] = m;
    for (let k = 1; k <= L; k++) for (let m = 1; m <= M; m++)
      D[k][m] = Math.min(D[k - 1][m - 1] + (eq(seq[k - 1], G[i + m - 1]) ? 0 : 1), D[k - 1][m] + 1, D[k][m - 1] + 1);
    const map = new Array(M).fill(-1), bad = [];
    let k = L, m = M;
    while (m > 0) {
      if (k > 0 && D[k][m] === D[k - 1][m - 1] + (eq(seq[k - 1], G[i + m - 1]) ? 0 : 1)) {
        map[m - 1] = k - 1;
        if (!eq(seq[k - 1], G[i + m - 1])) bad.push(i + m - 1);
        k--; m--;
      } else if (D[k][m] === D[k][m - 1] + 1) { map[m - 1] = Math.max(0, k - 1); bad.push(i + m - 1); m-- }
      else k--;
    }
    return { map, bad };
  }

  // G: Griffe der Melodie ('23','0',… oder '?')  blocks: expandierte Blöcke
  function tile(G, blocks) {
    const N = G.length, B = 6, SKIP = 2, INF = 1e9;
    const best = new Array(N + 1).fill(INF), back = new Array(N + 1).fill(null);
    best[0] = 0;
    for (let i = 0; i < N; i++) {
      if (best[i] >= INF) continue;
      if (best[i] + SKIP < best[i + 1]) { best[i + 1] = best[i] + SKIP; back[i + 1] = { skip: 1, from: i } }
      blocks.forEach((b, bi) => {
        const L = b.seq.length, thr = Math.max(3, Math.floor(L * 0.15));
        if (!L) return;
        const costs = band(b.seq, G, i, B);
        for (let m = Math.max(1, L - B); m < costs.length; m++) {
          if (costs[m] > thr || i + m > N) continue;
          const v = best[i] + costs[m];
          if (v < best[i + m]) { best[i + m] = v; back[i + m] = { from: i, b: bi, c: costs[m] } }
        }
      });
    }
    const tiles = [];
    for (let j = N; j > 0;) {
      const k = back[j];
      if (!k) break;
      if (!k.skip) tiles.push({ b: k.b, start: k.from, end: j, cost: k.c });
      j = k.from;
    }
    return tiles.reverse();
  }

  function bind(G, sheet) {
    const blocks = sheet.blocks.map(expand);
    const tiles = tile(G, blocks);
    const nm = new Array(G.length).fill(null), first = [], occ = {};
    tiles.forEach((t, ti) => {
      const blk = blocks[t.b];
      occ[blk.label] = (occ[blk.label] || 0) + 1;
      t.occ = occ[blk.label];
      const { map, bad } = trace(blk.seq, G, t.start, t.end);
      t.bad = bad;
      const f = {};
      map.forEach((e, q) => {
        const c = blk.exp[e];
        nm[t.start + q] = { t: ti, e, c };
        if (f[c] === undefined) f[c] = t.start + q;
      });
      first.push(f);
    });
    let cov = 0;
    tiles.forEach(t => cov += t.end - t.start);
    // Lücken auffüllen: Cursor bleibt auf der zuletzt gespielten Zelle
    const fw = new Array(G.length).fill(null);
    let last = null;
    for (let i = 0; i < G.length; i++) { if (nm[i]) last = nm[i]; fw[i] = last }
    const fi = nm.find(x => x);
    for (let i = 0; i < G.length && !fw[i]; i++) fw[i] = fi ? { ...fi, pre: 1 } : null;
    return { blocks, tiles, nm: fw, first, coverage: G.length ? cov / G.length : 0 };
  }

  /* ---------- 3. Anzeige ---------- */
  const API = { parseSheets, expand, tile, bind, live: false };

  if (typeof document !== 'undefined') {
    const css = document.createElement('style');
    css.textContent = `
#score.zt{height:auto!important;min-height:150px;max-height:46dvh;overflow:auto!important;touch-action:pan-y}
#zettel{display:none;padding:.4rem .5rem .6rem;color:#1b1200}
#score.zt #zettel{display:block}
.zbar{display:flex;gap:.3rem;flex-wrap:wrap;align-items:center;margin-bottom:.4rem;font-size:.8rem}
.zchip{display:inline-block;min-width:2.1rem;text-align:center;padding:.15rem .5rem;border-radius:999px;font-weight:800;font-size:.85rem;border:2px solid var(--zc);background:#fff;color:#1b1200;cursor:pointer}
.zchip.on{background:var(--zc);color:#fff}
.zinfo{margin-left:auto;color:#6b6450;font-weight:600}
.zblk{border:2px solid var(--zc);border-radius:8px;padding:.35rem .5rem .1rem 2.1rem;position:relative;background:#fffdf7}
.zlab{position:absolute;left:.45rem;top:.3rem;font:800 1.05rem system-ui;color:var(--zc)}
.znote{position:absolute;right:.5rem;top:.25rem;font-size:.75rem;color:#c0630b;font-weight:600}
.zl{display:flex;flex-wrap:wrap;gap:0 .95em;margin:.1rem 0 .5rem;font:800 clamp(20px,5.4vw,28px)/1.15 system-ui}
.zg{display:flex}
.zc{display:inline-flex;flex-direction:column;justify-content:flex-end;align-items:center;min-width:.95em;min-height:calc(var(--r)*1.15em);border-radius:6px;cursor:pointer}
.zc.mk{color:#c0630b;font-size:.7em;min-width:1.6em;justify-content:center}
.zc.cur{background:#e8a22c;box-shadow:0 0 0 2px #e8a22c}
.zc.nx{outline:2px dashed #e8a22c;outline-offset:-2px}
#zsw[hidden]{display:none!important}#zhint{display:block;font-weight:400;opacity:.8}`;
    document.head.appendChild(css);
  }

  const COL = { A: '#2e8b3a', B: '#e67e22', C: '#1aa3d9', D: '#8e5bd0', E: '#c2185b' };
  const colOf = l => COL[(l || 'A')[0].toUpperCase()] || '#6b6450';
  let ST = null, SHEETS = null, shown = -1, curEl = null, nxEl = null, lastKey = '', report = '';
  const mOf = t => { let i = 0; const m = S.ms; while (i < m.length - 2 && t >= m[i + 1] - 1e-6) i++; return i + 1 };

  function blockHTML(b) {
    const R = Math.max(2, ...b.cells.map(c => c.g === '#' ? 0 : c.g.length));
    let n = 0, open = 0, h = `<div class="zblk" style="--zc:${colOf(b.label)};--r:${R}"><span class="zlab">${b.label}</span>${b.note ? `<span class="znote">${b.note}</span>` : ''}`;
    b.lines.forEach(l => {
      h += '<div class="zl">';
      let g = false;
      l.forEach((c, i) => {
        if (!g || c.gap > 0) { if (g) h += '</div>'; h += '<div class="zg">'; g = true }
        if (c.g === '#') { h += `<span class="zc mk">${open ? ':‖' : '‖:'}</span>`; open ^= 1 }
        else h += `<span class="zc" data-c="${n}">${[...c.g].map(d => `<b>${d}</b>`).join('')}</span>`;
        n++;
      });
      h += '</div></div>';
    });
    return h + '</div>';
  }

  function ensureDom() {
    let z = document.getElementById('zettel');
    if (!z) {
      z = document.createElement('div'); z.id = 'zettel';
      z.innerHTML = '<div class="zbar"></div><div class="zbody"></div>';
      document.getElementById('score').appendChild(z);
      z.addEventListener('click', e => {
        e.stopPropagation();
        const c = e.target.closest('.zc[data-c]'), ch = e.target.closest('.zchip');
        if (ch && ST) { const t = ST.tiles[+ch.dataset.t]; jump(Math.max(0, S.mel[t.start].s)); return }
        if (c && ST && shown >= 0) { const f = ST.first[shown][+c.dataset.c]; if (f !== undefined) jump(Math.max(0, S.mel[f].s)) }
      });
    }
    return z;
  }

  function showTile(ti) {
    shown = ti;
    const z = ensureDom(), t = ST.tiles[ti], b = ST.blocks[t.b];
    z.querySelector('.zbody').innerHTML = b.html || (b.html = blockHTML(b));
    z.querySelectorAll('.zchip').forEach(c => c.classList.toggle('on', +c.dataset.t === ti));
    const m1 = mOf(S.mel[t.start].s), m2 = mOf(S.mel[t.end - 1].s);
    z.querySelector('.zinfo').textContent = 'Takt ' + m1 + '–' + m2 + (t.occ > 1 ? ' · ' + t.occ + '. Mal' : '');
    curEl = nxEl = null; lastKey = '';
  }

  function buildBar() {
    const z = ensureDom();
    z.querySelector('.zbar').innerHTML = ST.tiles.map((t, i) => {
      const l = ST.blocks[t.b].label;
      return `<span class="zchip" data-t="${i}" style="--zc:${colOf(l)}">${l}</span>`;
    }).join('') + '<span class="zinfo"></span>';
  }

  function pick(name) {
    if (!SHEETS || !SHEETS.length) return null;
    const v = s => String(s).replace(/ \(\d+\)$/, '').trim().toLowerCase();
    const w = v(name || '');
    return SHEETS.find(s => v(s.voice) === w) || (w === 'bariton 2' ? SHEETS.find(s => v(s.voice) === 'bariton') : null) || (SHEETS.length === 1 && !SHEETS[0].voice ? SHEETS[0] : null);
  }

  let boundKey = '';
  API.use = function () {
    try {
      if (!SHEETS || typeof S === 'undefined' || !S.mel || !S.mel.length) return false;
      if (P.zet === false) return false;
      const sheet = pick(S.parts[S.sel] && S.parts[S.sel].name);
      if (!sheet) { report = 'Auf dem Zettel gibt es keine Stimme „' + (S.parts[S.sel] ? S.parts[S.sel].name : '') + '“.'; hint(); return false }
      const G = S.mel.map(n => gr(n) || '?');
      const key = sheet.voice + '|' + G.join(',');
      if (key !== boundKey) {
        boundKey = key;
        ST = bind(G, sheet);
        const lab = ST.tiles.map(t => ST.blocks[t.b].label).join(' ');
        const bad = ST.tiles.reduce((a, t) => a + t.bad.length, 0);
        report = ST.coverage >= 0.5
          ? 'Zettel erkannt: ' + lab + ' · ' + Math.round(ST.coverage * 100) + ' % der Noten' + (bad ? ' · ' + bad + ' Abweichung' + (bad > 1 ? 'en' : '') + ' (Zahlen weichen von der MXL ab)' : '')
          : 'Zettel passt nicht zu diesem Lied (' + Math.round(ST.coverage * 100) + ' % erkannt).';
        buildBar(); shown = -1;
        if (ST.coverage >= 0.5 && bad) console.warn('Zettel-Abweichungen (Takt):', ST.tiles.flatMap(t => t.bad.map(i => mOf(S.mel[i].s))));
      }
      hint();
      return !!ST && ST.coverage >= 0.5;
    } catch (e) { console.error('Zettel', e); return false }
  };

  function hint() {
    const el = document.getElementById('zhint');
    if (el) el.textContent = report;
  }

  API.show = function () {
    const sc = document.getElementById('score');
    sc.classList.add('zt');
    ensureDom();
    const tc = document.getElementById('tcur'); if (tc) tc.style.display = 'none';
    API.live = true; shown = -1; lastKey = '';
    API.sync(typeof DT === 'function' ? DT() : S.t);
  };
  API.hide = function () { API.live = false; const sc = document.getElementById('score'); sc && sc.classList.remove('zt') };

  API.sync = function (T) {
    if (!ST || !API.live) return;
    const mel = S.mel;
    let lo = -1, hi = mel.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (mel[mid].s <= T + 1e-6) lo = mid; else hi = mid - 1 }
    const e = ST.nm[Math.max(0, lo)];
    if (!e) return;
    if (e.t !== shown) showTile(e.t);
    const nxt = ST.nm[Math.min(mel.length - 1, lo + 1)];
    const key = e.c + '/' + (lo < 0 || e.pre ? 'p' : '') + '/' + (nxt && nxt.t === e.t ? nxt.c : -1);
    if (key === lastKey) return;
    lastKey = key;
    const body = document.querySelector('#zettel .zbody');
    curEl && curEl.classList.remove('cur'); nxEl && nxEl.classList.remove('nx');
    const q = c => body.querySelector('.zc[data-c="' + c + '"]');
    if (lo >= 0 && !e.pre) { curEl = q(e.c); curEl && curEl.classList.add('cur') } else curEl = null;
    if (nxt && nxt.t === e.t && nxt.c !== e.c) { nxEl = q(nxt.c); nxEl && nxEl.classList.add('nx') } else if (lo < 0) { nxEl = q(e.c); nxEl && nxEl.classList.add('nx') } else nxEl = null;
    const el = curEl || nxEl, sc = document.getElementById('score');
    if (el) {
      const top = el.offsetTop - 0, bot = top + el.offsetHeight;
      let off = 0, p = el.offsetParent;
      while (p && p !== sc) { off += p.offsetTop; p = p.offsetParent }
      const y = off + top;
      if (y < sc.scrollTop + 8 || y + el.offsetHeight > sc.scrollTop + sc.clientHeight - 8)
        sc.scrollTo({ top: Math.max(0, y - sc.clientHeight * 0.35), behavior: 'smooth' });
    }
  };

  API.reset = function () { SHEETS = null; ST = null; boundKey = ''; shown = -1; report = ''; API.hide(); hint(); const sw = document.getElementById('zsw'); if (sw) sw.hidden = true };
  API.ok = () => !!SHEETS && SHEETS.length > 0;
  API.setSheets = s => { SHEETS = s };

  async function readPdf(buf) {
    const m = await import(new URL('lib/pdf.min.js', document.baseURI).href);
    m.GlobalWorkerOptions.workerSrc = new URL('lib/pdf.worker.min.js', document.baseURI).href;
    const d = await m.getDocument({ data: new Uint8Array(buf) }).promise, pages = [];
    for (let p = 1; p <= d.numPages; p++) {
      const tc = await (await d.getPage(p)).getTextContent();
      pages.push(tc.items.filter(it => it.str != null).map(it => ({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width, s: Math.abs(it.transform[3] || it.transform[0]) })));
    }
    return pages;
  }

  API.load = async function (e0, file) {
    API.reset();
    const base = String(file).replace(/\.[^.]+$/, '');
    const cand = e0.zettel ? [e0.zettel] : [base + '.pdf'];
    for (const f of cand) {
      try {
        const r = await fetch('songs/' + f, { cache: 'no-cache' });
        if (!r.ok) continue;
        const ct = r.headers.get('content-type') || '';
        if (/html/i.test(ct)) continue;
        SHEETS = parseSheets(await readPdf(await r.arrayBuffer()));
        if (SHEETS.length) { const sw = document.getElementById('zsw'); if (sw) sw.hidden = false; return true }
      } catch (e) { console.warn('Zettel konnte nicht gelesen werden', f, e) }
    }
    SHEETS = null;
    return false;
  };

  if (typeof document !== 'undefined') {
    const zt = document.getElementById('zet');
    if (zt) {
      zt.checked = P.zet !== false;
      zt.onchange = () => { P.zet = zt.checked; save(); if (S.parts.length) applyVis() };
    }
  }

  root.ZT = API;
  if (typeof module !== 'undefined') module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
