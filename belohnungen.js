/* Mölodie – Belohnungssystem: Sterne je Titel und Stimme */

// ====== HIER DARFST DU DIE WERTE ÄNDERN ======
const BELOHNUNG = {
  hoerenAnteil: 50,  // Stern 1: so viel Prozent der Takte gehört
  stern4: 80,        // Mitspielen im Zieltempo
  stern5: 95,
  spezial: 99
};
// =============================================

(() => {
  const KEY = 'moelodie_erfolge';   // Diesen Namen nie ändern, sonst sind die Sterne "weg"
  let D = { v: 1, s: {}, a: {} }, gesperrt = false;
  try {
    const roh = localStorage.getItem(KEY);
    if (roh) D = Object.assign(D, JSON.parse(roh));
  } catch { gesperrt = true }       // Unlesbare Daten nie überschreiben
  const sichern = () => { if (!gesperrt) try { localStorage.setItem(KEY, JSON.stringify(D)) } catch {} };
  try { navigator.storage?.persist?.().catch(() => {}) } catch {}

  const songId = so => so.id || so.file;

  function eintrag() {
    const so = SL[+$('#song').value], p = S.parts[S.sel];
    if (!so || !p) return null;
    const stimme = vn(p.name), k = songId(so) + '|' + stimme;
    if (P.voice) D.a[songId(so) + '|' + vn(P.voice)] = stimme;
    const e = D.s[k] || (D.s[k] = { takte: [], sterne: [0, 0, 0, 0, 0, 0], best: 0 });
    return { k, e };
  }

  const toast = document.createElement('div');
  toast.style.cssText = 'position:fixed;left:50%;top:max(1rem,env(safe-area-inset-top));transform:translateX(-50%);z-index:400;display:none;pointer-events:none;padding:.7rem 1.1rem;border-radius:14px;background:#17263d;color:#ffd887;border:2px solid #f2b84b;font-weight:800;text-align:center;white-space:nowrap';
  document.body.appendChild(toast);
  let tt;
  function geben(e, nummern) {
    const neu = nummern.filter(n => !e.sterne[n - 1]);
    neu.forEach(n => e.sterne[n - 1] = 1);
    if (!neu.length) return;
    toast.textContent = (neu.length > 1 ? neu.length + ' neue Sterne! ' : 'Neuer Stern! ') + '★'.repeat(neu.length);
    toast.style.display = 'block';
    clearTimeout(tt);
    tt = setTimeout(() => toast.style.display = 'none', 4000);
  }

  // ---- Durchlauf beobachten
  let R = null;
  const altStep = step;
  step = function (dt) {
    const x = eintrag();
    if (x) {
      const neu = !R || R.k != x.k || R.modus != P.mode || Math.abs(R.zuletzt - S.t) > 1e-6 || S.cnt < R.cnt;
      if (neu) {
        const anfang = S.mel.length ? Math.max(0, S.mel[0].s) : 0;
        R = { k: x.k, e: x.e, modus: P.mode, von: Math.max(0, S.t), tempo: true,
              sauber: S.t <= anfang + 1e-6 && !S.cnt };
      }
      if ($('#lp').checked) R.sauber = false;
      if (!S.obpm || +$('#tempo').value < S.obpm - .5) R.tempo = false;
    }
    altStep(dt);            // ruft am Ende des Titels fin() auf
    if (!x || !R) return;
    R.zuletzt = S.t;
    R.cnt = S.cnt;
    if (P.mode == 'watch' && S.run) gehoert(S.t);
  };

  // Ein Takt zählt, wenn er vom ersten Viertel bis ins letzte Viertel erklungen ist
  function gehoert(t) {
    const n = S.ms.length - 1, e = R.e;
    let neu = false;
    for (let i = 0; i < n; i++) {
      const a = S.ms[i], l = S.ms[i + 1] - a;
      if (R.von <= a + .25 * l && t >= a + .75 * l && !e.takte.includes(i)) { e.takte.push(i); neu = true }
    }
    if (!neu) return;
    if (e.takte.length >= Math.ceil(n * BELOHNUNG.hoerenAnteil / 100)) geben(e, [1]);
    sichern();
  }

  const altFin = fin;
  fin = function () {
    if (R && R.sauber) {
      const e = R.e, st = [];
      if (R.modus == 'practise') st.push(2);
      if (R.modus == 'play' && S.cnt) {
        const p = Math.round(100 * S.pts / S.cnt);
        st.push(3);
        if (R.tempo) {
          e.best = Math.max(e.best, p);
          if (p >= BELOHNUNG.stern4) st.push(4);
          if (p >= BELOHNUNG.stern5) st.push(5);
          if (p >= BELOHNUNG.spezial) st.push(6);
        }
      }
      geben(e, st);
      sichern();
    }
    R = null;
    altFin();
  };

  // ---- Anzeige in der Titelliste (nur Üben, nicht Live-Notenzettel)
  function hinweis(s) {
    if (!s[0]) return 'Nächstes: Titel anhören';
    if (!s[1]) return 'Nächstes: einmal ganz üben';
    if (!s[2]) return 'Nächstes: einmal ganz mitspielen';
    if (!s[3]) return 'Nächstes: ' + BELOHNUNG.stern4 + ' % im Zieltempo';
    if (!s[4]) return 'Nächstes: ' + BELOHNUNG.stern5 + ' % im Zieltempo';
    if (!s[5]) return 'Nächstes: ' + BELOHNUNG.spezial + ' % im Zieltempo';
    return 'Alles geschafft!';
  }

  const altRender = renderSongs;
  renderSongs = function () {
    altRender();
    if (LIVE) return;
    const liste = SL.filter(so => !CAT_S || catOf(so) == CAT_S);
    $$('#slist button.th').forEach((b, i) => {
      const id = songId(liste[i]), v = vn(P.voice || '');
      const e = D.s[id + '|' + (D.a[id + '|' + v] || v)];
      const s = e ? e.sterne : [0, 0, 0, 0, 0, 0];
      const zeichen = (von, bis, z) => s.slice(von, bis).map(x =>
        `<span style="color:${x ? 'var(--gold)' : 'var(--mut)'}">${x ? z : '☆'}</span>`).join('');
      const box = document.createElement('div'), unten = document.createElement('div'), info = document.createElement('small');
      unten.style.cssText = 'font-size:1.3rem;letter-spacing:.1em';
      unten.innerHTML = zeichen(0, 3, '★') + ' · ' + zeichen(3, 5, '★') + ' · ' + zeichen(5, 6, '✦');
      unten.setAttribute('aria-label', s.filter(Boolean).length + ' von 6 Sternen');
      info.style.display = 'block';
      info.textContent = hinweis(s) + (e && e.best ? ' · Bestwert ' + e.best + ' %' : '');
      box.append(b.firstChild, unten, info);
      b.appendChild(box);
    });
  };

  // Beim Zurückkehren zur Liste die Sterne neu zeichnen
  const altShow = show;
  show = function (t, push) {
    if (t == 'songs') renderSongs();
    altShow(t, push);
  };
})();
