/* Mölodie – Belohnungssystem: Sterne je Titel und Stimme */

// ====== HIER DARFST DU DIE WERTE ÄNDERN ======
const BELOHNUNG = {
  hoerenAnteil: 50,  // Stern 1: so viel Prozent der Takte gehört
  stern3: 50,        // Mitspielen: so viel Prozent der Ventil-Noten richtig (ohne 0)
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
    D.a[songId(so) + '|' + vn(P.voice || '')] = stimme;
    const e = D.s[k] || (D.s[k] = { takte: [], sterne: [0, 0, 0, 0, 0, 0], best: 0 });
    return { k, e };
  }

  // ---- Sterne zeichnen (abgerundet; der sechste ist der Holo-Stern)
  const FORM = 'M12 3 14.6 8.6 20.6 9.3 16.2 13.4 17.4 19.4 12 16.4 6.6 19.4 7.8 13.4 3.4 9.3 9.4 8.6Z';
  function stern(nr, voll) {
    const holo = nr == 6;
    const id = voll ? (holo ? 'holo' : 'stGold') : (holo ? 'stLeerHolo' : 'stLeer');
    const rand = voll ? (holo ? '#6d55b8' : '#9a5a05') : (holo ? '#8d7ac8' : '#56647f');
    const form = (farbe, dicke, extra = '') => `<path d="${FORM}" fill="${farbe}" stroke="${farbe}" stroke-width="${dicke}" stroke-linejoin="round" ${extra}/>`;
    // Facettenschliff: zehn Flächen, abwechselnd hell und dunkel
    const ecken = FORM.slice(1, -1).replace('L', ' ').trim().split(' ');
    const punkte = [];
    for (let i = 0; i < ecken.length; i += 2) punkte.push(ecken[i] + ' ' + ecken[i + 1]);
    const schliff = punkte.map((p, i) => `<path d="M12 12L${p}L${punkte[(i + 1) % 10]}Z" fill="${i % 2 ? '#000' : '#fff'}" opacity="${!voll ? .12 : i % 2 ? .16 : .34}"/>`).join('');
    return `<svg class="stern" viewBox="0 0 24 24" aria-hidden="true">${form(rand, 3.4, 'transform="translate(0 .8)"')}${form('url(#' + id + ')', 2.6)}${schliff}</svg>`;
  }
  const farben = ['#ff8ad8', '#ffe27a', '#7dffc4', '#6fd3ff', '#b79bff', '#ff8ad8'];
  document.body.insertAdjacentHTML('beforeend',
    `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><radialGradient id="stGold" gradientUnits="userSpaceOnUse" cx="9" cy="8" r="14"><stop offset="0" stop-color="#fff6c4"/><stop offset=".5" stop-color="#ffcb45"/><stop offset="1" stop-color="#d98a0b"/></radialGradient><linearGradient id="stLeer" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0c1525"/><stop offset="1" stop-color="#43516c"/></linearGradient><linearGradient id="stLeerHolo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a2250"/><stop offset="1" stop-color="#6c5aa8"/></linearGradient><linearGradient id="holo" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="24" y2="24" spreadMethod="repeat">${farben.map((f, i) => `<stop offset="${i / 5}" stop-color="${f}"/>`).join('')}<animateTransform attributeName="gradientTransform" type="translate" from="0 0" to="24 24" dur="2.5s" repeatCount="indefinite"/></linearGradient></svg>
<style>
.stern{width:1.7rem;height:1.7rem;vertical-align:middle;margin:0 .06rem}
#sternfeier{position:fixed;inset:0;z-index:999;display:none;place-content:center;justify-items:center;gap:1rem;background:rgba(10,18,32,.82);color:#ffd887;font-size:2rem;font-weight:800;text-align:center;padding:1rem}
#sternfeier .stern{width:min(6rem,26vw);height:min(6rem,26vw);animation:dreh 1.4s ease-out both}
@keyframes dreh{from{transform:rotateY(0) scale(.2)}to{transform:rotateY(720deg) scale(1)}}
</style><div id="sternfeier" role="status"></div>`);

  // ---- Meldung: wird gesammelt und erst gezeigt, wenn nichts mehr läuft
  const feier = document.getElementById('sternfeier');
  let wartend = [], tt;
  feier.onclick = () => feier.style.display = 'none';
  function geben(e, nummern) {
    const neu = nummern.filter(n => !e.sterne[n - 1]);
    neu.forEach(n => e.sterne[n - 1] = 1);
    wartend.push(...neu);
  }
  setInterval(() => {
    if (!wartend.length || S.run) return;
    const n = wartend.sort();
    wartend = [];
    feier.innerHTML = `<div>${n.length > 1 ? n.length + ' neue Sterne!' : 'Neuer Stern!'}</div><div>${n.map(x => stern(x, 1)).join('')}</div>`;
    feier.style.display = 'grid';
    clearTimeout(tt);
    tt = setTimeout(feier.onclick, 4500);
  }, 300);

  // ---- Durchlauf beobachten
  let R = null;
  const altStep = step;
  step = function (dt) {
    const x = eintrag();
    if (x) {
      const neu = !R || R.k != x.k || R.modus != P.mode || Math.abs(R.zuletzt - S.t) > 1e-6 || S.cnt < R.cnt;
      if (neu) {
        const anfang = S.mel.length ? Math.max(0, S.mel[0].s) : 0;
        R = { k: x.k, e: x.e, modus: P.mode, von: Math.max(0, S.t), tempo: true, noten: 0, treffer: 0,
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

  // Nur Noten mit Ventilen mitzählen: "0" gilt auch ohne jede Berührung als richtig
  const altPlayStep = playStep;
  playStep = function (...a) {
    const i = S.mi, x = S.mel[i], vorher = S.pts;
    altPlayStep(...a);
    if (!R || !x || S.mi == i) return;     // Note noch nicht fertig bewertet
    const g = gr(x);
    if (g && g != '0') { R.noten++; R.treffer += S.pts - vorher }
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
        if (R.noten && 100 * R.treffer / R.noten >= BELOHNUNG.stern3) st.push(3);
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
    if (!s[2]) return 'Nächstes: einmal ganz mitspielen, ' + BELOHNUNG.stern3 + ' % richtig';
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
      const box = document.createElement('div'), unten = document.createElement('div'), info = document.createElement('small');
      unten.style.whiteSpace = 'nowrap';
      unten.innerHTML = s.map((x, n) => stern(n + 1, x)).join('');
      unten.setAttribute('role', 'img');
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
