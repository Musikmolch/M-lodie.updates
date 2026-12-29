/* Mölodie – Zettel-Ansicht ("Ganzer Zettel")
   Liest einen analogen Notenzettel (PDF, aus Excel gedruckt), gleicht seine Zahlen mit den Griffen der MXL ab
   und zeigt den ganzen Zettel in Papierreihenfolge mit Cursor. Datei: songs/<Name der MXL>.pdf  (oder "zettel" in index.json). */
(function (root) {
  'use strict';
  const VN_ = '(?:sopran|bariton|akkord)\\s*\\d?';
  const VR = new RegExp('^\\s*' + VN_ + '(?:\\s*[\\/,&+]\\s*' + VN_ + ')*\\s*$', 'i');
  // Stimmenname vereinheitlichen: "Bariton1", "Bariton 1", "bariton (2)" -> "bariton"; "Bariton 2" bleibt "bariton 2"
  const vkey = s => String(s || '').toLowerCase().replace(/\s*\(\d+\)\s*$/, '').replace(/\s+/g, ' ').trim().replace(/([a-zäöü])\s*(\d+)$/, '$1 $2').replace(/ 1$/, '');
  const vkeys = s => String(s || '').split(/[\/,&+]/).map(vkey).filter(Boolean);
  const LETTER = /[A-Za-zÄÖÜäöüß]{2,}/;
  const NUMTOK = /^[0-9#xX×. ]+$/;
  const DOTS = /^[\s.·•…]+$/;
  const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const clp = (v, a, b) => Math.max(a, Math.min(b, v));

  /* ---------- 0. Farben: Seite rendern und die Farbe jedes Zeichens aus dem Bild lesen ---------- */
  // imgs[Seite] = { data, width, height, vp }  (vp = pdf.js-Viewport).  Ergebnis: '' = schwarz/Standard, sonst "rgb(r,g,b)"
  function makeSampler(imgs) {
    const f = function (pg, x, y, s, w) {
      const im = imgs[pg];
      if (!im) return '';
      const a = im.vp.convertToViewportPoint(x - 0.45 * w, y + 0.68 * s), b = im.vp.convertToViewportPoint(x + 0.45 * w, y + 0.08 * s);
      const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0]))), x1 = Math.min(im.width - 1, Math.ceil(Math.max(a[0], b[0])));
      const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1]))), y1 = Math.min(im.height - 1, Math.ceil(Math.max(a[1], b[1])));
      const px = [];
      for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
        const i = (yy * im.width + xx) * 4, r = im.data[i], g = im.data[i + 1], bl = im.data[i + 2], l = 0.299 * r + 0.587 * g + 0.114 * bl;
        if (l < 170) px.push([l, r, g, bl]);
      }
      if (px.length < 3) return '';
      // Farbe der Mehrheit der Pixel (Farbton in 12 Stufen, dazu „neutral“): so zählen schmale Linien neben der Ziffer
      // (roter Rahmen, rot gestrichelter Strich) nicht, wenn die Ziffer selbst eine andere Farbe hat
      const bin = p => {
        const mx = Math.max(p[1], p[2], p[3]), mn = Math.min(p[1], p[2], p[3]);
        if (mx - mn < 45) return 12;
        let h;
        if (mx === p[1]) h = ((p[2] - p[3]) / (mx - mn) + 6) % 6; else if (mx === p[2]) h = (p[3] - p[1]) / (mx - mn) + 2; else h = (p[1] - p[2]) / (mx - mn) + 4;
        return Math.floor(h * 2) % 12;
      };
      const cnt = new Array(13).fill(0);
      px.forEach(p => { cnt[bin(p)]++ });
      let top = 0;
      for (let k = 1; k < 13; k++) if (cnt[k] > cnt[top]) top = k;
      const use = px.filter(p => bin(p) === top);
      if (top === 12) return '';
      use.sort((p, q) => p[0] - q[0]);
      const n = Math.max(3, Math.ceil(use.length * 0.4));
      let r = 0, g = 0, bl = 0;
      for (let k = 0; k < Math.min(n, use.length); k++) { r += use[k][1]; g += use[k][2]; bl += use[k][3] }
      const m = Math.min(n, use.length);
      r /= m; g /= m; bl /= m;
      return 'rgb(' + Math.round(r) + ',' + Math.round(g) + ',' + Math.round(bl) + ')';
    };
    f.bar = (pg, xa, xb, yHi, yLo) => barColor(imgs, pg, xa, xb, yHi, yLo);
    // Strich unter einem Zeichen (Grundlinie y, Breite w): {d, t, col} in pt unter der Grundlinie, oder null
    f.ul = function (pg, x, y, s, w) {
      const im = imgs[pg];
      if (!im || !(w > 0)) return null;
      const sc = im.vp.scale || 2, cx = [x - 0.42 * w, x + 0.42 * w];
      const a = im.vp.convertToViewportPoint(cx[0], y), b = im.vp.convertToViewportPoint(cx[1], y);
      const xa = Math.max(0, Math.floor(Math.min(a[0], b[0]))), xb = Math.min(im.width - 1, Math.ceil(Math.max(a[0], b[0])));
      const yb = a[1], rows = [];
      const r0 = Math.ceil(yb + 0.05 * s * sc), r1 = Math.floor(yb + 0.32 * s * sc);
      for (let yy = r0; yy <= r1 && yy < im.height; yy++) {
        let n = 0;
        for (let xx = xa; xx <= xb; xx++) { const i = (yy * im.width + xx) * 4; if (0.299 * im.data[i] + 0.587 * im.data[i + 1] + 0.114 * im.data[i + 2] < 200) n++ }
        rows.push(n >= 0.7 * (xb - xa + 1));
      }
      const k = rows.indexOf(true);
      if (k < 0) return null;
      let e = k; while (e + 1 < rows.length && rows[e + 1]) e++;
      // Länge des Strichs unter der Ziffer messen: ein Strich ist kurz (eine Zelle, ggf. ein paar Zellen nebeneinander).
      // Eine lange durchgehende Linie (z. B. der Rahmen eines Blocks) ist kein Strich.
      const rowY = r0 + k + ((e - k) >> 1), xc = Math.round((a[0] + b[0]) / 2), lim = Math.ceil(7 * w * sc);
      const ink = xx => { const i = (rowY * im.width + xx) * 4; return 0.299 * im.data[i] + 0.587 * im.data[i + 1] + 0.114 * im.data[i + 2] < 200 };
      let xl = xc, xr = xc;
      while (xl > 0 && ink(xl - 1) && xc - xl < lim) xl--;
      while (xr < im.width - 1 && ink(xr + 1) && xr - xc < lim) xr++;
      if (xc - xl >= lim || xr - xc >= lim) return null;
      const len = (xr - xl + 1) / sc;
      let r = 0, g = 0, bl = 0, c = 0;
      for (let yy = r0 + k; yy <= r0 + e; yy++) for (let xx = xa; xx <= xb; xx++) {
        const i = (yy * im.width + xx) * 4;
        if (0.299 * im.data[i] + 0.587 * im.data[i + 1] + 0.114 * im.data[i + 2] < 200) { r += im.data[i]; g += im.data[i + 1]; bl += im.data[i + 2]; c++ }
      }
      r /= c; g /= c; bl /= c;
      return { d: (r0 + k - yb) / sc, t: (e - k + 1) / sc, len, col: Math.max(r, g, bl) - Math.min(r, g, bl) < 45 ? '' : 'rgb(' + Math.round(r) + ',' + Math.round(g) + ',' + Math.round(bl) + ')' };
    };
    return f;
  }
  // Farbe des Rahmenbalkens links neben einem Block (Bereich in PDF-Koordinaten). '' = nichts gefunden, '#333' = schwarz/grau
  function barColor(imgs, pg, xa, xb, yHi, yLo) {
    const im = imgs[pg];
    if (!im || xb <= xa) return '';
    const a = im.vp.convertToViewportPoint(xa, yHi), b = im.vp.convertToViewportPoint(xb, yLo);
    const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0]))), x1 = Math.min(im.width - 1, Math.ceil(Math.max(a[0], b[0])));
    const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1]))), y1 = Math.min(im.height - 1, Math.ceil(Math.max(a[1], b[1])));
    const px = [];
    for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
      const i = (yy * im.width + xx) * 4, r = im.data[i], g = im.data[i + 1], bl = im.data[i + 2], l = 0.299 * r + 0.587 * g + 0.114 * bl;
      if (l < 200) px.push([l, r, g, bl]);
    }
    if (px.length < 6) return '';
    const colored = px.filter(p => Math.max(p[1], p[2], p[3]) - Math.min(p[1], p[2], p[3]) >= 45);
    const use = colored.length >= 6 ? colored : px;
    use.sort((p, q) => p[0] - q[0]);
    const n = Math.max(3, Math.ceil(use.length * 0.4));
    let r = 0, g = 0, bl = 0;
    for (let k = 0; k < n; k++) { r += use[k][1]; g += use[k][2]; bl += use[k][3] }
    r /= n; g /= n; bl /= n;
    return Math.max(r, g, bl) - Math.min(r, g, bl) < 45 ? '#333' : 'rgb(' + Math.round(r) + ',' + Math.round(g) + ',' + Math.round(bl) + ')';
  }
  // Rot = nur Bariton ('r'), Blau = nur Sopran ('b') – nur wenn ein Zettel für mehrere Stimmen gilt
  function colCls(c) {
    const m = /rgb\((\d+),(\d+),(\d+)\)/.exec(c || '');
    if (!m) return '';
    const r = +m[1], g = +m[2], b = +m[3];
    if (r > 150 && g < 110 && b < 110) return 'r';
    if (b > 150 && r < 110 && g < 170) return 'b';
    return '';
  }

  /* ---------- 1. PDF-Textelemente -> Zettel-Blöcke ---------- */
  // Jede Ziffer bekommt ihre x-Position (Ziffer = 2 Einheiten, Leerzeichen = 1 Einheit breit)
  function chars(items, smp) {
    const out = [];
    for (const it of items) {
      const s = it.str;
      let tot = 0;
      for (const c of s) tot += c === ' ' || c === '.' ? 1 : 2;
      const k = it.w / tot;
      let cum = 0;
      for (const c of s) {
        const w = c === ' ' || c === '.' ? 1 : 2;
        if (c !== ' ') {
          const cx = it.x + (cum + w / 2) * k, o = { t: c === '×' ? 'x' : c.toLowerCase(), x: cx, y: it.y, s: it.s, w: w * k, col: '', pg: it.pg, off: (it.y0 || 0) - it.y };
          if (smp && c !== '.') o.col = smp(it.pg, cx, it.y0, it.s, w * k);
          out.push(o);
        }
        cum += w;
      }
    }
    return out;
  }

  /* ---------- Akkorde: Namen auf dem Zettel und Töne in der MXL auf eine gemeinsame Schreibweise bringen ---------- */
  const CHORD = /^[A-G](?:#|b|♯|♭)?(?:maj|min|dim|aug|sus|add|m|M|\+|°)?(?:5|6|7|9|11|13)?(?:sus[24]|add[0-9]+)?(?:\/[A-G](?:#|b|♯|♭)?)?$/;
  const PCS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  // "Am7" -> "9m", "C" -> "0", "F#m" -> "6m", "Bb" -> "10": Grundton als Zahl (0–11) plus m für Moll; 7, maj7, sus usw. zählen als Dur
  function chordKey(s) {
    const m = /^([A-G])(#|b|♯|♭)?(.*)$/.exec(String(s || '').trim());
    if (!m) return '?';
    const pc = (PCS[m[1]] + (m[2] === '#' || m[2] === '♯' ? 1 : m[2] === 'b' || m[2] === '♭' ? -1 : 0) + 12) % 12;
    return pc + (/^(m(?!aj)|min|dim|°)/.test(m[3].split('/')[0]) ? 'm' : '');
  }
  // Akkord aus den gleichzeitig klingenden Tönen (MIDI) bestimmen, gleiche Schreibweise wie chordKey
  function chordFromMidis(ms) {
    if (!ms || !ms.length) return '?';
    const pcs = [...new Set(ms.map(m => ((m % 12) + 12) % 12))], bass = ((Math.min(...ms) % 12) + 12) % 12;
    let best = null;
    for (const r of pcs) {
      const iv = new Set(pcs.map(p => (p - r + 12) % 12)), third = iv.has(3) || iv.has(4), minor = iv.has(3) && !iv.has(4);
      let sc = 2 + (third ? 3 : 0) + (iv.has(7) ? 2 : 0) + (iv.has(6) && !iv.has(7) && minor ? 1 : 0);
      iv.forEach(i => { if (![0, 3, 4, 7, 10, 11, 2, 9, 5, 6].includes(i)) sc -= 2 });
      if (r === bass) sc += 0.5;
      if (!best || sc > best.sc) best = { sc, r, minor };
    }
    return best.r + (best.minor ? 'm' : '');
  }
  // Akkordfolge der MXL: ein Eintrag je Akkordwechsel; runOf[i] = Nummer des Akkords, in dem Ereignis i liegt
  function chordRuns(mel) {
    const names = mel.map(n => chordFromMidis(n.ch)), G = [], runOf = [], start = [];
    names.forEach((k, i) => { if (!i || k !== names[i - 1]) { G.push(k); start.push(i) } runOf.push(G.length - 1) });
    return { G, runOf, start };
  }

  // "beim 1. Mal", "beim 2. Mal", "beim 3. Mal", "zum Schluss", "beim letzten Mal" -> Durchgang (Zahl) oder 'L' (letzter)
  function altKey(t) {
    const s = String(t || '').toLowerCase();
    if (/(zum|beim)\s+(schluss|ende|letzten\s+mal)|\bletzten\s+mal\b/.test(s)) return 'L';
    const W = { erste: 1, ersten: 1, zweite: 2, zweiten: 2, dritte: 3, dritten: 3, vierte: 4, vierten: 4, fünfte: 5, fünften: 5 };
    let m = /beim\s+(erste[n]?|zweite[n]?|dritte[n]?|vierte[n]?|fünfte[n]?)\s+mal/.exec(s);
    if (m) return W[m[1]];
    m = /(?:beim\s+)?(\d+)\s*\.?\s*(?:mal|durchgang)\b/.exec(s);
    if (m && /mal|durchgang/.test(s) && (/beim/.test(s) || /^\s*\d+\s*\./.test(s))) return +m[1];
    return null;
  }
  const hueOf = c => {
    const m = /rgb\((\d+),(\d+),(\d+)\)/.exec(c || '');
    if (!m) return -1;
    const r = +m[1], g = +m[2], b = +m[3], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (mx - mn < 45) return -1;
    let h;
    if (mx === r) h = ((g - b) / (mx - mn) + 6) % 6; else if (mx === g) h = (b - r) / (mx - mn) + 2; else h = (r - g) / (mx - mn) + 4;
    return Math.floor(h * 2) % 12;
  };

  function parseSheet(items, smp, chordMode) {
    items = items.filter(i => i.str && /\S/.test(i.str));
    // Blockbeschriftungen (A, B1, C2, I …): einzelner Großbuchstabe (ggf. mit Ziffer), steht ganz links in seiner Zeile
    const used = new Set(), labs = [];
    // Ablaufzeile oben auf dem Zettel: Blocknamen mit Bindestrichen, z. B. "I-A-B1-I-A-B2-B1-I" (auch in einzelne Stücke zerlegt)
    let order = null;
    {
      const TOK = /^[A-Z][0-9]{0,2}$/, DASH = /^[-–—]$/, FULL = /^[A-Z][0-9]{0,2}(?:[-–—][A-Z][0-9]{0,2}){2,}$/;
      const cand = items.filter(i => { const t = i.str.trim(); return TOK.test(t) || DASH.test(t) || FULL.test(t) }).sort((a, b) => b.y - a.y || a.x - b.x);
      let run = [];
      const flush = () => {
        const s = run.map(i => i.str.trim()).join('');
        if (!order && run.length && /^[A-Z][0-9]{0,2}(?:[-–—][A-Z][0-9]{0,2}){2,}$/.test(s)) { order = s.split(/[-–—]/); run.forEach(i => used.add(i)) }
        run = [];
      };
      for (const it of cand) {
        const p = run[run.length - 1];
        if (p && (Math.abs(p.y - it.y) > 3 || it.x - (p.x + p.w) > 14)) flush();
        run.push(it);
      }
      flush();
    }
    // linker Rand der Griffe = häufigster linker Rand der Ziffernzeilen (Blockbuchstaben stehen deutlich weiter links,
    // Akkordnamen dagegen über oder unter den Griffen)
    const rowMin = [];
    items.filter(i => NUMTOK.test(i.str) && /[0-9]/.test(i.str) && !LETTER.test(i.str)).sort((a, b) => b.y - a.y).forEach(i => {
      const r = rowMin[rowMin.length - 1];
      if (r && Math.abs(r.y - i.y) < 2.5) r.x = Math.min(r.x, i.x); else rowMin.push({ y: i.y, x: i.x });
    });
    const cxm = {};
    rowMin.forEach(r => { const k = Math.round(r.x); cxm[k] = (cxm[k] || 0) + 1 });
    const xGrip = rowMin.length ? +Object.keys(cxm).sort((a, b) => cxm[b] - cxm[a])[0] : Infinity;
    for (const it of items) {
      if (used.has(it)) continue;
      const t = it.str.trim();
      if (!/^[A-Z]([0-9]{1,2})?$/.test(t)) continue;
      if (it.x > xGrip - 6) continue;
      if (items.some(o => o !== it && Math.abs(o.y - it.y) < 3 && o.x < it.x - 2)) continue;
      let txt = t, end = it.x + it.w;
      used.add(it);
      if (t.length === 1) for (let n = 0; n < 2; n++) {
        const d = items.find(o => !used.has(o) && /^[0-9]$/.test(o.str.trim()) && Math.abs(o.y - it.y) < 3 && o.x >= end - 1.5 && o.x <= end + 4);
        if (!d) break;
        used.add(d); txt += d.str.trim(); end = d.x + d.w;
      }
      labs.push({ y: it.y, t: txt, lx: end });
    }
    labs.sort((a, b) => b.y - a.y);
    if (!labs.length) labs.push({ y: Infinity, t: '' });
    let rest = items.filter(i => !used.has(i));
    const chordTok = [];
    const rest0 = rest;
    if (chordMode) rest = rest.filter(it => {
      const s = it.str, toks = [...s.matchAll(/\S+/g)];
      if (!toks.length || !toks.every(m => CHORD.test(m[0]))) return true;
      // direkt neben normalem Text auf gleicher Höhe (z. B. "jetzt I, A, dann B2") = Teil des Satzes
      if (rest0.some(o => o !== it && Math.abs(o.y - it.y) < 3 && /[a-zäöüß]{2,}/i.test(o.str) && !toks.every(m => CHORD.test(o.str.trim())) && (o.x + o.w >= it.x - 12 && o.x <= it.x + it.w + 12))) return true;
      toks.forEach(m => {
        const x = it.x + (m.index / s.length) * it.w, w = (m[0].length / s.length) * it.w;
        chordTok.push({ t: m[0], x, w, y: it.y, s: it.s, col: smp ? smp(it.pg, x + w / 2, it.y0, it.s, w) : '' });
      });
      return false;
    });
    const num = rest.filter(i => !LETTER.test(i.str) && NUMTOK.test(i.str) && /[0-9#xX×]/.test(i.str));
    const dots = rest.filter(i => !LETTER.test(i.str) && DOTS.test(i.str));
    const tx = rest.filter(i => /\S/.test(i.str) && !num.includes(i) && !dots.includes(i));
    const allch = chars(num, smp), ch = allch.filter(c => /[0-9#x]/.test(c.t)), dch = allch.filter(c => c.t === '.');
    if (!ch.length) return null;
    // Hauptschriftgröße der Ziffern -> größere = Griffe, deutlich kleinere = Marken (Orientierung)
    const cnt = {};
    ch.forEach(c => { const k = Math.round(c.s * 2) / 2; cnt[k] = (cnt[k] || 0) + 1 });
    const s0 = +Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
    // Keine Griffe: deutlich kleine Ziffern, Ziffern über 3 (Griffe gibt es nur 0–3) und – wenn die Farbe bekannt ist –
    // lila Zahlen (Wiederholungszahl über dem Griff) und orange Ziffern (Orientierung unter dem Griff)
    const rgb = c => { const m = /rgb\((\d+),(\d+),(\d+)\)/.exec(c || ''); return m ? [+m[1], +m[2], +m[3]] : null };
    const isPurple = c => { const v = rgb(c); return !!v && v[0] > 100 && v[2] > 100 && v[1] < 0.5 * Math.min(v[0], v[2]) };      // Lila/Magenta: Rot und Blau stark, Grün schwach
    const isOrange = c => { const v = rgb(c); return !!v && v[0] > 200 && v[1] > 90 && v[1] < 180 && v[2] < 110 };
    // Farbige Ziffern in einer Griffzeile (gleiche Höhe wie die übrigen Griffe, z. B. lila „0 3“ bei „Snow is“) sind Griffe;
    // farbige Ziffern in anderer Höhe (über oder unter der Zeile) sind Wiederholungszahlen bzw. Orientierung
    const sureY = ch.filter(c => !(c.s < 0.8 * s0) && !(/[0-9]/.test(c.t) && (+c.t > 3 || isPurple(c.col) || isOrange(c.col)))).map(c => c.y);
    const onRow = c => sureY.some(y => Math.abs(y - c.y) < 2.5);
    const notGrip = c => /[0-9]/.test(c.t) && (c.s < 0.8 * s0 || +c.t > 3 || ((isPurple(c.col) || isOrange(c.col)) && c.s < 0.97 * s0 && !onRow(c)));      // gleich große farbige Ziffern sind Griffe (z. B. lila = 2. Durchgang)
    const big = ch.filter(c => !notGrip(c) && !(c.s < 0.8 * s0)), small = ch.filter(c => notGrip(c) || c.s < 0.8 * s0);
    // Zeilen (gleiche y) und daraus Notenzeilen (Zahlenstapel aus 1–3 Zeilen)
    big.sort((a, b) => b.y - a.y || a.x - b.x);
    const rows = [];
    for (const c of big) {
      const r = rows[rows.length - 1];
      if (r && Math.abs(r.y - c.y) < 2.5) r.ch.push(c); else rows.push({ y: c.y, ch: [c] });
    }
    // Eine Reihe gehört zur Zeile darüber, wenn sie dort einen Zahlenstapel bildet: gleiche Spalten, die obere Reihe hat
    // nicht mehr Zahlen als die untere und die Ziffern steigen nach unten (1 über 2, 2 über 3 …).
    const dig = c => /[0-9]/.test(c.t);
    const linked = (U, L) => {
      if (L.ch.length < U.ch.length) return 0;
      let ok = 0;
      for (const u of U.ch) {
        const m = L.ch.find(q => Math.abs(q.x - u.x) < 0.3 * s0);
        if (!m) continue;
        if (dig(u) && dig(m) && !(+u.t < +m.t)) return 0;
        ok++;
      }
      return ok >= 0.6 * U.ch.length ? U.y - L.y : 0;
    };
    const links = rows.map((r, i) => i ? linked(rows[i - 1], r) : 0);
    const lk = links.filter(v => v > 0.3 * s0);
    const stackPitch = lk.length ? Math.min(...lk) : 1.3 * s0;
    const pitch = clp(stackPitch / s0, 0.9, 1.35);
    const lines = [];
    rows.forEach((r, i) => {
      const l = lines[lines.length - 1];
      if (l && links[i] > 0 && links[i] <= 3.2 * s0) { l.ch.push(...r.ch); l.yBot = r.y } else lines.push({ yTop: r.y, yBot: r.y, ch: [...r.ch], ex: [] });
    });
    // Zelle = Zahlen übereinander (gleiche x); Marken, Pausen und Texte der jeweils nächsten Zeile zuordnen
    for (const l of lines) {
      const cs = l.ch.sort((a, b) => a.x - b.x), cl = [], tol = 0.3 * s0;
      for (const c of cs) {
        const k = cl[cl.length - 1];
        if (k && c.x - k.x < tol) { k.c.push(c); k.x = k.c.reduce((a, q) => a + q.x, 0) / k.c.length } else cl.push({ x: c.x, c: [c], marks: [] });
      }
      cl.forEach(k => { k.c.sort((a, b) => b.y - a.y); k.g = k.c.map(q => q.t).join(''); k.y = k.c[0].y; k.col = (k.c.find(q => q.col) || {}).col || '' });
      const dx = cl.slice(1).map((k, i) => k.x - cl[i].x).sort((a, b) => a - b);
      l.cw = dx.length ? dx[dx.length >> 1] : s0 * 0.87;
      l.cells = cl;
    }
    const near = (y, l) => y > l.yTop ? y - l.yTop : y < l.yBot ? l.yBot - y : 0;
    const nearest = y => lines.reduce((b, l) => !b || near(y, l) < near(y, b) ? l : b, null);
    const markLine = y => { let b = null; for (const l of lines) { if (y <= l.yBot + 0.4 * s0 && (!b || l.yBot - y < b.yBot - y)) b = l } return b };
    // Zeile direkt unter einem Element (Element steht darüber)
    const upLine = y => { let b = null; for (const l of lines) { const d = y - l.yTop; if (d > 0.25 * s0 && d <= 1.9 * s0 && (!b || d < y - b.yTop)) b = l } return b };
    const attach = (it, kind, allowAbove) => {
      const xc = it.x + it.w / 2;
      let l = markLine(it.y), above = false;
      const up = allowAbove ? upLine(it.y) : null;
      // über der Zeile (kleine Zahl = wie oft der Griff gespielt wird) oder unter der Zeile (Orientierung)?
      if (up && (!l || it.y - up.yTop < l.yBot - it.y)) { l = up; above = true }
      if (l) {
        let bc = null, bd = Infinity;
        for (const c of l.cells) { const d = Math.abs(c.x - xc); if (d < bd) { bd = d; bc = c } }
        if (bc && bd <= 0.6 * l.cw) {
          bc.marks.push({ t: it.str.trim(), x: xc, y: it.y, s: it.s, col: it.col || '', above, ul: !above && !!(smp && smp.ul && it.pg !== undefined && smp.ul(it.pg, xc, it.y0, it.s, it.w)) });
          return;
        }
      }
      const n = nearest(it.y);
      if (n && near(it.y, n) <= 1.6 * s0) n.ex.push({ k: kind, t: it.str.trim(), x: it.x, y: it.y, s: it.s, w: it.w, col: it.col || '' });
    };
    // Punkte direkt an Ziffern ("2.2.2.2", "0.") = Orientierung (schnell hintereinander), kein Griff und keine Pause
    for (const c of dch) {
      const l = nearest(c.y);
      if (l && near(c.y, l) <= 1.6 * s0) l.ex.push({ k: 'dt', t: '.', x: c.x - c.w / 2, y: c.y, s: c.s, w: c.w, col: '' });
    }
    for (const c of small) attach({ str: c.t, x: c.x - 0.28 * c.s, y: c.y, s: c.s, w: 0.56 * c.s, col: c.col, pg: c.pg, y0: c.y + (c.off || 0) }, 'mk', /[0-9]/.test(c.t));
    // Punktreihen (". . . ." / "…") in einzelne Punkte zerlegen: jeder Punkt unter einem Griff = Orientierung,
    // Punkte in der Griffzeile selbst (z. B. am Ende) = Pause
    const dotToks = [];
    for (const d of dots) {
      let tot = 0;
      for (const c of d.str) tot += c === '…' ? 3 : 1;
      const k = d.w / tot;
      let cum = 0;
      for (const c of d.str) {
        const w = c === '…' ? 3 : 1;
        if (c !== ' ') dotToks.push({ str: c, x: d.x + cum * k, w: w * k, y: d.y, s: d.s, pg: d.pg, y0: d.y0 });
        cum += w;
      }
    }
    for (const d of dotToks) {
      const l = nearest(d.y), col = smp ? smp(d.pg, d.x + d.w / 2, d.y0, d.s, d.w) : '';
      if (l && near(d.y, l) <= 0.4 * s0) l.ex.push({ k: 'ps', t: d.str, x: d.x, y: d.y, s: d.s, w: d.w, col });   // Pause
      else attach({ ...d, col }, 'mk', false);
    }
    for (const t of tx) {
      const l = nearest(t.y);
      if (l && near(t.y, l) <= 2.2 * s0) l.ex.push({ k: 'tx', t: t.str.trim(), x: t.x, y: t.y, s: t.s, w: t.w, col: smp ? smp(t.pg, t.x + t.w / 2, t.y0, t.s, t.w) : '' });
    }
    for (const c of chordTok) {
      let inside = null, up = null, upD = Infinity, dn = null, dnD = Infinity;
      for (const l of lines) {
        if (c.y > l.yTop) { const d = c.y - l.yTop; if (d < upD) { upD = d; up = l } }        // Akkord steht über dieser Zeile
        else if (c.y < l.yBot) { const d = l.yBot - c.y; if (d < dnD) { dnD = d; dn = l } }  // Akkord steht darunter
        else inside = l;
      }
      // Akkorde stehen meist über ihren Griffen: die Zeile darunter bekommt den Vorzug, auch wenn die Zeile darüber etwas näher ist
      const l = inside || (up && upD <= 2.6 * s0 && (!dn || upD <= dnD + s0) ? up : (dn && dnD <= 2.6 * s0 ? dn : null));
      if (l) (l.chords = l.chords || []).push(c);
    }
    // Koordinaten in em (Ziffernhöhe = 1 em) umrechnen
    let X0 = Infinity;
    for (const l of lines) { l.cells.forEach(c => { X0 = Math.min(X0, c.x - 0.3 * s0) }); l.ex.forEach(e => { X0 = Math.min(X0, e.x) }); (l.chords || []).forEach(c => { X0 = Math.min(X0, c.x) }) }
    const blocks = labs.map(b => ({ label: b.t, y: b.y, lx: b.lx || 0, lines: [], pitch, frame: '' }));
    const em = v => Math.round(v * 1000) / 1000;
    for (const l of lines) {
      let b = null, bd = Infinity;
      for (const k of blocks) { const d = k.y - l.yTop; if (d >= -4 && (!b || d < bd)) { bd = d; b = k } }
      if (!b) continue;
      let Yt = l.yTop;
      l.ex.forEach(e => { Yt = Math.max(Yt, e.y) });
      (l.chords || []).forEach(c => { Yt = Math.max(Yt, c.y) });
      l.cells.forEach(c => c.marks.forEach(m => { Yt = Math.max(Yt, m.y) }));
      let w = 0, h = 0;
      const cells = l.cells.map((c, i) => {
        // Jede Ziffer bekommt ihre eigene Höhe (Grundlinie wie im Original), damit nichts verrutscht
        const ds = c.c.map(q => { const f = q.s / s0; return { t: q.t, T: (Yt - q.y) / s0 + 0.8 - 0.8 * f, f } });
        const Tmin = Math.min(...ds.map(d => d.T));
        let Hh = Math.max(...ds.map(d => d.T + d.f)) - Tmin;
        // Strich unter dem untersten Zeichen (z. B. „Ton länger halten“) – nur Anzeige, zählt nicht als Griff
        const q = c.c[c.c.length - 1], lastD = ds[ds.length - 1];
        const u = smp && smp.ul && /[0-9]/.test(q.t) ? smp.ul(q.pg, q.x, q.y + (q.off || 0), q.s, q.w) : null;
        let ul = null;
        if (u) {
          const top = lastD.T - Tmin + 0.8 * lastD.f + u.d / s0, t = Math.max(0.06, u.t / s0);
          ul = { y: em(top), t: em(t), w: em(Math.min(u.len, 1.6 * q.w) / s0), col: u.col };
          Hh = Math.max(Hh, top + t);
        }
        const o = {
          g: c.g, rel: i ? Math.round((c.x - l.cells[i - 1].x) / l.cw * 100) / 100 : 1,
          xe: em((c.x - X0) / s0), ye: em(Tmin), hh: em(Hh), n: c.g.length, marks: [], col: c.col || '', cls: colCls(c.col),
          ds: ds.map(d => ({ t: d.t, y: em((d.T - Tmin) / d.f), f: em(d.f) })), ul
        };
        w = Math.max(w, o.xe + 0.7); h = Math.max(h, o.ye + o.hh);
        for (const m of c.marks) {
          const f = m.s / s0, mm = { t: m.t, xe: em((m.x - X0) / s0), ye: em((Yt - m.y) / s0 + 0.8 - 0.8 * f), fe: em(f), col: m.col || '', ul: !!m.ul, above: !!m.above };
          o.marks.push(mm); h = Math.max(h, mm.ye + f);
        }
        // kleine Zahl über dem Griff = so oft wird dieser Ton gespielt (zählt beim Abgleich mit der MXL mehrfach)
        const rc = c.marks.filter(m => m.above && /^[0-9]+$/.test(m.t)).sort((a, b) => a.x - b.x);
        if (rc.length) o.rep = Math.min(64, Math.max(1, parseInt(rc.map(m => m.t).join(''), 10)));
        return o;
      });
      // Zettel für Akkord-Stimme: die Griffe bleiben als Anzeige stehen (nicht anwählbar), Ziel des Cursors sind die Akkordnamen
      if (chordMode) {
        cells.forEach(c => { c.dis = 1 });
        (l.chords || []).forEach(c => {
          const f = c.s / s0, T = (Yt - c.y) / s0 + 0.8 - 0.8 * f, wch = c.w / s0;
          cells.push({ g: c.t, ch: 1, rel: 1, xe: em((c.x + c.w / 2 - X0) / s0), ye: em(T), hh: em(f), wch: em(wch), n: 1, marks: [], col: c.col || '', cls: '', ds: [{ t: c.t, y: 0, f: em(f) }], ul: null });
          w = Math.max(w, (c.x + c.w - X0) / s0 + 0.3); h = Math.max(h, T + f);
        });
        cells.sort((a, b) => a.xe - b.xe);
      }
      const extras = l.ex.map(e => {
        const f = e.s / s0, o = { k: e.k, t: e.t, xe: em((e.x - X0) / s0), ye: em((Yt - e.y) / s0 + 0.8 - 0.8 * f), fe: em(f), col: e.col || '' };
        w = Math.max(w, o.xe + e.w / s0 + 0.2); h = Math.max(h, o.ye + f);
        return o;
      });
      // Alternativen je Durchgang: farbige Griffe direkt vor einem Hinweis wie „beim 2. Mal“ / „zum Schluss“
      extras.forEach(e => {
        if (e.k !== 'tx') return;
        const key = altKey(e.t);
        if (key === null || key === undefined) return;
        const left = cells.filter(c => !c.ch && c.g !== '#' && c.g !== 'x' && c.xe < e.xe + 0.3 && c.col && c.cls !== 'r' && c.cls !== 'b').sort((a, b) => b.xe - a.xe);
        const eh = hueOf(e.col);
        let prev = null, hue = null;
        for (const c of left) {
          const ch = hueOf(c.col);
          if (ch < 0) break;
          if (prev === null) { if (e.xe - c.xe > 5) break; if (eh >= 0 && Math.min((ch - eh + 12) % 12, (eh - ch + 12) % 12) > 1) break }       // erste Zelle muss nah am Hinweis stehen und dessen Farbe haben
          else if (prev.xe - c.xe > 3.2 || ch !== hue) break;
          if (prev === null) hue = ch;
          c.alt = key; prev = c;
        }
      });
      b.lines.push({ cells, extras, w: em(w + 0.3), h: em(h + 0.15) });
      const o0 = l.ch[0].off || 0;
      b._hi = Math.max(b._hi === undefined ? -Infinity : b._hi, Yt + o0); b._lo = Math.min(b._lo === undefined ? Infinity : b._lo, l.yBot + o0);
      b._pg = l.ch[0].pg; b._XL = Math.min(b._XL === undefined ? Infinity : b._XL, ...l.cells.map(c => c.x - 0.3 * s0));
    }
    const out = blocks.filter(b => b.lines.length);
    out.order = order;
    // Rahmenfarbe: Balken links neben den Ziffern im Seitenbild suchen (wie in der Original-PDF)
    if (smp && smp.bar) for (const b of out) {
      const xa = Math.max(b._XL - 8, b.lx ? b.lx + 0.3 : -Infinity), xb = b._XL - 0.6;
      // erst rechts von der Beschriftung suchen, sonst im ganzen Randstreifen (Beschriftung hat meist die Rahmenfarbe)
      b.frame = smp.bar(b._pg, xa, xb, b._hi + 0.7 * s0, b._lo - 0.5 * s0) || smp.bar(b._pg, b._XL - 8, xb, b._hi + 0.7 * s0, b._lo - 0.5 * s0) || '';
    }
    return out.length ? out : null;
  }

  // pages: [[{str,x,y,w,s}]]  ->  [{voice, blocks}]   (je Stimme das erste Blatt)
  function parseSheets(pages) {
    const stream = [];
    pages.forEach((its, p) => its.forEach(it => stream.push({ ...it, pg: p, y0: it.y, y: it.y - p * 5000 })));
    const heads = stream.filter(i => VR.test(i.str));
    // Kopfzeile eines Blatts (Titel, Stimme, Stück) gehört nicht zum Zettel
    const inHead = i => heads.some(h => Math.abs(h.y - i.y) < 4);
    stream.sort((a, b) => b.y - a.y || a.x - b.x);
    const sheets = [];
    let cur = null;
    for (const it of stream) {
      if (VR.test(it.str)) { cur = { voice: it.str.trim(), items: [] }; sheets.push(cur); continue }
      if (inHead(it)) continue;
      if (!cur) { cur = { voice: '', items: [] }; sheets.push(cur) }
      cur.items.push(it);
    }
    const res = [], seen = new Set();
    for (const s of sheets) {
      const keys = vkeys(s.voice), k = keys.join('|') || s.voice.toLowerCase();
      if (seen.has(k)) continue;
      const bl = parseSheet(s.items, pages.sample, vkeys(s.voice).some(k => k.startsWith('akkord')));
      if (bl) { seen.add(k); res.push({ voice: s.voice, voices: keys, blocks: bl, order: bl.order || null }) }
    }
    return res;
  }

  /* ---------- 2. Blöcke den Noten der MXL zuordnen ---------- */
  // "#" … "#" auf dem Zettel: der Abschnitt dazwischen wird wiederholt.
  // Ohne Zahl hinter dem schließenden "#": 2 Durchgänge. Mit Zahl und x (z.B. "#3x"): so viele Durchgänge insgesamt.
  // Ohne "x" gilt eine Zahl nur dann als Wiederholungszahl, wenn sie direkt am "#" klebt oder 4 und größer ist
  // (1–3 mit Abstand sind Ventilgriffe, also Noten).
  function expand(block, excl) {
    block.html = null;
    const cells = [];
    block.lines.forEach((l, li) => l.cells.forEach((c, ci) => cells.push({ li, ci, g: c.g, rel: c.rel === undefined ? 1 : c.rel, mk: 0, cnt: 0, cls: c.cls || '', oth: 0, dis: c.dis ? 1 : 0, ch: c.ch ? 1 : 0, rep: c.rep || 1, alt: c.alt })));
    // Abspielreihenfolge der Zellen; inc = Durchgang, dessen Alternative (farbige Griffe + Hinweis „beim 2. Mal“) gilt
    const run = inc => {
      const out = [];
      let open = -1;
      for (let i = 0; i < cells.length; i++) {
        const c = cells[i];
        if (c.dis) continue;                   // Anzeige-Zelle (z. B. Griffe auf einem Akkord-Zettel)
        if (excl && c.cls && excl.has(c.cls)) { c.oth = 1; continue }      // Zelle, Wiederholungszeichen oder Zahl der anderen Stimme
        if (c.alt !== undefined && c.alt !== inc) continue;                // Alternative eines anderen Durchgangs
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
        } else if (c.g === 'x') c.cnt = 1;
        else for (let r = 0; r < c.rep; r++) out.push(i);
      }
      return out;
    };
    const seqOf = exp => exp.map(i => cells[i].ch ? chordKey(cells[i].g) : cells[i].g);
    // Varianten: ohne Alternativen, und je eine für jeden Durchgang, für den der Zettel Alternativen nennt
    const keys = [...new Set(cells.filter(c => !c.dis && c.alt !== undefined).map(c => c.alt))];
    block.cells = cells;
    block.vars = [null, ...keys].map(tag => { const exp = run(tag); return { tag, exp, seq: seqOf(exp) } });
    block.exp = block.vars[0].exp;
    block.seq = block.vars[0].seq;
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
    // Einzelschritte: m = passt, s = anderer Griff, i = Ton ohne Zelle, d = Zelle ohne Ton
    const ops = [];
    let kk = L, mm = M;
    while (kk > 0 || mm > 0) {
      if (kk > 0 && mm > 0 && D[kk][mm] === D[kk - 1][mm - 1] + (eq(seq[kk - 1], G[i + mm - 1]) ? 0 : 1)) { ops.push({ t: eq(seq[kk - 1], G[i + mm - 1]) ? 'm' : 's', n: i + mm - 1, k: kk - 1 }); kk--; mm-- }
      else if (mm > 0 && D[kk][mm] === D[kk][mm - 1] + 1) { ops.push({ t: 'i', n: i + mm - 1, k: Math.max(0, kk - 1) }); mm-- }
      else { ops.push({ t: 'd', n: -1, k: kk - 1 }); kk-- }
    }
    ops.reverse();
    return { map, bad, cost: D[L][M], ops };
  }

  // G: Griffe der Melodie ('23','0',… oder '?')  blocks: expandierte Blöcke
  function tile(G, blocks) {
    const N = G.length, B = 6, SKIP = 2, INF = 1e9;
    const best = new Array(N + 1).fill(INF), back = new Array(N + 1).fill(null);
    best[0] = 0;
    // Zettel ohne Blockeinteilung (ein einziger Block): großzügiger vergleichen
    const tol = blocks.length === 1 ? 0.4 : 0.15;
    for (let i = 0; i < N; i++) {
      if (best[i] >= INF) continue;
      if (best[i] + SKIP < best[i + 1]) { best[i + 1] = best[i] + SKIP; back[i + 1] = { skip: 1, from: i } }
      blocks.forEach((b, bi) => b.vars.forEach((V, vi) => {
        const L = V.seq.length, thr = Math.max(3, Math.floor(L * tol));
        if (!L) return;
        const costs = band(V.seq, G, i, B);
        for (let m = Math.max(1, L - B); m < costs.length; m++) {
          if (costs[m] > thr || i + m > N) continue;
          const v = best[i] + costs[m] + (vi ? 0.01 : 0);
          if (v < best[i + m]) { best[i + m] = v; back[i + m] = { from: i, b: bi, v: vi, c: costs[m] } }
        }
      }));
    }
    const tiles = [];
    for (let j = N; j > 0;) {
      const k = back[j];
      if (!k) break;
      if (!k.skip) tiles.push({ b: k.b, v: k.v, start: k.from, end: j, cost: k.c });
      j = k.from;
    }
    tiles.reverse();
    // Gleiche Blöcke (z. B. zweimal „B1“ mit gleichem Inhalt): in Papierreihenfolge der Reihe nach verwenden
    const sig = b => b.label + '|' + b.seq.join(',');
    let last = -1;
    for (const t of tiles) {
      const s = sig(blocks[t.b]), same = blocks.map((b, i) => i).filter(i => sig(blocks[i]) === s);
      t.b = same.find(i => i > last) ?? same[0];
      last = t.b;
    }
    return tiles;
  }

  // Wie tile(), aber die Blöcke müssen in der Reihenfolge der Ablaufzeile gespielt werden; jeder Block darf sich
  // wiederholen (z. B. "Intro 4x"). Gleiche Namen (zweimal B1) werden der Reihe nach den Blöcken gleichen Namens zugeordnet.
  function tileOrdered(G, blocks, order) {
    const N = G.length, B = 6, SKIP = 2, INF = 1e9, tol = 0.15;
    const byLabel = {};
    blocks.forEach((b, i) => (byLabel[b.label] = byLabel[b.label] || []).push(i));
    const seen = {}, ord = [];
    for (const t of order) {
      const L = byLabel[t];
      if (!L) return null;
      seen[t] = (seen[t] || 0) + 1;
      ord.push(L[Math.min(seen[t], L.length) - 1]);
    }
    const O = ord.length, cache = new Map();
    const costs = (bi, vi, i) => { const k = (bi * 20 + vi) * 1e6 + i; let v = cache.get(k); if (!v) { v = band(blocks[bi].vars[vi].seq, G, i, B); cache.set(k, v) } return v };
    const best = Array.from({ length: O }, () => new Array(N + 1).fill(INF)), back = Array.from({ length: O }, () => new Array(N + 1).fill(null));
    const start = new Array(N + 1).fill(INF);
    start[0] = 0;
    for (let i = 1; i <= N; i++) start[i] = start[i - 1] + SKIP;
    for (let i = 0; i <= N; i++) {
      if (i < N) for (let o = 0; o < O; o++) if (best[o][i] + SKIP < best[o][i + 1]) { best[o][i + 1] = best[o][i] + SKIP; back[o][i + 1] = { skip: 1, i } }
      // Block überspringen (wird in dieser Runde nicht gespielt): Zustand (o, i) ohne eigenen Durchgang erreichen
      if (best[O - 1][i] + 1.5 < best[0][i]) { best[0][i] = best[O - 1][i] + 1.5; back[0][i] = { skipblock: 1, po: O - 1, pi: i } }
      for (let o = 1; o < O; o++) if (best[o - 1][i] + 1.5 < best[o][i]) { best[o][i] = best[o - 1][i] + 1.5; back[o][i] = { skipblock: 1, po: o - 1, pi: i } }
      for (let o = 0; o < O; o++) {
        let v0 = INF, from = null;
        if (o === 0) { v0 = start[i]; from = { po: -1, pi: i } }
        if (o > 0 && best[o - 1][i] < v0) { v0 = best[o - 1][i]; from = { po: o - 1, pi: i } }
        if (o === 0 && O > 1 && best[O - 1][i] + 0.5 < v0) { v0 = best[O - 1][i] + 0.5; from = { po: O - 1, pi: i } }        // nächste Runde
        if (best[o][i] + 0.3 < v0) { v0 = best[o][i] + 0.3; from = { po: o, pi: i } }
        if (v0 >= INF) continue;
        blocks[ord[o]].vars.forEach((V, vi) => {
          const L = V.seq.length, thr = Math.max(3, Math.floor(L * tol));
          if (!L) return;
          const cs = costs(ord[o], vi, i);
          for (let m = Math.max(1, L - B); m < cs.length; m++) {
            if (cs[m] > thr || i + m > N) continue;
            const v = v0 + cs[m] + (vi ? 0.01 : 0);
            if (v < best[o][i + m]) { best[o][i + m] = v; back[o][i + m] = { ...from, tile: { b: ord[o], v: vi, start: i, end: i + m, cost: cs[m] } } }
          }
        });
      }
    }
    if (best[O - 1][N] >= INF) return null;
    const tiles = [];
    let o = O - 1, j = N;
    while (true) {
      const k = back[o][j];
      if (!k) break;
      if (k.skip) { j = k.i; continue }
      if (k.skipblock) { o = k.po; continue }
      tiles.push(k.tile);
      if (k.po < 0) break;
      o = k.po; j = k.pi;
    }
    return tiles.reverse();
  }

  // forced: fertige Aufteilung [{b, start, end}] (z. B. von einer anderen Stimme übernommen) statt selbst zu suchen
  function bind(G, sheet, excl, forced) {
    const blocks = sheet.blocks.map(b => expand({ ...b }, excl));       // Kopien: so bleiben andere Auswertungen unberührt
    let tiles = null, mode = 'auto';
    if (forced && forced.length) {
      mode = 'forced';
      tiles = forced.map(t => { let bv = 0, bc = Infinity; blocks[t.b].vars.forEach((V, vi) => { const c = trace(V.seq, G, t.start, t.end).cost + (vi ? 0.01 : 0); if (c < bc) { bc = c; bv = vi } }); return { b: t.b, v: bv, start: t.start, end: t.end, cost: Math.round(bc) } });
    }
    if (!tiles) { tiles = sheet.order ? tileOrdered(G, blocks, sheet.order) : null; if (tiles) mode = 'order' }
    if (tiles && G.length && tiles.reduce((a, t) => a + t.end - t.start, 0) / G.length < 0.5) tiles = null;
    if (!tiles) { tiles = tile(G, blocks); mode = 'auto' }
    const nm = new Array(G.length).fill(null), first = [], occ = {};
    tiles.forEach((t, ti) => {
      const blk = blocks[t.b];
      occ[blk.label] = (occ[blk.label] || 0) + 1;
      t.occ = occ[blk.label];
      const V = blk.vars[t.v || 0];
      const { map, bad, ops } = trace(V.seq, G, t.start, t.end);
      t.bad = bad; t.ops = ops; t.gs = t.start; t.ge = t.end; t.seq = V.seq; t.exp = V.exp; t.alt = V.tag;
      blk.dbg = blk.dbg || {};
      ops.forEach(o => { if (o.t === 's') blk.dbg[V.exp[o.k]] = 'bad'; else if (o.t === 'd' && !blk.dbg[V.exp[o.k]]) blk.dbg[V.exp[o.k]] = 'miss'; else if (o.t === 'i' && !blk.dbg[V.exp[o.k]]) blk.dbg[V.exp[o.k]] = 'gap' });
      const f = {};
      map.forEach((e, q) => {
        const c = V.exp[e];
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
    const played = new Set(tiles.map(t => t.b));
    return { mode, G, blocks, tiles, nm: fw, first, coverage: G.length ? cov / G.length : 0, unplayed: blocks.map((b, i) => i).filter(i => !played.has(i)) };
  }

  /* ---------- 3. Anzeige: ganzer Zettel ---------- */
  const API = { parseSheets, expand, tile, bind, makeSampler, colCls, chordKey, chordFromMidis, chordRuns, live: false };

  if (typeof document !== 'undefined') {
    const css = document.createElement('style');
    css.textContent = `
#score.zt{height:46dvh!important;min-height:200px;max-height:none!important;overflow:hidden!important}
#score.zt #zfull{display:flex;height:100%}
#lscore.lz #lstrip{visibility:hidden}
#lscore.lz #lzfull{display:flex;position:absolute;inset:0;font-size:calc(clamp(22px,min(6.4vw,8.5dvh),46px)*var(--zs,1))}
.zfv{display:none;flex-direction:column;color:#1b1200;font-size:clamp(20px,5.4vw,28px)}
.zfv .zbar{display:flex;gap:.3rem;flex-wrap:wrap;align-items:center;padding:.4rem .6rem 0;margin-bottom:.2rem;font-size:.8rem}
.zchip{display:inline-block;min-width:2.1rem;text-align:center;padding:.15rem .5rem;border-radius:999px;font-weight:800;font-size:.85rem;border:2px solid var(--zc);background:#fff;color:#1b1200;cursor:pointer}
.zchip.on{background:var(--zc);color:#fff}
.zinfo{margin-left:auto;color:#6b6450;font-weight:600}
.zloop{display:inline-block;padding:.15rem .55rem;border-radius:999px;font-weight:700;font-size:.8rem;background:#7b3fe4;color:#fff;cursor:pointer}
.zloop[hidden]{display:none}
.zvp{flex:1;min-height:0;overflow:hidden;position:relative;touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
.zcont{position:absolute;left:0;top:0;padding:.3rem .6rem .8rem;will-change:transform;transition:transform .35s ease-out}
.zcont .zbw{margin-bottom:.7rem;opacity:.5;transition:opacity .3s}
.zcont .zbw.act{opacity:1}
.zblk{border:2px solid var(--zc);border-radius:8px;padding:.35rem .4rem .1rem 2.1rem;position:relative;background:#fffdf7;box-sizing:border-box;width:calc(var(--vw,100vw) - 1.3rem)}
.zlab{position:absolute;left:.45rem;top:.3rem;font:800 1.05rem system-ui;color:var(--zc)}
.zlw{overflow:hidden;margin:.1rem 0 .35rem}
.zl{position:relative;font:800 1em/1 system-ui;transition:transform .3s ease-out}
.zc{position:absolute;transform:translateX(-50%);width:1em;line-height:1;border-radius:6px;cursor:pointer}
.zc b{position:absolute;left:0;right:0;text-align:center;line-height:1;font-weight:800}
.zc .zu{position:absolute;left:50%;transform:translateX(-50%)}
.zs.cn{font-weight:800}
.zs.u{text-decoration:underline;text-decoration-thickness:.12em;text-underline-offset:.08em}
.zc.oth{cursor:default}
.zc.ng{pointer-events:none}
.zc.ch{background:rgba(55,96,143,.1);cursor:pointer}
.zc.ch b{font-weight:800;white-space:nowrap}
.zc.cur{background:#e8a22c;box-shadow:0 0 0 2px #e8a22c}
.zc.nx{outline:2px dashed #e8a22c;outline-offset:-2px}
.zc.lp{background:#cdb4f3;border-radius:.4em;box-shadow:0 0 .3em .06em #cdb4f3}
.zc.cur.lp{background:#e8a22c;box-shadow:0 0 .3em .06em #e8a22c}
.zc.ls{background:#a47be8;border-radius:.4em;box-shadow:0 0 .3em .06em #a47be8}
.zm{position:absolute;color:#c0630b;font-weight:800;pointer-events:none;line-height:1}
.zs{position:absolute;transform:translateX(-50%);color:#c0630b;font-weight:700;line-height:1;pointer-events:none}
.zx{position:absolute;line-height:1;white-space:nowrap;pointer-events:none;font-weight:600}
.zx.tx{font-style:italic;color:#37608f}
.zx.ps,.zx.mk{color:#c0630b;font-weight:800}
.zx.dt{font-weight:800;font-style:normal}
#zsw[hidden],#lzt[hidden]{display:none!important}#zhint{display:block;font-weight:400;opacity:.8}
#lzt{font-size:1.1rem}#lzt.off{opacity:.45}
#valves{color-scheme:only light}
@media (prefers-color-scheme:dark){
#score.zt{background:#16130f!important;box-shadow:inset 0 0 0 1px #2c261d,0 6px 18px #0007!important}
#lscore.lz{background:#16130f!important;box-shadow:inset 0 0 0 1px #2c261d,0 6px 18px #0007!important}
.zfv{color:#f2ede4;color-scheme:dark}
.zblk{background:#1d1914}
.zchip{background:#1d1914;color:#f2ede4}
.zchip.on{color:#fff}
.zinfo{color:#a9a191}
.zx.tx{color:#8fb4e8}
.zc.ch{background:rgba(143,180,232,.16)}
.zc.cur b{color:#1b1200}
.zc.lp{background:#7b3fe4;box-shadow:0 0 .3em .06em #7b3fe4}
.zc.lp b{color:#fff}
.zc.ls{background:#a47be8;box-shadow:0 0 .3em .06em #a47be8}
.zc.ls b{color:#fff}
.zc.cur.lp{background:#e8a22c;box-shadow:0 0 .3em .06em #e8a22c}
.zc.cur.lp b{color:#1b1200}
}`;
    document.head.appendChild(css);
  }

  const COL = { A: '#2e8b3a', B: '#e67e22', C: '#1aa3d9', D: '#8e5bd0', E: '#c2185b', I: '#8e5bd0', S: '#c2185b' };
  const colOf = l => COL[(l || 'A')[0].toUpperCase()] || '#6b6450';
  const colB = b => b.frame || (b.label ? colOf(b.label) : '#333');
  let ST = null, SHEETS = null, report = '', boundKey = '', boundBars = 0, LOADED = [], TRIED = [];
  // Loop auf den Ton genau: {a, b} in Schlägen (Start des ersten bis Ende des letzten gewählten Tons). null = Loop nach Takten (App)
  let LPT = null, firing = false;
  const mOf = t => { let i = 0; const m = S.ms; while (i < m.length - 2 && t >= m[i + 1] - 1e-6) i++; return i + 1 };

  const r3 = v => Math.round(v * 1000) / 1000;
  function blockHTML(b) {
    let n = 0, h = `<div class="zblk" style="--zc:${colB(b)}"><span class="zlab">${esc(b.label)}</span>`;
    b.lines.forEach(l => {
      h += `<div class="zlw"><div class="zl" style="width:${l.w}em;height:${l.h}em">`;
      l.cells.forEach(c => {
        const cell = b.cells[n];
        if (cell.mk || cell.cnt) h += `<span class="zm" style="left:${c.xe}em;top:${c.ye}em;transform:translateX(-50%)">${esc(c.g)}</span>`;
        else h += `<span class="zc${cell.ch ? ' ch' : ''}${cell.dis ? ' ng' : ''}${cell.oth ? ' oth' : ''}"${cell.dis ? '' : ` data-c="${n}"`}${b.dbg && b.dbg[n] ? ` data-dbg="${b.dbg[n]}"` : ''} style="left:${c.xe}em;top:${c.ye}em;height:${c.hh}em${c.wch ? ';width:' + c.wch + 'em' : ''}${c.col ? ';color:' + c.col : ''}">${c.ds.map(d => `<b style="top:${d.y}em;font-size:${d.f}em">${esc(d.t)}</b>`).join('')}${c.ul ? `<i class="zu" style="top:${c.ul.y}em;height:${c.ul.t}em;width:${c.ul.w}em;background:${c.ul.col || 'currentColor'}"></i>` : ''}</span>`;
        // left/top in em beziehen sich auf die eigene Schriftgröße des Elements -> durch die Größe teilen
        c.marks.forEach(m => { h += `<span class="zs${m.ul ? ' u' : ''}${m.above ? ' cn' : ''}" style="left:${r3(m.xe / m.fe)}em;top:${r3(m.ye / m.fe)}em;font-size:${m.fe}em${m.col ? ';color:' + m.col : ''}">${esc(m.t)}</span>` });
        n++;
      });
      l.extras.forEach(x => { h += `<span class="zx ${x.k}" style="left:${r3(x.xe / x.fe)}em;top:${r3(x.ye / x.fe)}em;font-size:${x.fe}em${x.col ? ';color:' + x.col : ''}">${esc(x.t)}</span>` });
      h += '</div></div>';
    });
    return h + '</div>';
  }

  // Wo im Zettel steht der Cursor zur Zeit T?  e = Zelle, pre = „kommt als Nächstes“ (noch kein Ton), nxt = übernächste Zelle
  function locate(T) {
    const TL = ST.tl;
    let lo = -1, hi = TL.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (TL[mid].s <= T + 1e-6) lo = mid; else hi = mid - 1 }
    let e = TL[Math.max(0, lo)].ent;
    if (!e) return null;
    let pre = lo < 0 || !!e.pre;
    // Zeilen- und Blockwechsel: sobald der letzte Ton einer Zeile hervorgehoben ist und kurz (ca. 0,4 s, höchstens 60 %
    // bis zum nächsten Ton) zu sehen war, gilt die nächste Zeile mit ihrer ersten Zelle als „kommt als Nächstes“
    if (!pre && lo + 1 < TL.length) {
      const nn = TL[lo + 1].ent, lk = x => ST.tiles[x.t].b * 1000 + ST.blocks[ST.tiles[x.t].b].cells[x.c].li;
      if (nn && (nn.t !== e.t || lk(nn) !== lk(e))) {
        const ls = TL[lo].s, gap = TL[lo + 1].s - ls;
        const tp = typeof document !== 'undefined' && document.getElementById('tempo'), q = tp && +tp.value > 0 ? 60 / (+tp.value * (S.bq || 1)) : 0.6;
        if (T >= ls + Math.min(0.4 / q, 0.6 * gap) - 1e-6) { e = nn; pre = true }
      }
    }
    return { e, pre, nxt: pre ? null : TL[Math.min(TL.length - 1, lo + 1)].ent };
  }

  // Eine Ansicht: host = Behälter (#score oder #lscore), live = Live-Notenzettel
  function makeFull(hostId, id, live) {
    let el = null, vp = null, cont = null, lastKey = '', first = true, curEl = null, nxEl = null, actEl = null, lineEl = null;
    let cur = 0, ty = 0, barKey = -1, dragged = false, pend = null, lpPaint = '';
    const V = {};
    const $$ = i => document.getElementById(i);
    const jmp = t => {
      t = Math.max(0, t);
      if (!live) { jump(t); return }
      try { if (!S.run) LTAP = 1; jump(t); if (OWN.wait) { LTAP = 0; ownArm() } } catch (e) { jump(t) }
    };
    const moved = new Set();
    const panLine = (ln, v) => {
      const mx = Math.max(0, ln.offsetWidth - ln.parentElement.clientWidth);
      ln._tx = clp(v, 0, mx); ln.style.transform = 'translateX(' + (-ln._tx) + 'px)'; moved.add(ln);
    };
    const apply = () => { cont.style.transform = 'translate3d(0,' + (-ty) + 'px,0)' };
    const maxY = () => Math.max(0, cont.offsetHeight - vp.clientHeight);
    // Beim mehrfach gespielten Block (z. B. B) den Durchgang nehmen, der dem Bezugspunkt am nächsten liegt
    const pickTile = (b, ci, ref, fwd) => {
      const c = ST.tiles.map((t, k) => k).filter(k => ST.tiles[k].b === b && ST.first[k][ci] !== undefined);
      c.sort((p, q) => (fwd ? (p < ref) - (q < ref) : 0) || Math.abs(p - ref) - Math.abs(q - ref) || q - p);
      return c.length ? c[0] : -1;
    };
    /* --- Loop (Takte der App): Langdruck = Start, Tippen = Ende --- */
    const loopOn = () => { const lp = $$('lp'); return !!(lp && lp.checked) };
    const fire = (n, v) => {
      const e = $$(n); if (!e) return;
      if (v !== undefined) { if (e.type === 'checkbox') e.checked = v; else e.value = v }
      firing = true; ['input', 'change'].forEach(t => e.dispatchEvent(new Event(t, { bubbles: true }))); firing = false;
    };
    // la/lb = Takte (für die Anzeige und als Rückfall), ta/tb = genauer Anfang und Ende in Schlägen
    function setLoop(la, lb, ta, tb) {
      fire('la', la); fire('lb', lb); fire('lp', true);
      LPT = { a: ta, b: tb };
      if (!S.run) jmp(ta);
    }
    function clearLoop() { pend = null; LPT = null; if (loopOn()) fire('lp', false); lpPaint = ''; V.paint() }
    V.paint = function () {
      if (!ST || !cont || live) return;
      const on = loopOn(), la = on ? +$$('la').value : 0, lb = on ? +$$('lb').value : 0;
      const lt = on && LPT ? LPT : null;
      const k = (on ? 1 : 0) + '|' + la + '|' + lb + '|' + (lt ? lt.a + ':' + lt.b : '') + '|' + (pend ? pend.f : -1) + '|' + barKey;
      if (k === lpPaint) return;
      lpPaint = k;
      const set = new Set();
      // nur die Zellen vom gewählten Start- bis zum gewählten Endgriff markieren (nicht den ganzen Takt)
      if (on) for (let i = 0; i < S.mel.length; i++) {
        const m = ST.meas[i], x = ST.nm[i], t = S.mel[i].s;
        if (x && (lt ? t >= lt.a - 1e-6 && t < lt.b - 1e-6 : m >= la && m <= lb)) set.add(ST.tiles[x.t].b + ':' + x.c);
      }
      [...cont.children].forEach((bw, bi) => bw.querySelectorAll('.zc').forEach(c => {
        c.classList.toggle('lp', set.has(bi + ':' + c.dataset.c));
        c.classList.toggle('ls', !!pend && pend.b === bi && pend.c === +c.dataset.c);
      }));
      const lc = el.querySelector('.zloop');
      lc.hidden = !(on || pend);
      const ma = lt ? mOf(lt.a) : la, mb = lt ? mOf(lt.b - 1e-6) : lb;
      lc.textContent = pend ? 'Loop: Ende antippen ✕' : 'Loop Takt ' + ma + (mb !== ma ? '–' + mb : '') + ' ✕';
    };
    function dom() {
      if (el) return el;
      const host = $$(hostId);
      if (!host) return null;
      el = document.createElement('div');
      el.id = id; el.className = 'zfv';
      el.innerHTML = '<div class="zbar"></div><div class="zvp"><div class="zcont"></div></div>';
      vp = el.querySelector('.zvp'); cont = el.querySelector('.zcont');
      const ref = live && $$('lcur');
      if (ref) host.insertBefore(el, ref); else host.appendChild(el);
      el.addEventListener('click', e => {
        e.stopPropagation();
        if (dragged) { dragged = false; return }
        const c = e.target.closest('.zc[data-c]'), ch = e.target.closest('.zchip'), lc = e.target.closest('.zloop');
        if (lc) { clearLoop(); return }
        if (ch && ST) { jmp(S.mel[ST.tiles[+ch.dataset.t].start].s); return }
        if (!c || !ST) return;
        const b = +c.closest('.zbw').dataset.b, ci = +c.dataset.c;
        if (pend) {              // Loop-Ende gewählt
          const k = pickTile(b, ci, pend.k, true);
          if (k < 0) return;
          let i1 = pend.f, i2 = ST.first[k][ci];
          if (i2 < i1) [i1, i2] = [i2, i1];          // Ende liegt vor dem Start: Rollen tauschen
          // das Ende ist der letzte Ton der Endzelle (mehrere Töne auf einer Zelle gehören dazu)
          const cellOf = i => ST.nm[i] ? ST.tiles[ST.nm[i].t].b + ':' + ST.nm[i].c : '';
          let j = i2;
          while (j + 1 < S.mel.length && cellOf(j + 1) === cellOf(i2)) j++;
          setLoop(ST.meas[i1], ST.meas[j], S.mel[i1].s, S.mel[j].s + (S.mel[j].d || 0));
          pend = null; lpPaint = ''; V.paint();
          return;
        }
        const k = pickTile(b, ci, cur);
        if (k >= 0) jmp(S.mel[ST.first[k][ci]].s);
      });
      let d = null, lt = null;
      vp.addEventListener('pointerdown', e => {
        dragged = false;
        const c = e.target.closest('.zc[data-c]');
        clearTimeout(lt);
        if (c && !live) lt = setTimeout(() => {         // Langdruck: Loop-Start setzen (nicht im Live-Notenzettel)
          lt = null;
          const b = +c.closest('.zbw').dataset.b, ci = +c.dataset.c, k = pickTile(b, ci, cur);
          if (k < 0) return;
          if (loopOn()) fire('lp', false);
          const f = ST.first[k][ci];
          pend = { k, b, c: ci, f, m: ST.meas[f] };
          dragged = true; d = null;
          try { navigator.vibrate && navigator.vibrate(30) } catch (e) { }
          lpPaint = ''; V.paint();
        }, 520);
        if (!S.run) { const ln = e.target.closest('.zl'); d = { x: e.clientX, y: e.clientY, ty, m: 0, ln, tx0: ln ? ln._tx || 0 : 0, ax: '' } }
      });
      vp.addEventListener('pointermove', e => {
        if (!d) return;
        const dx = e.clientX - d.x, dy = e.clientY - d.y;
        if (!d.m && Math.hypot(dx, dy) > 8) {
          d.m = 1; clearTimeout(lt);
          d.ax = d.ln && Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';          // waagerecht: die Zeile unterm Finger, sonst der ganze Zettel
          if (d.ax === 'x') d.ln.style.transition = 'none'; else cont.style.transition = 'none';
        }
        if (d.m && d.ax === 'x') panLine(d.ln, d.tx0 - dx);
        else if (d.m) { ty = clp(d.ty - dy, 0, maxY()); apply() }
      });
      const end = () => { clearTimeout(lt); if (d && d.m) { dragged = true; cont.style.transition = ''; if (d.ln) d.ln.style.transition = ''; setTimeout(() => { dragged = false }, 60) } d = null };
      // Maus/Trackpad: Umschalt+Rad oder seitliches Rad = Zeile verschieben, sonst senkrecht
      vp.addEventListener('wheel', e => {
        const ln = e.target.closest('.zl');
        if (ln && (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY))) panLine(ln, (ln._tx || 0) + (e.deltaX || e.deltaY));
        else { ty = clp(ty + e.deltaY, 0, maxY()); apply() }
        e.preventDefault();
      }, { passive: false });
      vp.addEventListener('pointerup', end); vp.addEventListener('pointercancel', end);
      if (live) ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'].forEach(n => el.addEventListener(n, e => e.stopPropagation()));
      return el;
    }
    V.prepare = function () {
      if (!dom()) return false;
      if (barKey !== boundBars) {
        el.querySelector('.zbar').innerHTML = ST.tiles.map((t, i) => {
          const l = ST.blocks[t.b].label;
          return `<span class="zchip" data-t="${i}" style="--zc:${colB(ST.blocks[t.b])}">${esc(l) || '•'}</span>`;
        }).join('') + '<span class="zloop" hidden></span><span class="zinfo"></span>';
        cont.innerHTML = ST.blocks.map((b, i) => `<div class="zbw${ST.unplayed.includes(i) ? ' un' : ''}" data-b="${i}">${b.html || (b.html = blockHTML(b))}</div>`).join('');
        barKey = boundBars; curEl = nxEl = actEl = lineEl = null; lastKey = ''; first = true; ty = 0; pend = null; lpPaint = ''; apply();
      }
      return true;
    };
    V.reset = function () { lastKey = ''; first = true; barKey = -1; curEl = nxEl = actEl = lineEl = null; pend = null; lpPaint = '' };
    V.touch = function () { lastKey = '' };
    V.sync = function (T) {
      if (!ST || !V.prepare()) return;
      V.paint();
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
      el.querySelector('.zinfo').textContent = 'Takt ' + ST.meas[t.start] + '–' + ST.meas[t.end - 1] + (t.occ > 1 ? ' · ' + t.occ + '. Mal' : '');
      const c = curEl || nxEl, vw = vp.clientWidth, vh = vp.clientHeight;
      if (!c || !vw || !vh) return;            // noch nicht sichtbar: im nächsten Bild erneut versuchen
      lastKey = key; cur = e.t;
      cont.style.setProperty('--vw', vw + 'px');
      const lw = c.closest('.zlw'), line = c.closest('.zl'), W = lw.clientWidth;
      // Jede Zeile läuft für sich: die aktive Zeile folgt dem Cursor (bei ca. 30 % der Breite), alle anderen stehen
      // an ihrem Anfang – so sieht man den Anfang der nächsten Zeile schon, bevor man dort ankommt
      const x = clp(c.offsetLeft - W * 0.3, 0, Math.max(0, line.offsetWidth - W));
      moved.forEach(l => { if (l !== line) { l.style.transform = ''; l._tx = 0 } });
      moved.clear();
      if (lineEl && lineEl !== line) { lineEl.style.transform = ''; lineEl._tx = 0 }
      lineEl = line; line._tx = x;
      if (first) line.style.transition = 'none';
      line.style.transform = 'translateX(' + (-x) + 'px)';
      const pos = n => { let y = 0; while (n && n !== cont) { y += n.offsetTop; n = n.offsetParent } return y };
      ty = clp(pos(lw) - vh * 0.2, 0, maxY());
      if (first) { cont.style.transition = 'none'; apply(); void cont.offsetWidth; cont.style.transition = ''; line.style.transition = ''; first = false } else apply();
    };
    return V;
  }

  const VN = typeof document !== 'undefined' ? makeFull('score', 'zfull', false) : null;
  const VL = typeof document !== 'undefined' ? makeFull('lscore', 'lzfull', true) : null;
  if (typeof window !== 'undefined') window.addEventListener('resize', () => { VN && VN.touch(); VL && VL.touch() });

  function pick(name) {
    if (!SHEETS || !SHEETS.length) return null;
    const k = vkey(name);
    return SHEETS.find(s => (s.voices || vkeys(s.voice)).includes(k)) || (SHEETS.length === 1 && !SHEETS[0].voice ? SHEETS[0] : null);
  }

  // Akkord-Zettel: die Blöcke sehen oft gleich aus (überall Am F C G). Deshalb die Aufteilung der Bariton- oder Sopran-
  // Stimme desselben Titels übernehmen (gleiche Blocknamen, gleiche Zeitpunkte), sofern deren Zettel passt.
  function exclFor(sheet, name) {
    const vk = vkey(name);
    return vk.startsWith('bariton') ? new Set(['b']) : vk.startsWith('sopran') ? new Set(['r']) : null;
  }
  function refTiling(sheet, runs, selMel, selIdx) {
    try {
      const rank = n => /^bariton/i.test(n) ? 0 : /^sopran/i.test(n) ? 1 : 9;
      const cands = S.parts.map((p, i) => ({ p, i })).filter(({ p, i }) => i !== selIdx && p.ev && p.ev.length && rank(String(p.name).trim()) < 9 && pick(p.name))
        .sort((a, b) => rank(String(a.p.name).trim()) - rank(String(b.p.name).trim()));
      for (const { p } of cands) {
        const ins = /^sopran/i.test(String(p.name).trim()) ? 'sop' : 'bar', off = ins === 'sop' ? 12 : 0, tab = (P.g && P.g[ins]) || DEF;
        const mel = p.ev.map(e => ({ ...e })).sort((a, b) => a.s - b.s);
        const G = mel.map(n => { const k = BASE.indexOf(n.m - off); return k < 0 ? '?' : tab[k] });
        const sr = pick(p.name), R = bind(G, sr, exclFor(sr, p.name));
        if (R.coverage < 0.8 || !R.tiles.length) continue;
        const byLabel = {};
        sheet.blocks.forEach((b, i) => (byLabel[b.label] = byLabel[b.label] || []).push(i));
        const seen = {}, forced = [];
        let ok = true;
        R.tiles.forEach((t, k) => {
          const lab = R.blocks[t.b].label, L = byLabel[lab];
          if (!L) { ok = false; return }
          seen[lab] = (seen[lab] || 0) + 1;
          const t0 = mel[t.start].s, t1 = k + 1 < R.tiles.length ? mel[R.tiles[k + 1].start].s : Infinity;
          const rs = [];
          runs.start.forEach((e, r) => { const s = selMel[e].s; if (s >= t0 - 1e-6 && s < t1 - 1e-6) rs.push(r) });
          if (rs.length) forced.push({ b: L[Math.min(seen[lab], L.length) - 1], start: rs[0], end: rs[rs.length - 1] + 1 });
        });
        if (ok && forced.length) { forced.ref = String(p.name).trim(); return forced }
      }
    } catch (e) { console.warn('Zettel: Aufteilung der anderen Stimme nicht nutzbar', e) }
    return null;
  }

  // Töne und Griffe einer Stimme (für Vorlage und Mitläufer)
  function partMel(p) {
    const name = String(p.name || '').trim(), ins = /^sopran/i.test(name) ? 'sop' : 'bar', off = ins === 'sop' ? 12 : 0, tab = (P.g && P.g[ins]) || DEF;
    const mel = (p.ev || []).map(e => ({ ...e })).sort((a, b) => a.s - b.s);
    const G = mel.map(n => { const k = BASE.indexOf(n.m - off); return k < 0 ? '?' : tab[k] });
    return { mel, G };
  }
  // Zellen der anderen Stimme (rot = nur Bariton, blau = nur Sopran): ihre Töne stehen in der MXL-Stimme des Partners.
  // Jede zusammenhängende Gruppe solcher Zellen liegt zwischen zwei eigenen Zellen; im Zeitfenster dazwischen werden die
  // Griffe der Gruppe in den Tönen des Partners gesucht (der Reihe nach, andere Töne des Partners dürfen übersprungen werden).
  // Dadurch kann der Cursor auch über diese Zellen mitlaufen.
  function ghostsFor(o, T) {
    if (!o.excl || o.akMode) return [];
    const want = o.excl.has('r') ? 'bariton' : 'sopran';
    const part = S.parts.find((p, i) => i !== o.i && p.ev && p.ev.length && vkey(p.name).startsWith(want));
    if (!part) return [];
    try {
      const { mel: pm, G: pg } = partMel(part), out = [];
      T.tiles.forEach((t, ti) => {
        const blk = T.blocks[t.b], cells = blk.cells, tS = {}, tE = {};
        for (let i = t.start; i < t.end; i++) {
          const x = T.nm[i];
          if (!x || x.t !== ti) continue;
          const s = o.mel[i].s, e = s + (o.mel[i].d || 0);
          if (tS[x.c] === undefined) tS[x.c] = s;
          tE[x.c] = Math.max(tE[x.c] || 0, e);
        }
        const pt = ti > 0 ? T.tiles[ti - 1] : null, nt = ti + 1 < T.tiles.length ? T.tiles[ti + 1] : null;
        const prevEnd = pt ? o.mel[pt.end - 1].s + (o.mel[pt.end - 1].d || 0) : -Infinity, nextStart = nt ? o.mel[nt.start].s : Infinity;
        const order = [];
        cells.forEach((x, c) => { if (x.dis || x.mk || x.cnt) return; if (x.oth) order.push({ c, own: false }); else if (tS[c] !== undefined) order.push({ c, own: true }) });
        let q = 0;
        while (q < order.length) {
          if (order[q].own) { q++; continue }
          let e = q;
          while (e + 1 < order.length && !order[e + 1].own) e++;
          const run = order.slice(q, e + 1), a = q > 0 ? order[q - 1].c : null, b = e + 1 < order.length ? order[e + 1].c : null;
          const w0 = a !== null ? tE[a] : Math.max(prevEnd, b !== null ? tS[b] - 12 : -Infinity);
          const w1 = b !== null ? tS[b] : Math.min(nextStart, a !== null ? tE[a] + 12 : Infinity);
          const cand = [];
          pm.forEach((n, i) => { if (n.s >= w0 - 1e-6 && n.s < w1 - 1e-6) cand.push(i) });
          const m = run.length, p = Math.min(cand.length, 60), L = [];
          for (let r = 0; r <= m; r++) L.push(new Array(p + 1).fill(0));
          for (let r = m - 1; r >= 0; r--) for (let k = p - 1; k >= 0; k--)
            L[r][k] = pg[cand[k]] === cells[run[r].c].g ? L[r + 1][k + 1] + 1 : Math.max(L[r + 1][k], L[r][k + 1]);
          let r = 0, k = 0;
          while (r < m && k < p) {
            if (pg[cand[k]] === cells[run[r].c].g && L[r][k] === L[r + 1][k + 1] + 1) { const n = pm[cand[k]]; out.push({ s: n.s, d: n.d || 0, ent: { t: ti, e: -1, c: run[r].c } }); r++; k++ }
            else if (L[r + 1][k] >= L[r][k + 1]) r++; else k++;
          }
          q = e + 1;
        }
      });
      return out;
    } catch (e) { console.warn('Zettel: Mitläufer nicht berechenbar', e); return [] }
  }

  // Eine Stimme für den Abgleich vorbereiten: Zettel, Töne bzw. Akkordfolge, Griffe
  function prep(i) {
    const p = S.parts[i], name = String((p && p.name) || '').trim(), sheet = pick(name), sel = i === S.sel, akMode = vkey(name).startsWith('akkord');
    const o = { i, name, sheet, akMode, sel };
    if (!sheet) return o;
    let mel;
    if (sel) mel = S.mel;
    else if (akMode) { try { mel = (chordsOf(p) || []).filter(n => n.g) } catch (e) { mel = [] } }
    else {
      const ins = /^sopran/i.test(name) ? 'sop' : 'bar', off = ins === 'sop' ? 12 : 0, tab = (P.g && P.g[ins]) || DEF;
      mel = (p.ev || []).map(e => ({ ...e })).sort((a, b) => a.s - b.s);
      mel.forEach(n => { const k = BASE.indexOf(n.m - off); n.g = k < 0 ? undefined : tab[k] });
    }
    o.mel = mel;
    o.runs = akMode ? chordRuns(mel) : null;
    o.G = akMode ? o.runs.G : mel.map(n => (sel ? gr(n) : n.g) || '?');
    o.excl = exclFor(sheet, name);
    return o;
  }
  function build(o) {
    const forced = o.akMode ? refTiling(o.sheet, o.runs, o.mel, o.i) : null;
    const T = bind(o.G, o.sheet, o.excl, forced);
    T.refName = forced && forced.ref || '';
    if (o.akMode) {          // Akkord-Nummern wieder auf die einzelnen Anschläge der Stimme übertragen
      const st = o.runs.start, N = o.mel.length;
      T.nm = o.runs.runOf.map(r => T.nm[r]);
      T.first = T.first.map(f => { const q = {}; for (const k in f) q[k] = st[f[k]]; return q });
      T.tiles.forEach(t => { const s = t.start, e = t.end; t.start = st[s]; t.end = e < st.length ? st[e] : N; t.bad = t.bad.map(i => st[i]) });
    }
    T.meas = o.mel.map(n => mOf(n.s));
    T.runStart = o.akMode ? o.runs.start : null;
    T.akMode = o.akMode;
    // Zeitleiste für den Cursor: eigene Töne + Mitläufer (Zellen der anderen Stimme)
    const gh = ghostsFor(o, T);
    T.ghosts = gh.length;
    const tl = o.mel.map((n, i) => ({ s: n.s, d: n.d || 0, ent: T.nm[i], own: i }));
    gh.forEach(g => tl.push({ s: g.s, d: g.d, ent: g.ent, own: -1 }));
    tl.sort((a, b) => a.s - b.s || (a.own < 0 ? 1 : 0) - (b.own < 0 ? 1 : 0));
    T.tl = tl;
    return T;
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
      const o = prep(S.sel);
      if (!o.sheet) { report = 'Auf dem Zettel gibt es keine Stimme „' + o.name + '“.'; hint(); return false }
      const key = o.sheet.voice + '|' + (o.akMode ? 'ak' : '') + (o.excl ? [...o.excl].join('') : '') + '|' + o.G.join(',');
      if (key !== boundKey) {
        boundKey = key;
        ST = build(o);
        boundBars++;
        const lab = ST.tiles.map(t => ST.blocks[t.b].label || '•').join(' ');
        const bad = ST.tiles.reduce((a, t) => a + t.bad.length, 0);
        const un = ST.unplayed.map(i => ST.blocks[i].label || '•').join(' ');
        const othN = ST.blocks.map(b => ({ l: b.label || '•', n: b.cells.filter(c => c.oth).length })).filter(x => x.n);
        const oth = othN.length ? ' · nur andere Stimme (ausgenommen): ' + othN.map(x => x.l + ' ' + x.n).join(', ') + (ST.ghosts ? ' · Cursor läuft über ' + ST.ghosts + ' Töne der anderen Stimme mit' : '') : '';
        report = ST.coverage >= 0.5
          ? 'Zettel erkannt: ' + lab + ' · ' + Math.round(ST.coverage * 100) + (o.akMode ? ' % der Akkordwechsel' : ' % der Noten') + (bad ? ' · ' + bad + ' Abweichung' + (bad > 1 ? 'en' : '') + ' (Zahlen weichen von der MXL ab)' : '') + oth + (un ? ' · nur angezeigt (kein Cursor): ' + un : '')
          : 'Zettel passt nicht zu diesem Lied (' + Math.round(ST.coverage * 100) + ' % erkannt).';
        if (ST.coverage >= 0.5 && bad) console.warn('Zettel-Abweichungen (Takt):', ST.tiles.flatMap(t => t.bad.map(i => ST.meas[i])));
      }
      hint();
      memoRes = !!ST && ST.coverage >= 0.5;
      return memoRes;
    } catch (e) { console.error('Zettel', e); return false }
  };

  /* normale Spielansicht */
  API.show = function () {
    document.getElementById('score').classList.add('zt');
    const tc = document.getElementById('tcur'); if (tc) tc.style.display = 'none';
    API.live = true;
    VN.reset();
    API.sync(typeof DT === 'function' ? DT() : S.t);
  };
  API.hide = function () { API.live = false; const sc = document.getElementById('score'); sc && sc.classList.remove('zt') };
  API.sync = function (T) { if (API.live) VN.sync(T) };

  /* Live-Notenzettel: wird in jedem Bild aufgerufen, true = Zettel ist aktiv (Zahlenleiste ruht) */
  let liveOn = false, zoomSet = null;
  API.liveFrame = function (T) {
    const on = API.use(), host = document.getElementById('lscore');
    if (on !== liveOn) {
      liveOn = on;
      host.classList.toggle('lz', on);
      if (on) VL.reset();
      else if (typeof LG !== 'undefined' && LG) LG.dirty = 1;
    }
    if (!on) return false;
    const zs = P.lz || 1;
    if (zs !== zoomSet) { zoomSet = zs; const e = document.getElementById('lzfull'); e && e.style.setProperty('--zs', zs) }
    VL.sync(T);
    return true;
  };

  API.reset = function () {
    LPT = null; SHEETS = null; ST = null; boundKey = ''; memoMel = null; report = ''; liveOn = false;
    API.hide(); VN.reset(); VL.reset(); hint();
    const lh = document.getElementById('lscore'); lh && lh.classList.remove('lz');
    ['zsw', 'lzt'].forEach(i => { const e = document.getElementById(i); if (e) e.hidden = true });
    const dgb = document.getElementById('zdgb'); if (dgb) dgb.remove();
  };
  API.ok = () => !!SHEETS && SHEETS.length > 0;
  // genauer Loop (nur wenn der Loop-Schalter an ist) – wird vom Abspielcode der App gelesen
  Object.defineProperty(API, 'lpT', { get: () => { const lp = typeof document !== 'undefined' && document.getElementById('lp'); return LPT && lp && lp.checked ? LPT : null } });
  // Ändert jemand Takt von/bis oder den Schalter von Hand, gilt wieder der Loop nach Takten
  if (typeof document !== 'undefined') ['la', 'lb', 'lp'].forEach(i => { const e = document.getElementById(i); e && ['input', 'change'].forEach(t => e.addEventListener(t, () => { if (!firing) LPT = null })) });
  API.setSheets = s => { SHEETS = s };
  API.blockHTML = blockHTML;

  async function readPdf(buf) {
    const m = await import(new URL('lib/pdf.min.js', document.baseURI).href);
    m.GlobalWorkerOptions.workerSrc = new URL('lib/pdf.worker.min.js', document.baseURI).href;
    const d = await m.getDocument({ data: new Uint8Array(buf) }).promise, pages = [], imgs = [];
    for (let p = 1; p <= d.numPages; p++) {
      const pg = await d.getPage(p), tc = await pg.getTextContent();
      pages.push(tc.items.filter(it => it.str != null).map(it => ({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width, s: Math.abs(it.transform[3] || it.transform[0]) })));
      try {          // Seite zeichnen, um die Schriftfarben (rot/blau …) zu lesen
        const vp = pg.getViewport({ scale: 2 }), cv = document.createElement('canvas');
        cv.width = Math.ceil(vp.width); cv.height = Math.ceil(vp.height);
        const cx = cv.getContext('2d', { willReadFrequently: true });
        cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
        await pg.render({ canvasContext: cx, viewport: vp }).promise;
        const id = cx.getImageData(0, 0, cv.width, cv.height);
        imgs[p - 1] = { data: id.data, width: id.width, height: id.height, vp };
        cv.width = cv.height = 0;
      } catch (e) { console.warn('Zettel: Farben konnten nicht gelesen werden', e) }
    }
    pages.sample = imgs.length ? makeSampler(imgs) : null;
    return pages;
  }

  // Mögliche Dateien zu einem Song (Ordner songs/):
  //  1) "zettel" in index.json (ein Dateiname oder eine Liste)
  //  2) <Name der MXL>.pdf                 (darf mehrere Stimmen enthalten, die Stimme steht im Kopf der Seite)
  //  3) <Name der MXL> <Stimme>.pdf        (eine PDF je Stimme, z. B. "tage wie diese Sopran.pdf")
  function cands(e0, file, parts) {
    const base = String(file).replace(/\.[^.]+$/, ''), out = [];
    [].concat(e0 && e0.zettel ? e0.zettel : []).forEach(f => out.push(f));
    out.push(base + '.pdf');
    const seen = new Set();
    (parts || []).forEach(p => {
      const n = String(p && p.name || '').replace(/ \(\d+\)$/, '').trim();
      if (n && !seen.has(n.toLowerCase())) { seen.add(n.toLowerCase()); out.push(base + ' ' + n + '.pdf') }
    });
    return [...new Set(out)];
  }
  API.cands = cands; API.vkey = vkey; API.pick = n => pick(n); API.report = () => buildReport(); API.openDiag = () => openDiag(); API.ensureDiagBtn = () => ensureDiagBtn();

  API.load = async function (e0, file) {
    API.reset();
    LOADED = []; TRIED = [];
    const all = [], seen = new Set();
    for (const f of cands(e0, file, typeof S !== 'undefined' ? S.parts : [])) {
      TRIED.push(f);
      try {
        const r = await fetch('songs/' + f, { cache: 'no-cache' });
        if (!r.ok) continue;
        if (/html/i.test(r.headers.get('content-type') || '')) continue;
        const pgs = await readPdf(await r.arrayBuffer()), shs = parseSheets(pgs);
        pgs.sample = null;
        LOADED.push({ file: f, voices: shs.map(s => s.voice) });
        for (const sh of shs) {
          const ks = sh.voices && sh.voices.length ? sh.voices : [sh.voice.toLowerCase()];
          if (ks.every(k => seen.has(k))) continue;
          ks.forEach(k => seen.add(k)); all.push(sh);
        }
      } catch (e) { console.warn('Zettel konnte nicht gelesen werden', f, e) }
    }
    if (all.length) {
      SHEETS = all;
      ['zsw', 'lzt'].forEach(i => { const e = document.getElementById(i); if (e) e.hidden = false });
      ensureDiagBtn();
      syncToggles();
      return true;
    }
    SHEETS = null;
    return false;
  };

  function syncToggles() {
    const zt = document.getElementById('zet'), lz = document.getElementById('lzt');
    if (zt) zt.checked = P.zet !== false;
    if (lz) {
      lz.classList.toggle('off', P.zet === false);
      lz.title = P.zet === false ? 'Zettel einblenden' : 'Zahlenleiste statt Zettel';
    }
  }
  function setZet(v) {
    P.zet = v; save(); syncToggles();
    if (typeof LIVE !== 'undefined' && LIVE) { if (typeof LG !== 'undefined' && LG) LG.dirty = 1 }
    else if (S.parts.length) applyVis();
  }
  if (typeof document !== 'undefined') {
    const zt = document.getElementById('zet'), lz = document.getElementById('lzt');
    if (zt) zt.onchange = () => setZet(zt.checked);
    if (lz) lz.onclick = () => setZet(P.zet === false);
    syncToggles();
  }

  /* ---------- 4. Zettel-Prüfung (Entwicklersicht in den Optionen) ---------- */
  const KN = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  const keyName = k => { const m = /^(\d+)(m?)$/.exec(String(k)); return m ? KN[+m[1]] + m[2] : String(k) };
  const PERC = /trommel|schlagzeug|hi-?hat|tamburin|percussion|drum|becken|snare/i;

  function cellWhere(blk, k, exp) {
    exp = exp || blk.exp;
    const c = blk.cells[exp[Math.max(0, Math.min(k, exp.length - 1))]];
    return c ? 'Block ' + (blk.label || '•') + ', Zeile ' + (c.li + 1) + ', Zelle ' + (c.ci + 1) : '?';
  }
  function sheetSummary(s) {
    return s.blocks.map(b => {
      const cells = b.lines.flatMap(l => l.cells), n = f => cells.filter(f).length;
      return {
        label: b.label || '•', lines: b.lines.length, grips: cells.filter(c => !c.ch && c.g !== '#' && c.g !== 'x').length, chords: n(c => c.ch),
        rep: n(c => c.rep > 1), ul: n(c => c.ul), red: n(c => c.cls === 'r'), blue: n(c => c.cls === 'b'),
        texts: b.lines.reduce((a, l) => a + l.extras.filter(e => e.k === 'tx').length, 0), frame: b.frame || ''
      };
    });
  }
  const bDesc = b => b.lines + ' Zeilen, ' + b.grips + ' Griffe' + (b.chords ? ', ' + b.chords + ' Akkorde' : '') + (b.rep ? ', ' + b.rep + ' mit Wiederholungszahl' : '') + (b.ul ? ', ' + b.ul + ' unterstrichen' : '') + (b.red ? ', ' + b.red + ' rot' : '') + (b.blue ? ', ' + b.blue + ' blau' : '') + (b.texts ? ', ' + b.texts + ' Texte' : '');

  // Gegenüberstellung: Zettel-Zellen und MXL-Töne untereinander, nur die Umgebung der Abweichungen
  function diffRows(ops, seq, o, fmt) {
    const badIdx = ops.map((q, i) => q.t === 'm' ? -1 : i).filter(i => i >= 0);
    if (!badIdx.length) return null;
    const keep = new Set();
    badIdx.forEach(i => { for (let d = -4; d <= 4; d++) keep.add(i + d) });
    const A = [], B = [], F = [];
    let prev = -2;
    ops.forEach((q, i) => {
      if (!keep.has(i)) return;
      if (i !== prev + 1) { A.push('…'); B.push('…'); F.push('g') }
      prev = i;
      A.push(q.t === 'i' ? '·' : fmt(seq[q.k])); B.push(q.t === 'd' ? '·' : fmt(o.G[q.n])); F.push(q.t);
    });
    return { A, B, F };
  }

  function buildReport() {
    const T = [], Hh = [];
    const head = s => { T.push('', '=== ' + s + ' ==='); Hh.push('<h3>' + esc(s) + '</h3>') };
    const sub = s => { T.push('', '— ' + s); Hh.push('<h4>' + esc(s) + '</h4>') };
    const mark = c => c === 'bad' ? '✗ ' : c === 'warn' ? '! ' : c === 'ok' ? '✓ ' : '';
    const line = (s, cls) => { T.push((mark(cls) || '  ') + s); Hh.push('<div class="zdl ' + (cls || '') + '">' + mark(cls) + esc(s) + '</div>') };
    const raw = (text, html) => { T.push(text); Hh.push(html) };
    try {
      head('Überblick');
      line('Gesucht: ' + (TRIED.length ? TRIED.join(' | ') : '–'));
      if (!LOADED.length) line('Keine Zettel-PDF gefunden. Der Name muss „<Name der MXL>.pdf“ oder „<Name der MXL> <Stimme>.pdf“ lauten (oder in index.json bei „zettel“ stehen).', 'bad');
      LOADED.forEach(f => line('Gefunden: ' + f.file + ' → Zettel für: ' + (f.voices.join(', ') || '(keinen Zettel erkannt)'), f.voices.length ? 'ok' : 'bad'));
      line('Stimmen der MXL: ' + S.parts.map(p => p.name).join(', '));
      line('Gewählte Stimme in der App: ' + (S.parts[S.sel] ? S.parts[S.sel].name : '–'));

      head('Gefundene Zettel');
      (SHEETS || []).forEach(s => {
        sub('Zettel „' + s.voice + '“ (gilt für: ' + s.voices.join(' und ') + ')');
        line('Ablaufzeile: ' + (s.order ? s.order.join('-') : 'nicht gefunden'), s.order ? 'ok' : '');
        const info = sheetSummary(s), labels = s.blocks.map(b => b.label);
        if (s.order) {
          const unk = [...new Set(s.order.filter(l => !labels.includes(l)))];
          if (unk.length) line('In der Ablaufzeile steht ein Block, den es auf dem Zettel nicht gibt: ' + unk.join(', '), 'bad');
          const nm = [...new Set(labels.filter(l => l && !s.order.includes(l)))];
          if (nm.length) line('Diese Blöcke kommen in der Ablaufzeile nicht vor: ' + nm.join(', '), 'warn');
        }
        const dup = labels.filter((l, i) => labels.indexOf(l) !== i);
        if (dup.length) line('Mehrfach vorhandene Blocknamen (werden der Reihe nach zugeordnet): ' + [...new Set(dup)].join(', '));
        const altInfo = s.blocks.map(b => { const ks = [...new Set(b.lines.flatMap(l => l.cells).filter(c => c.alt !== undefined).map(c => c.alt))]; return ks.length ? 'Block ' + (b.label || '•') + ': Alternativen für ' + ks.map(k => k === 'L' ? 'zum Schluss' : k + '. Mal').join(', ') : '' }).filter(Boolean);
        altInfo.forEach(x => line(x, 'ok'));
        info.forEach(b => raw('  Block ' + b.label + ': ' + bDesc(b), '<div class="zdl"><span class="zdsw" style="background:' + esc(b.frame || '#888') + '"></span>Block <b>' + esc(b.label) + '</b>: ' + esc(bDesc(b)) + '</div>'));
      });

      head('Abgleich mit der MXL, Stimme für Stimme');
      S.parts.forEach((p, i) => {
        const nm = String(p.name || '').trim();
        if (PERC.test(nm)) return;
        const o = prep(i);
        if (!o.sheet) {
          if (/sopran|bariton|akkord/i.test(nm)) { sub('Stimme „' + nm + '“'); line('Kein Zettel für diese Stimme gefunden (vorhandene Zettel-Köpfe: ' + (SHEETS || []).map(s => s.voice).join(', ') + ').', 'warn') }
          return;
        }
        sub('Stimme „' + nm + '“ ↔ Zettel „' + o.sheet.voice + '“' + (i === S.sel ? '   (gerade gewählt)' : ''));
        let Tt;
        try { Tt = build(o) } catch (e) { line('Fehler beim Abgleich: ' + e, 'bad'); return }
        const unit = o.akMode ? 'Akkordwechsel' : 'Töne', N = o.G.length, fmt = k => o.akMode ? keyName(k) : k;
        const ms = g => Tt.meas[Tt.runStart ? Tt.runStart[Math.max(0, Math.min(g, Tt.runStart.length - 1))] : Math.max(0, Math.min(g, Tt.meas.length - 1))];
        line(Tt.mode === 'forced' ? 'Aufteilung: übernommen von Stimme „' + Tt.refName + '“ (gleiche Blöcke zur gleichen Zeit)' : Tt.mode === 'order' ? 'Aufteilung: nach der Ablaufzeile des Zettels' : 'Aufteilung: automatisch gesucht' + (o.sheet.order ? ' (Ablaufzeile gefunden, passte aber nicht zur MXL)' : ' (keine Ablaufzeile gefunden)'), Tt.mode === 'auto' && o.sheet.order ? 'warn' : '');
        const covN = Tt.tiles.reduce((a, t) => a + (t.ge - t.gs), 0);
        line('Abdeckung: ' + Math.round(Tt.coverage * 100) + ' % (' + covN + ' von ' + N + ' ' + unit + ')', Tt.coverage >= 0.999 ? 'ok' : Tt.coverage >= 0.5 ? 'warn' : 'bad');
        if (o.excl) {
          const x = Tt.blocks.map(b => ({ l: b.label || '•', n: b.cells.filter(c => c.oth).length })).filter(q => q.n);
          line('Zahlen der anderen Stimme (' + (o.excl.has('r') ? 'rot' : 'blau') + ') werden übersprungen: ' + (x.length ? x.map(q => q.l + ' ' + q.n).join(', ') : 'keine'));
        }
        if (Tt.ghosts) line('Der Cursor läuft auch über Zellen der anderen Stimme mit (' + Tt.ghosts + ' Töne der Partner-Stimme aus der MXL).', 'ok');
        if (Tt.unplayed.length) line('Blöcke ohne Cursor (kommen in der MXL dieser Stimme nicht vor): ' + Tt.unplayed.map(k => Tt.blocks[k].label || '•').join(', '), 'warn');
        raw('  Reihenfolge: ' + Tt.tiles.map(t => Tt.blocks[t.b].label || '•').join(' '), '<div class="zdl">Reihenfolge: ' + Tt.tiles.map(t => '<span class="zdch" style="border-color:' + esc(colB(Tt.blocks[t.b])) + '">' + esc(Tt.blocks[t.b].label || '•') + '</span>').join('') + '</div>');
        let nbad = 0;
        Tt.tiles.forEach((t, k) => {
          const blk = Tt.blocks[t.b], dev = t.ops.filter(q => q.t !== 'm').length, txt = (k + 1) + '. ' + (blk.label || '•') + ' · Takte ' + ms(t.gs) + '–' + ms(t.ge - 1) + ' · ' + t.seq.length + ' Zellen / ' + (t.ge - t.gs) + ' ' + unit + (t.alt !== null && t.alt !== undefined ? ' · Alternative „' + (t.alt === 'L' ? 'zum Schluss' : 'beim ' + t.alt + '. Mal') + '“' : '') + (dev ? ' · ' + dev + ' Abweichung' + (dev > 1 ? 'en' : '') : ' · passt');
          nbad += dev;
          raw('  ' + txt, '<div class="zdl ' + (dev ? 'warn' : 'ok') + '">' + esc(txt) + '</div>');
        });
        // Abweichungen im Einzelnen
        const items = [];
        Tt.tiles.forEach((t, k) => {
          const blk = Tt.blocks[t.b], seq = t.seq, ops = t.ops;
          let q = 0;
          while (q < ops.length) {
            const op = ops[q];
            if (op.t === 'm') { q++; continue }
            let e = q;
            while (e + 1 < ops.length && ops[e + 1].t === op.t) e++;
            const run = ops.slice(q, e + 1);
            const near = (() => { for (let x = q; x >= 0; x--) if (ops[x].n >= 0) return ops[x].n; for (let x = e; x < ops.length; x++) if (ops[x].n >= 0) return ops[x].n; return t.gs })();
            let msg;
            if (op.t === 's') msg = 'Takt ' + ms(op.n) + ': MXL spielt ' + run.map(r => fmt(o.G[r.n])).join(' ') + ', auf dem Zettel steht ' + run.map(r => fmt(seq[r.k])).join(' ') + ' (' + cellWhere(blk, op.k, t.exp) + ')';
            else if (op.t === 'i') msg = 'Takt ' + ms(op.n) + (run.length > 1 && ms(run[run.length - 1].n) !== ms(op.n) ? '–' + ms(run[run.length - 1].n) : '') + ': MXL hat ' + run.length + ' ' + (run.length > 1 ? unit : o.akMode ? 'Akkordwechsel' : 'Ton') + ' (' + run.map(r => fmt(o.G[r.n])).join(' ') + '), die auf dem Zettel fehlen (nach ' + cellWhere(blk, op.k, t.exp) + ')';
            else msg = 'Zettel hat ' + run.length + ' Zelle' + (run.length > 1 ? 'n' : '') + ' (' + run.map(r => fmt(seq[r.k])).join(' ') + ') ohne passenden ' + (o.akMode ? 'Akkordwechsel' : 'Ton') + ' in der MXL (' + cellWhere(blk, op.k, t.exp) + ', um Takt ' + ms(near) + ')';
            items.push({ k, t: op.t, msg });
            q = e + 1;
          }
        });
        if (items.length) {
          sub('Abweichungen (' + nbad + ')');
          items.slice(0, 40).forEach(x => line('Durchgang ' + (x.k + 1) + ' · ' + x.msg, x.t === 's' ? 'bad' : 'warn'));
          if (items.length > 40) line('… und ' + (items.length - 40) + ' weitere');
          Tt.tiles.forEach((t, k) => {
            const d = diffRows(t.ops, t.seq, o, fmt);
            if (!d) return;
            const w = d.A.map((a, x) => Math.max(a.length, d.B[x].length)), pad = (a, x) => a + ' '.repeat(w[x] - a.length);
            raw('  Durchgang ' + (k + 1) + ' (' + (Tt.blocks[t.b].label || '•') + ')\n    Zettel: ' + d.A.map(pad).join(' ') + '\n    MXL:    ' + d.B.map(pad).join(' ') + '\n            ' + d.F.map((f, x) => (f === 'm' || f === 'g' ? ' ' : '^') + ' '.repeat(w[x])).join(''),
              '<div class="zdd"><div class="zdd-h">Durchgang ' + (k + 1) + ' (' + esc(Tt.blocks[t.b].label || '•') + ')</div><div class="zdd-r"><span class="zdd-l">Zettel</span>' + d.A.map((a, x) => '<span class="zdt ' + d.F[x] + '">' + esc(a) + '</span>').join('') + '</div><div class="zdd-r"><span class="zdd-l">MXL</span>' + d.B.map((a, x) => '<span class="zdt ' + d.F[x] + '">' + esc(a) + '</span>').join('') + '</div></div>');
          });
        } else line('Keine Abweichungen zwischen Zettel und MXL.', 'ok');
        // Nicht zugeordnete Töne
        const cov = new Array(N).fill(false);
        Tt.tiles.forEach(t => { for (let x = t.gs; x < t.ge; x++) cov[x] = true });
        const gaps = [];
        for (let x = 0; x < N;) { if (cov[x]) { x++; continue } let y = x; while (y < N && !cov[y]) y++; gaps.push([x, y]); x = y }
        if (gaps.length) {
          sub('Nicht zugeordnet');
          gaps.slice(0, 20).forEach(([a, b]) => line('Takt ' + ms(a) + (ms(b - 1) !== ms(a) ? '–' + ms(b - 1) : '') + ': ' + (b - a) + ' ' + unit + ' gehören zu keinem Block des Zettels', 'warn'));
        }
      });
    } catch (e) { line('Die Prüfung ist abgebrochen: ' + e, 'bad') }
    return { text: T.join('\n'), html: Hh.join('') };
  }

  const HELP = '<details class="zdhelp"><summary>So liest du die Prüfung / Regeln für Zettel</summary><div>' +
    '<p><b>Ablage:</b> PDF in <code>songs/</code>, Name <code>&lt;Name der MXL&gt;.pdf</code> oder <code>&lt;Name der MXL&gt; &lt;Stimme&gt;.pdf</code>; sonst in <code>index.json</code> bei „zettel“ eintragen.</p>' +
    '<p><b>Kopf:</b> Stimme(n) so schreiben, wie sie in der MXL heißen: „Sopran“, „Bariton 1“ (= Bariton), „Bariton 2“, „Akkord“, bei gemeinsamen Zetteln „Sopran/Bariton 1“. Rot = nur Bariton, Blau = nur Sopran (nur bei gemeinsamen Zetteln, nur bei Schriftfarbe).</p>' +
    '<p><b>Blöcke:</b> Blockname (A, B1, I …) ganz links neben dem Block. Ablaufzeile oben als Blocknamen mit Bindestrich: <code>I-A-B1-I-A-B2</code>. Ohne Blocknamen wird der ganze Zettel als ein Block gelesen.</p>' +
    '<p><b>Zeichen:</b> <code>#…#</code> = Abschnitt wiederholen (zweimal; <code>#3x</code> = dreimal). Kleine Zahl über einem Griff = so oft wird er gespielt. Striche, Punkte und kleine Zahlen unter dem Griff sind nur Anzeige. Punkte am Zeilenende = Pause.</p>' +
    '<p><b>Alternativen je Durchgang:</b> mehrere gleich farbige Griffe direkt vor einem Hinweis wie „beim 1. Mal“, „beim 2. Mal“ oder „zum Schluss“ gelten nur im jeweiligen Durchgang des Blocks. Der Abgleich wählt pro Durchgang die passende Alternative.</p>' +
    '<p><b>Rot / Blau:</b> rote Griffe spielt nur der Bariton, blaue nur der Sopran (auf jedem Zettel). Die Stimme, die sie nicht spielt, überspringt sie beim Abgleich, der Cursor läuft aber mit den Tönen der Partner-Stimme aus der MXL trotzdem darüber.</p>' +
    '<p><b>Meldungen:</b> ✗ „MXL spielt X, Zettel steht Y“ = falscher Griff auf dem Zettel (oder falscher Ton in der MXL). ! „fehlen auf dem Zettel“ = Töne der MXL sind nicht aufgeschrieben. ! „Zelle ohne Ton“ = auf dem Zettel steht etwas, das die MXL nicht spielt. Mit „Abweichungen im Zettel markieren“ siehst du die Stellen direkt im Zettel (rot = falscher Griff, blau gestrichelt = Zelle ohne Ton, gelb gepunktet = nach dieser Zelle fehlen Töne auf dem Zettel).</p>' +
    '</div></details>';
  function openDiag() {
    let m = document.getElementById('zdg');
    if (!m) { m = document.createElement('div'); m.id = 'zdg'; document.body.appendChild(m) }
    m.innerHTML = '<div class="zdp"><div class="zdhd"><b>🔧 Zettel-Prüfung</b><span class="zdsp"></span><label class="zdm"><input type="checkbox" id="zdm"' + (P.zdbg ? ' checked' : '') + '> Abweichungen im Zettel markieren</label><button type="button" id="zdc">Text kopieren</button><button type="button" id="zdx">Schließen</button></div><div class="zdbd">Wird berechnet …</div></div>';
    m.style.display = 'block';
    document.getElementById('zdx').onclick = () => { m.style.display = 'none' };
    document.getElementById('zdm').onchange = e => setDbg(e.target.checked);
    setTimeout(() => {
      const r = buildReport();
      m.querySelector('.zdbd').innerHTML = HELP + r.html;
      document.getElementById('zdc').onclick = () => {
        const done = () => { const b = document.getElementById('zdc'); b.textContent = 'Kopiert ✓'; setTimeout(() => { b.textContent = 'Text kopieren' }, 1800) };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(r.text).then(done, () => fallbackCopy(r.text, done));
        else fallbackCopy(r.text, done);
      };
    }, 30);
  }
  function fallbackCopy(t, done) {
    const a = document.createElement('textarea');
    a.value = t; a.style.cssText = 'position:fixed;left:-9999px;top:0';
    document.body.appendChild(a); a.select();
    try { document.execCommand('copy'); done() } catch (e) { }
    a.remove();
  }
  function setDbg(v) { P.zdbg = !!v; save(); document.body.classList.toggle('zdbg', !!v) }
  function ensureDiagBtn() {
    const sw = document.getElementById('zsw');
    if (!sw || document.getElementById('zdgb')) return;
    const b = document.createElement('button');
    b.id = 'zdgb'; b.type = 'button'; b.textContent = '🔧 Zettel-Prüfung (Entwicklersicht)'; b.style.cssText = 'margin:0 0 .7rem';
    b.onclick = openDiag;
    sw.insertAdjacentElement('afterend', b);
  }
  if (typeof document !== 'undefined') {
    const css2 = document.createElement('style');
    css2.textContent = `
#zdg{display:none;position:fixed;inset:0;z-index:10000;background:#0b1220;color:#e8eef9;overflow:auto;font:14px/1.45 system-ui;-webkit-text-size-adjust:100%;color-scheme:dark}
#zdg .zdp{max-width:920px;margin:0 auto;padding:.6rem .8rem 3rem}
#zdg .zdhd{position:sticky;top:0;display:flex;gap:.5rem;align-items:center;flex-wrap:wrap;padding:.5rem 0;background:#0b1220;border-bottom:1px solid #263248;z-index:2}
#zdg .zdsp{flex:1}
#zdg button{min-height:0!important;padding:.35rem .7rem!important;font-size:.85rem!important}
#zdg .zdm{font-size:.82rem;color:#c9d6ea}
#zdg .zdhelp{margin:.6rem 0;padding:.4rem .6rem;background:#111b2e;border-radius:8px;color:#c9d6ea}
#zdg .zdhelp summary{cursor:pointer;font-weight:700;color:#9fd0ff}
#zdg .zdhelp p{margin:.45rem 0}
#zdg code{background:#1b2740;padding:0 .25rem;border-radius:4px}
#zdg h3{margin:1.2rem 0 .3rem;font-size:1.05rem;color:#ffd77a}
#zdg h4{margin:.9rem 0 .25rem;font-size:.95rem;color:#9fd0ff}
#zdg .zdl{padding:.12rem 0;color:#dbe5f5;word-break:break-word}
#zdg .zdl.ok{color:#7ee2a0}
#zdg .zdl.warn{color:#ffcf66}
#zdg .zdl.bad{color:#ff8a8a}
#zdg .zdsw{display:inline-block;width:.8rem;height:.8rem;border-radius:3px;margin-right:.4rem;vertical-align:-1px}
#zdg .zdch{display:inline-block;margin:0 .2rem .2rem 0;padding:0 .45rem;border:2px solid #888;border-radius:999px;font-weight:700}
#zdg .zdd{margin:.4rem 0 .6rem;padding:.4rem .5rem;background:#111b2e;border-radius:8px;overflow-x:auto}
#zdg .zdd-h{font-size:.8rem;color:#9fb3d1;margin-bottom:.2rem}
#zdg .zdd-r{white-space:nowrap;font:13px/1.7 ui-monospace,Menlo,Consolas,monospace}
#zdg .zdd-l{display:inline-block;width:3.6rem;color:#8fa3c4}
#zdg .zdt{display:inline-block;min-width:1.6rem;margin-right:.15rem;text-align:center;border-radius:4px;padding:0 .15rem}
#zdg .zdt.s{background:#7a1f1f;color:#fff}
#zdg .zdt.i,#zdg .zdt.d{background:#7a5a12;color:#fff}
#zdg .zdt.g{color:#7f90ad}
body.zdbg .zc[data-dbg="bad"]{outline:2px solid #ff3b3b;outline-offset:1px}
body.zdbg .zc[data-dbg="miss"]{outline:2px dashed #3b9dff;outline-offset:1px}
body.zdbg .zc[data-dbg="gap"]{outline:2px dotted #ffb020;outline-offset:1px}
body.zdbg .zbw.un{position:relative}
body.zdbg .zbw.un::after{content:'kein Cursor';position:absolute;right:.6rem;top:.2rem;font:700 .7rem system-ui;color:#fff;background:#8a3b3b;border-radius:999px;padding:0 .5rem}`;
    document.head.appendChild(css2);
    if (typeof P !== 'undefined' && P.zdbg) document.body.classList.add('zdbg');
  }

  root.ZT = API;
  if (typeof module !== 'undefined') module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
