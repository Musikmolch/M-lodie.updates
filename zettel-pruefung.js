/* Mölodie – Zettel-Prüfung (Entwicklersicht). Eigenständiger Baustein nur zur Überprüfung und Fehlersuche.
   ENTFERNEN: in index.html die Zeile <script src="zettel-pruefung.js"></script> löschen (und diese Datei).
   Braucht zettel.js (ZT.intern); muss danach geladen werden. */
(function () {
  'use strict';
  const API = window.ZT;
  if (!API || typeof document === 'undefined') return;
  const Z = API.intern, { prep, build, colB, esc } = Z;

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
      line('Gesucht: ' + (Z.tried.length ? Z.tried.join(' | ') : '–'));
      if (!Z.loaded.length) line('Keine Zettel-PDF gefunden. Der Name muss „<Name der MXL>.pdf“ oder „<Name der MXL> <Stimme>.pdf“ lauten (oder in index.json bei „zettel“ stehen).', 'bad');
      Z.loaded.forEach(f => line('Gefunden: ' + f.file + ' → Zettel für: ' + (f.voices.join(', ') || '(keinen Zettel erkannt)'), f.voices.length ? 'ok' : 'bad'));
      line('Stimmen der MXL: ' + S.parts.map(p => p.name).join(', '));
      line('Gewählte Stimme in der App: ' + (S.parts[S.sel] ? S.parts[S.sel].name : '–'));

      head('Gefundene Zettel');
      (Z.sheets || []).forEach(s => {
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
          if (/sopran|bariton|akkord/i.test(nm)) { sub('Stimme „' + nm + '“'); line('Kein Zettel für diese Stimme gefunden (vorhandene Zettel-Köpfe: ' + (Z.sheets || []).map(s => s.voice).join(', ') + ').', 'warn') }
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
        if (Tt.blocks.some(b => b.hashFallback)) line('Die Farben der „#“ passen nicht paarweise zusammen – sie wurden der Reihe nach gepaart.', 'warn');
        if (Tt.ghosts) line('Der Cursor läuft auch über Zellen der anderen Stimme mit (' + Tt.ghosts + ' Töne der Partner-Stimme aus der MXL).', 'ok');
        if (Tt.unplayed.length) line('Blöcke ohne Cursor (kommen in der MXL dieser Stimme nicht vor): ' + Tt.unplayed.map(k => Tt.blocks[k].label || '•').join(', '), 'warn');
        raw('  Reihenfolge: ' + Tt.tiles.map(t => Tt.blocks[t.b].label || '•').join(' '), '<div class="zdl">Reihenfolge: ' + Tt.tiles.map(t => '<span class="zdch" style="border-color:' + esc(colB(Tt.blocks[t.b])) + '">' + esc(Tt.blocks[t.b].label || '•') + '</span>').join('') + '</div>');
        let nbad = 0;
        Tt.tiles.forEach((t, k) => {
          const blk = Tt.blocks[t.b], dev = t.ops.filter(q => q.t !== 'm').length, txt = (k + 1) + '. ' + (blk.label || '•') + ' · Takte ' + ms(t.gs) + '–' + ms(t.ge - 1) + ' · ' + t.seq.length + ' Zellen / ' + (t.ge - t.gs) + ' ' + unit + (t.alt !== null && t.alt !== undefined ? ' · Alternative „' + (t.alt === 'L' ? 'zum Schluss' : /^nur /.test(t.alt) ? t.alt : 'beim ' + t.alt + '. Mal') + '“' : '') + (dev ? ' · ' + dev + ' Abweichung' + (dev > 1 ? 'en' : '') : ' · passt');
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
    '<p><b>Zeichen:</b> <code>#…#</code> = Abschnitt wiederholen (zweimal; <code>#3x</code> = dreimal). Verschachtelt: das äußere Paar <code>#</code> in einer anderen Farbe als das innere schreiben. Kleine Zahl über einem Griff = so oft wird er gespielt. Striche, Punkte und kleine Zahlen unter dem Griff sind nur Anzeige. Punkte am Zeilenende = Pause.</p>' +
    '<p><b>Alternativen je Durchgang:</b> ein oder mehrere gleich farbige Griffe direkt vor einem Hinweis wie „beim 1. Mal“, „beim 2. Mal“, „zum Schluss“ oder „wenn Schluss“ gelten nur im jeweiligen Durchgang: innerhalb von <code>#…#</code> je Wiederholung, sonst je Durchgang des Blocks. Auch ein einzelner Griff reicht; er darf in einer eigenen Zeile unter der ersten Alternative stehen. Der Abgleich wählt pro Durchgang die passende Alternative.</p>' +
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

  API.report = buildReport;
  API.dev = { onLoad: ensureDiagBtn, onReset: () => { const b = document.getElementById('zdgb'); b && b.remove() } };
})();
