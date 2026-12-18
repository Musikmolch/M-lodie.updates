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
      const okx = /^[0-9#xX× ]+$/.test(s), isc = ch => /[0-9#]/.test(ch) || (okx && /[xX×]/.test(ch));
      let tot = 0;
      for (const c of s) tot += c === ' ' ? 1 : 2;
      const k = it.w / tot;
      let cum = 0;
      for (const c of s) {
        const w = c === ' ' ? 1 : 2;
        if (c !== ' ' && isc(c)) out.push({ t: c.toLowerCase() === '×' ? 'x' : c.toLowerCase(), x: it.x + (cum + w / 2) * k, y: it.y, s: it.s });
        cum += w;
      }
    }
    return out;
  }

  function parseSheet(items) {
    const runs = items.filter(i => /^[0-9#xX× ]+$/.test(i.str) && i.str.replace(/ /g, '').length >= 2 && /[0-9]/.test(i.str));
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
          gap: i ? Math.max(0, Math.round((k.x - cl[i - 1].x) / cw) - 1) : 0,
          rel: i ? Math.round((k.x - cl[i - 1].x) / cw * 100) / 100 : 1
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
  // "#" … "#" auf dem Zettel: der Abschnitt dazwischen wird wiederholt.
  // Ohne Zahl hinter dem schließenden "#": 2 Durchgänge. Mit Zahl und x (z.B. "#3x"): so viele Durchgänge insgesamt.
  // Ohne "x" gilt eine Zahl nur dann als Wiederholungszahl, wenn sie direkt am "#" klebt oder 4 und größer ist
  // (1–3 mit Abstand sind Ventilgriffe, also Noten).
  function expand(block) {
    const cells = [];
    block.lines.forEach((l, li) => l.forEach((c, ci) => cells.push({ li, ci, g: c.g, rel: c.rel === undefined ? 1 : c.rel, mk: 0, cnt: 0 })));
    const out = [];
    let open = -1;
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      if (c.g === '#') {
        c.mk = 1;
        if (open < 0) open = out.length;
        else {
          let n = 2, j = i + 1, d = '';
          const same = k => cells[k] && cells[k].li === c.li;
          // "#3x" / "#12x": Zahl (1–2 Ziffern) mit "x" = so viele Durchgänge, egal ob mit oder ohne Abstand
          while (same(j) && /^\d$/.test(cells[j].g) && d.length < 2 && (d === '' || cells[j].rel < 0.8)) { d += cells[j].g; j++ }
          if (d && same(j) && cells[j].g === 'x') { n = Math.max(1, +d); for (let k = i + 1; k <= j; k++) cells[k].cnt = 1; i = j }
          else {
            // ohne "x": nur eine Zahl, die direkt am # klebt oder 4 und größer ist
            const nx = cells[i + 1];
            if (nx && same(i + 1) && /^\d$/.test(nx.g) && (nx.rel < 0.8 || +nx.g >= 4)) { n = Math.max(1, +nx.g); nx.cnt = 1; i++ }
          }
          const seg = out.slice(open);
          for (let r = 1; r < n; r++) out.push(...seg);
          open = -1;
        }
      } else out.push(i);
    }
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

  /* ---------- 3. Anzeige (normale Spielansicht und Live-Notenzettel) ---------- */
  const API = { parseSheets, expand, tile, bind, live: false };

  if (typeof document !== 'undefined') {
    const css = document.createElement('style');
    css.textContent = `
.zettel{display:none;padding:.4rem .5rem .6rem;color:#1b1200;font-size:clamp(20px,5.4vw,28px)}
#score.zt{height:auto!important;min-height:150px;max-height:46dvh;overflow:auto!important;touch-action:pan-y}
#score.zt #zettel{display:block}
#score.zt.zf{height:44dvh!important;min-height:200px;max-height:none!important;overflow:hidden!important}
#score.zt.zf #zettel{display:none}
#score.zt.zf #zfull{display:flex;height:100%}
#lscore.lz #lstrip{visibility:hidden}
#lscore.lz.lf #lzettel{display:none!important}
#lscore.lz.lf #lzfull{display:flex;position:absolute;inset:0;font-size:calc(clamp(22px,min(6.4vw,8.5dvh),46px)*var(--zs,1))}
.zfv{display:none;flex-direction:column;color:#1b1200;font-size:clamp(20px,5.4vw,28px)}
.zfv .zbar{padding:.4rem .6rem 0;margin-bottom:.2rem}
.zvp{flex:1;min-height:0;overflow:hidden;position:relative;touch-action:none}
.zcont{position:absolute;left:0;top:0;padding:.3rem .6rem .8rem;will-change:transform;transition:transform .35s ease-out}
.zcont .zbw{margin-bottom:.7rem;opacity:.5;transition:opacity .3s;width:max-content}
.zcont .zbw.act{opacity:1}
.zcont .zl{flex-wrap:nowrap}
#lscore.lz:not(.lf) #lzettel{display:block;position:absolute;inset:0;overflow-y:auto;touch-action:pan-y;font-size:calc(clamp(22px,min(6.4vw,8.5dvh),46px)*var(--zs,1));padding:.5rem .6rem .8rem}
.zbar{display:flex;gap:.3rem;flex-wrap:wrap;align-items:center;margin-bottom:.4rem;font-size:.8rem}
.zchip{display:inline-block;min-width:2.1rem;text-align:center;padding:.15rem .5rem;border-radius:999px;font-weight:800;font-size:.85rem;border:2px solid var(--zc);background:#fff;color:#1b1200;cursor:pointer}
.zchip.on{background:var(--zc);color:#fff}
.zinfo{margin-left:auto;color:#6b6450;font-weight:600}
.zblk{border:2px solid var(--zc);border-radius:8px;padding:.35rem .5rem .1rem 2.1rem;position:relative;background:#fffdf7}
.zlab{position:absolute;left:.45rem;top:.3rem;font:800 1.05rem system-ui;color:var(--zc)}
.znote{position:absolute;right:.5rem;top:.25rem;font-size:.75rem;color:#c0630b;font-weight:600}
.zl{display:flex;flex-wrap:wrap;gap:0 .95em;margin:.1rem 0 .5rem;font:800 1em/1.15 system-ui}
.zg{display:flex}
.zc{display:inline-flex;flex-direction:column;justify-content:flex-end;align-items:center;min-width:.95em;min-height:calc(var(--r)*1.15em);border-radius:6px;cursor:pointer}
.zc.mk{color:#c0630b;justify-content:flex-end}
.zc.cur{background:#e8a22c;box-shadow:0 0 0 2px #e8a22c}
.zc.nx{outline:2px dashed #e8a22c;outline-offset:-2px}
#zsw[hidden],#lzt[hidden]{display:none!important}#zhint{display:block;font-weight:400;opacity:.8}
#lzt{font-size:1.1rem}#lzt.off{opacity:.45}`;
    document.head.appendChild(css);
  }

  const COL = { A: '#2e8b3a', B: '#e67e22', C: '#1aa3d9', D: '#8e5bd0', E: '#c2185b' };
  const colOf = l => COL[(l || 'A')[0].toUpperCase()] || '#6b6450';
  let ST = null, SHEETS = null, report = '', boundKey = '', boundBars = 0;
  const mOf = t => { let i = 0; const m = S.ms; while (i < m.length - 2 && t >= m[i + 1] - 1e-6) i++; return i + 1 };

  function blockHTML(b) {
    const R = Math.max(2, ...b.cells.map(c => c.mk || c.cnt ? 0 : c.g.length));
    let n = 0, h = `<div class="zblk" style="--zc:${colOf(b.label)};--r:${R}"><span class="zlab">${b.label}</span>${b.note ? `<span class="znote">${b.note}</span>` : ''}`;
    b.lines.forEach(l => {
      h += '<div class="zl">';
      let g = false;
      l.forEach(c => {
        if (!g || c.gap > 0) { if (g) h += '</div>'; h += '<div class="zg">'; g = true }
        const cell = b.cells[n];
        if (cell.mk || cell.cnt) h += `<span class="zc mk">${cell.g}</span>`;
        else h += `<span class="zc" data-c="${n}">${[...c.g].map(d => `<b>${d}</b>`).join('')}</span>`;
        n++;
      });
      h += '</div></div>';
    });
    return h + '</div>';
  }

  // Wo im Zettel steht der Cursor zur Zeit T?  e = Zelle, pre = „kommt als Nächstes“ (noch kein Ton), nxt = übernächste Zelle
  function locate(T) {
    const mel = S.mel;
    let lo = -1, hi = mel.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (mel[mid].s <= T + 1e-6) lo = mid; else hi = mid - 1 }
    let e = ST.nm[Math.max(0, lo)];
    if (!e) return null;
    let pre = lo < 0 || !!e.pre;
    // Blockwechsel: sobald der letzte Ton des Blocks hervorgehoben ist und kurz (ca. 0,4 s, höchstens 60 % bis zum
    // nächsten Block) zu sehen war, gilt der nächste Block mit seiner ersten Zelle als „kommt als Nächstes“
    if (!pre) {
      const nt = ST.tiles[e.t + 1], cu = ST.tiles[e.t];
      if (nt && lo >= cu.end - 1) {
        const ls = mel[cu.end - 1].s, gap = mel[nt.start].s - ls;
        const tp = typeof document !== 'undefined' && document.getElementById('tempo'), q = tp && +tp.value > 0 ? 60 / (+tp.value * (S.bq || 1)) : 0.6;
        if (T >= ls + Math.min(0.4 / q, 0.6 * gap) - 1e-6) { e = ST.nm[nt.start]; pre = true }
      }
    }
    return { e, pre, nxt: pre ? null : ST.nm[Math.min(mel.length - 1, lo + 1)] };
  }

  // Eine Ansicht: host = Behälter (#score oder #lscore), live = Live-Notenzettel
  function makeView(hostId, id, live) {
    let el = null, shown = -1, curEl = null, nxEl = null, lastKey = '', barKey = -1;
    const V = {};
    const jmp = t => {
      t = Math.max(0, t);
      if (!live) { jump(t); return }
      try { if (!S.run) LTAP = 1; jump(t); if (OWN.wait) { LTAP = 0; ownArm() } } catch (e) { jump(t) }
    };
    function dom() {
      if (el) return el;
      const host = document.getElementById(hostId);
      if (!host) return null;
      el = document.createElement('div');
      el.id = id; el.className = 'zettel' + (live ? ' zlive' : '');
      el.innerHTML = '<div class="zbar"></div><div class="zbody"></div>';
      const ref = live && document.getElementById('lcur');
      if (ref) host.insertBefore(el, ref); else host.appendChild(el);
      el.addEventListener('click', e => {
        e.stopPropagation();
        const c = e.target.closest('.zc[data-c]'), ch = e.target.closest('.zchip');
        if (ch && ST) jmp(S.mel[ST.tiles[+ch.dataset.t].start].s);
        else if (c && ST && shown >= 0) { const f = ST.first[shown][+c.dataset.c]; if (f !== undefined) jmp(S.mel[f].s) }
      });
      if (live) ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'].forEach(n => el.addEventListener(n, e => e.stopPropagation()));
      return el;
    }
    function bar() {
      el.querySelector('.zbar').innerHTML = ST.tiles.map((t, i) => {
        const l = ST.blocks[t.b].label;
        return `<span class="zchip" data-t="${i}" style="--zc:${colOf(l)}">${l}</span>`;
      }).join('') + '<span class="zinfo"></span>';
      barKey = boundBars; shown = -1;
    }
    function showTile(ti) {
      shown = ti;
      const t = ST.tiles[ti], b = ST.blocks[t.b];
      el.querySelector('.zbody').innerHTML = b.html || (b.html = blockHTML(b));
      (live ? el : document.getElementById('score')).scrollTop = 0;
      el.querySelectorAll('.zchip').forEach(c => c.classList.toggle('on', +c.dataset.t === ti));
      el.querySelector('.zinfo').textContent = 'Takt ' + mOf(S.mel[t.start].s) + '–' + mOf(S.mel[t.end - 1].s) + (t.occ > 1 ? ' · ' + t.occ + '. Mal' : '');
      curEl = nxEl = null; lastKey = '';
    }
    V.prepare = function () { if (!dom()) return false; if (barKey !== boundBars) bar(); return true };
    V.reset = function () { shown = -1; lastKey = ''; barKey = -1; curEl = nxEl = null };
    V.sync = function (T) {
      if (!ST || !V.prepare()) return;
      const L = locate(T);
      if (!L) return;
      const { e, pre, nxt } = L, mel = S.mel;
      if (e.t !== shown) showTile(e.t);
      const key = e.c + '/' + (pre ? 'p' : '') + '/' + (nxt && nxt.t === e.t ? nxt.c : -1);
      if (key === lastKey) return;
      lastKey = key;
      const body = el.querySelector('.zbody'), q = c => body.querySelector('.zc[data-c="' + c + '"]');
      curEl && curEl.classList.remove('cur'); nxEl && nxEl.classList.remove('nx');
      if (!pre) { curEl = q(e.c); curEl && curEl.classList.add('cur') } else curEl = null;
      if (pre) { nxEl = q(e.c); nxEl && nxEl.classList.add('nx') }
      else if (nxt && nxt.t === e.t && nxt.c !== e.c) { nxEl = q(nxt.c); nxEl && nxEl.classList.add('nx') }
      else nxEl = null;
      const c = curEl || nxEl, sc = live ? el : document.getElementById('score');
      if (c) {
        let off = c.offsetTop, p = c.offsetParent;
        while (p && p !== sc) { off += p.offsetTop; p = p.offsetParent }
        if (off < sc.scrollTop + 8 || off + c.offsetHeight > sc.scrollTop + sc.clientHeight - 8)
          sc.scrollTo({ top: Math.max(0, off - sc.clientHeight * 0.35), behavior: 'smooth' });
      }
    };
    return V;
  }


  const clp = (v, a, b) => Math.max(a, Math.min(b, v));
  // „Ganzer Zettel“: alle Blöcke in Papierreihenfolge untereinander, jede Zeile bleibt eine Zeile.
  // Der Cursor bleibt (so weit möglich) bei ca. 30 % der Breite, die Zeile läuft von rechts nach links durch;
  // bei neuer Zeile / neuem Block fährt die Ansicht nach unten (oder beim zweiten B wieder hoch).
  function makeFull(hostId, id, live) {
    let el = null, vp = null, cont = null, lastKey = '', first = true, curEl = null, nxEl = null, actEl = null;
    let cur = 0, tx = 0, ty = 0, built = -1, barKey = -1, dragged = false;
    const V = {};
    const jmp = t => {
      t = Math.max(0, t);
      if (!live) { jump(t); return }
      try { if (!S.run) LTAP = 1; jump(t); if (OWN.wait) { LTAP = 0; ownArm() } } catch (e) { jump(t) }
    };
    const apply = () => { cont.style.transform = 'translate3d(' + (-tx) + 'px,' + (-ty) + 'px,0)' };
    const maxX = () => Math.max(0, cont.offsetWidth - vp.clientWidth), maxY = () => Math.max(0, cont.offsetHeight - vp.clientHeight);
    function dom() {
      if (el) return el;
      const host = document.getElementById(hostId);
      if (!host) return null;
      el = document.createElement('div');
      el.id = id; el.className = 'zfv' + (live ? ' zlive2' : '');
      el.innerHTML = '<div class="zbar"></div><div class="zvp"><div class="zcont"></div></div>';
      vp = el.querySelector('.zvp'); cont = el.querySelector('.zcont');
      const ref = live && document.getElementById('lcur');
      if (ref) host.insertBefore(el, ref); else host.appendChild(el);
      el.addEventListener('click', e => {
        e.stopPropagation();
        if (dragged) { dragged = false; return }
        const c = e.target.closest('.zc[data-c]'), ch = e.target.closest('.zchip');
        if (ch && ST) { jmp(S.mel[ST.tiles[+ch.dataset.t].start].s); return }
        if (!c || !ST) return;
        const b = +c.closest('.zbw').dataset.b, ci = +c.dataset.c;
        // beim mehrfach gespielten Block (z. B. B) den Durchgang nehmen, der dem aktuellen am nächsten liegt
        const cand = ST.tiles.map((t, k) => k).filter(k => ST.tiles[k].b === b && ST.first[k][ci] !== undefined).sort((p, q) => Math.abs(p - cur) - Math.abs(q - cur) || q - p);
        if (cand.length) jmp(S.mel[ST.first[cand[0]][ci]].s);
      });
      let d = null;
      vp.addEventListener('pointerdown', e => { if (!S.run) d = { x: e.clientX, y: e.clientY, tx, ty, m: 0 } });
      vp.addEventListener('pointermove', e => {
        if (!d) return;
        const dx = e.clientX - d.x, dy = e.clientY - d.y;
        if (!d.m && Math.hypot(dx, dy) > 8) { d.m = 1; cont.style.transition = 'none' }
        if (d.m) { tx = clp(d.tx - dx, 0, maxX()); ty = clp(d.ty - dy, 0, maxY()); apply() }
      });
      const end = () => { if (d && d.m) { dragged = true; cont.style.transition = ''; setTimeout(() => { dragged = false }, 60) } d = null };
      vp.addEventListener('pointerup', end); vp.addEventListener('pointercancel', end);
      if (live) ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'].forEach(n => el.addEventListener(n, e => e.stopPropagation()));
      return el;
    }
    V.prepare = function () {
      if (!dom()) return false;
      if (barKey !== boundBars) {
        el.querySelector('.zbar').innerHTML = ST.tiles.map((t, i) => {
          const l = ST.blocks[t.b].label;
          return `<span class="zchip" data-t="${i}" style="--zc:${colOf(l)}">${l}</span>`;
        }).join('') + '<span class="zinfo"></span>';
        cont.innerHTML = ST.blocks.map((b, i) => `<div class="zbw" data-b="${i}">${b.html || (b.html = blockHTML(b))}</div>`).join('');
        barKey = boundBars; curEl = nxEl = actEl = null; lastKey = ''; first = true; tx = ty = 0; apply();
      }
      return true;
    };
    V.reset = function () { lastKey = ''; first = true; barKey = -1; curEl = nxEl = actEl = null };
    V.touch = function () { lastKey = '' };
    V.sync = function (T) {
      if (!ST || !V.prepare()) return;
      const L = locate(T);
      if (!L) return;
      const { e, pre, nxt } = L;
      const key = e.t + '|' + e.c + '|' + (pre ? 'p' : '') + '|' + (nxt && nxt.t === e.t ? nxt.c : -1);
      if (key === lastKey) return;
      const t = ST.tiles[e.t], bw = cont.children[t.b], q = c => bw.querySelector('.zc[data-c="' + c + '"]');
      curEl && curEl.classList.remove('cur'); nxEl && nxEl.classList.remove('nx');
      curEl = nxEl = null;
      if (!pre) { curEl = q(e.c); curEl && curEl.classList.add('cur') }
      if (pre) nxEl = q(e.c); else if (nxt && nxt.t === e.t && nxt.c !== e.c) nxEl = q(nxt.c);
      nxEl && nxEl.classList.add('nx');
      if (actEl !== bw) { actEl && actEl.classList.remove('act'); bw.classList.add('act'); actEl = bw }
      el.querySelectorAll('.zchip').forEach(c => c.classList.toggle('on', +c.dataset.t === e.t));
      el.querySelector('.zinfo').textContent = 'Takt ' + mOf(S.mel[t.start].s) + '–' + mOf(S.mel[t.end - 1].s) + (t.occ > 1 ? ' · ' + t.occ + '. Mal' : '');
      const c = curEl || nxEl, vw = vp.clientWidth, vh = vp.clientHeight;
      if (!c || !vw || !vh) return;            // noch nicht sichtbar: im nächsten Bild erneut versuchen
      lastKey = key; cur = e.t;
      const line = c.closest('.zl'), blk = c.closest('.zblk');
      const pos = n => { let x = 0, y = 0; while (n && n !== cont) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent } return { x, y } };
      const pc = pos(c), pl = pos(line), pb = pos(blk);
      tx = clp(pc.x + c.offsetWidth / 2 - vw * 0.3, 0, Math.max(0, pb.x + blk.offsetWidth + 8 - vw));
      ty = clp(pl.y - vh * 0.2, 0, maxY());
      if (first) { cont.style.transition = 'none'; apply(); void cont.offsetWidth; cont.style.transition = ''; first = false } else apply();
    };
    return V;
  }

  const VN = typeof document !== 'undefined' ? makeView('score', 'zettel', false) : null;
  const VL = typeof document !== 'undefined' ? makeView('lscore', 'lzettel', true) : null;
  const VNF = typeof document !== 'undefined' ? makeFull('score', 'zfull', false) : null;
  const VLF = typeof document !== 'undefined' ? makeFull('lscore', 'lzfull', true) : null;
  if (typeof window !== 'undefined') window.addEventListener('resize', () => { VNF && VNF.touch(); VLF && VLF.touch() });

  function pick(name) {
    if (!SHEETS || !SHEETS.length) return null;
    const v = s => String(s).replace(/ \(\d+\)$/, '').trim().toLowerCase();
    const w = v(name || '');
    return SHEETS.find(s => v(s.voice) === w) || (w === 'bariton 2' ? SHEETS.find(s => v(s.voice) === 'bariton') : null) || (SHEETS.length === 1 && !SHEETS[0].voice ? SHEETS[0] : null);
  }

  let memoMel = null, memoKey = '', memoRes = false;
  function hint() { const el = document.getElementById('zhint'); if (el) el.textContent = report }

  API.use = function () {
    try {
      if (!SHEETS || typeof S === 'undefined' || !S.mel || !S.mel.length) return false;
      const gk = S.sel + '|' + P.ins + '|' + P.zet + '|' + ((P.g && P.g[P.ins]) || []).join(',') + '|' + S.mel.length;
      if (S.mel === memoMel && gk === memoKey) return memoRes;
      memoMel = S.mel; memoKey = gk; memoRes = false;
      if (P.zet === false) return false;
      const sheet = pick(S.parts[S.sel] && S.parts[S.sel].name);
      if (!sheet) { report = 'Auf dem Zettel gibt es keine Stimme „' + (S.parts[S.sel] ? S.parts[S.sel].name : '') + '“.'; hint(); return false }
      const G = S.mel.map(n => gr(n) || '?');
      const key = sheet.voice + '|' + G.join(',');
      if (key !== boundKey) {
        boundKey = key;
        ST = bind(G, sheet);
        boundBars++;
        const lab = ST.tiles.map(t => ST.blocks[t.b].label).join(' ');
        const bad = ST.tiles.reduce((a, t) => a + t.bad.length, 0);
        report = ST.coverage >= 0.5
          ? 'Zettel erkannt: ' + lab + ' · ' + Math.round(ST.coverage * 100) + ' % der Noten' + (bad ? ' · ' + bad + ' Abweichung' + (bad > 1 ? 'en' : '') + ' (Zahlen weichen von der MXL ab)' : '')
          : 'Zettel passt nicht zu diesem Lied (' + Math.round(ST.coverage * 100) + ' % erkannt).';
        if (ST.coverage >= 0.5 && bad) console.warn('Zettel-Abweichungen (Takt):', ST.tiles.flatMap(t => t.bad.map(i => mOf(S.mel[i].s))));
      }
      hint();
      memoRes = !!ST && ST.coverage >= 0.5;
      return memoRes;
    } catch (e) { console.error('Zettel', e); return false }
  };

  /* normale Spielansicht */
  API.show = function () {
    const sc0 = document.getElementById('score');
    sc0.classList.add('zt'); sc0.classList.toggle('zf', !!P.zfull);
    VNF.reset();
    const tc = document.getElementById('tcur'); if (tc) tc.style.display = 'none';
    API.live = true;
    VN.reset();
    API.sync(typeof DT === 'function' ? DT() : S.t);
  };
  API.hide = function () { API.live = false; const sc = document.getElementById('score'); sc && sc.classList.remove('zt', 'zf') };
  API.sync = function (T) { if (API.live) (P.zfull ? VNF : VN).sync(T) };

  /* Live-Notenzettel: wird in jedem Bild aufgerufen, true = Zettel ist aktiv (Zahlenleiste ruht) */
  let liveOn = false, liveFull = false, zoomSet = null;
  API.liveFrame = function (T) {
    const on = API.use(), full = !!P.zfull, host = document.getElementById('lscore');
    if (on !== liveOn || full !== liveFull) {
      liveOn = on; liveFull = full;
      host.classList.toggle('lz', on);
      host.classList.toggle('lf', on && full);
      if (on) { VL.reset(); VLF.reset() }
      else if (typeof LG !== 'undefined' && LG) LG.dirty = 1;
    }
    if (!on) return false;
    const zs = P.lz || 1;
    if (zs !== zoomSet) { zoomSet = zs; ['lzettel', 'lzfull'].forEach(i => { const e = document.getElementById(i); e && e.style.setProperty('--zs', zs) }) }
    (full ? VLF : VL).sync(T);
    return true;
  };

  API.reset = function () {
    SHEETS = null; ST = null; boundKey = ''; memoMel = null; report = ''; liveOn = false;
    API.hide(); VN.reset(); VL.reset(); VNF.reset(); VLF.reset(); hint();
    const lh = document.getElementById('lscore'); lh && lh.classList.remove('lz', 'lf');
    ['zsw', 'zfw', 'lzt'].forEach(i => { const e = document.getElementById(i); if (e) e.hidden = true });
  };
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
        if (/html/i.test(r.headers.get('content-type') || '')) continue;
        SHEETS = parseSheets(await readPdf(await r.arrayBuffer()));
        if (SHEETS.length) {
          ['zsw', 'zfw', 'lzt'].forEach(i => { const e = document.getElementById(i); if (e) e.hidden = false });
          syncToggles();
          return true;
        }
      } catch (e) { console.warn('Zettel konnte nicht gelesen werden', f, e) }
    }
    SHEETS = null;
    return false;
  };

  function syncToggles() {
    const zt = document.getElementById('zet'), zf = document.getElementById('zfc'), lz = document.getElementById('lzt');
    if (zt) zt.checked = P.zet !== false;
    if (zf) zf.checked = !!P.zfull;
    if (lz) {
      lz.classList.toggle('off', P.zet === false);
      lz.textContent = P.zet !== false && P.zfull ? '📜' : '📄';
      lz.title = P.zet === false ? 'Zahlenleiste' : P.zfull ? 'Ganzer Zettel' : 'Zettel blockweise';
    }
  }
  function refresh() {
    syncToggles();
    if (typeof LIVE !== 'undefined' && LIVE) { if (typeof LG !== 'undefined' && LG) LG.dirty = 1 }
    else if (S.parts.length) applyVis();
  }
  function setZet(v) { P.zet = v; save(); refresh() }
  if (typeof document !== 'undefined') {
    const zt = document.getElementById('zet'), zf = document.getElementById('zfc'), lz = document.getElementById('lzt');
    if (zt) zt.onchange = () => setZet(zt.checked);
    if (zf) zf.onchange = () => { P.zfull = zf.checked; save(); refresh() };
    // Live-Taste: blockweise -> ganzer Zettel -> Zahlenleiste -> …
    if (lz) lz.onclick = () => {
      if (P.zet === false) { P.zet = true; P.zfull = false }
      else if (!P.zfull) P.zfull = true;
      else { P.zet = false; P.zfull = false }
      save(); refresh();
    };
    syncToggles();
  }

  root.ZT = API;
  if (typeof module !== 'undefined') module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
