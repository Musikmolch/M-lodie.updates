/* Mölodie – Übekalender und Rückenwind */

// ====== HIER DARFST DU DIE WERTE ÄNDERN ======
const UEBUNG = {
  fenster: 10,     // Sekunden, die ein richtiger Ventilgriff zählt
  tagesziel: 300,  // Sekunden, ab denen ein Tag als geübt gilt (300 = 5 Minuten)
  maxPause: 2      // so viele freie Tage in Folge verträgt der Rückenwind
};
// =============================================

(() => {
  const KEY = 'moelodie_uebung';   // Diesen Namen nie ändern, sonst ist der Kalender "weg"
  let D = { v: 1, t: {} }, gesperrt = false, rest = 0, offen = 0;
  try { const roh = localStorage.getItem(KEY); if (roh) D = Object.assign(D, JSON.parse(roh)) } catch { gesperrt = true }
  const sichern = () => { offen = 0; if (!gesperrt) try { localStorage.setItem(KEY, JSON.stringify(D)) } catch {} };
  const tag = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const nr = k => Date.parse(k) / 864e5;   // Tagesnummer, unabhängig von der Sommerzeit
  const ventil = x => { const g = x && gr(x); return g && g != '0' };
  const treffer = () => rest = UEBUNG.fenster;

  // Mitspielen: eine Note wurde gerade richtig gegriffen
  const altPlayStep = playStep;
  playStep = function (...a) {
    const x = S.mel[S.mi], vorher = x ? x.off : 0;
    altPlayStep(...a);
    if (x && vorher == null && x.off != null && ventil(x)) treffer();
  };

  // Üben: die wartende Note wurde gelöst. Danach Zeit gutschreiben
  // Nur Hören: Dort bewertet die App nichts, deshalb hier prüfen, ob zur klingenden Note
  // richtig mitgegriffen wird. Jede Note zählt pro Durchlauf einmal
  let mit = null, mitT = 0;
  function mitgegriffen() {
    const q = 60 / (+$('#tempo').value * S.bq), tol = P.tol / 1000 / q;
    if (S.t < mitT) mit = null;   // Loop oder Zurückspringen
    mitT = S.t;
    const x = S.mel.find(n => n !== mit && S.t >= n.s - tol && S.t < n.s + n.d && ventil(n) && gr(n) == cb());
    if (x) { mit = x; treffer() }
  }
  let zuletzt = 0;
  const altStep = step;
  step = function (dt) {
    const i = S.mi, x = S.mel[i], modus = P.mode;
    if (performance.now() - zuletzt > 1000) rest = 0;   // nach Stopp oder Pause verfällt der Rest
    altStep(dt);
    if (modus == 'practise' && S.mi > i && ventil(x)) treffer();
    if (modus == 'watch') mitgegriffen();
    const jetzt = performance.now(), sek = Math.min((jetzt - zuletzt) / 1000, .5, rest);
    zuletzt = jetzt;
    if (document.hidden || !(sek > 0)) return;
    rest -= sek;
    const k = tag();
    D.t[k] = (D.t[k] || 0) + sek;
    if ((offen += sek) >= 5) sichern();
  };
  addEventListener('pagehide', sichern);
  document.addEventListener('visibilitychange', () => { if (document.hidden) sichern() });

  function rueckenwind() {
    let n = 0, best = 0, vor = null;
    const geuebt = Object.keys(D.t).filter(k => D.t[k] >= UEBUNG.tagesziel).sort();
    for (const k of geuebt) {
      n = vor != null && nr(k) - vor - 1 <= UEBUNG.maxPause ? n + 1 : 1;
      vor = nr(k);
      best = Math.max(best, n);
    }
    if (vor == null || nr(tag()) - vor > UEBUNG.maxPause + 1) n = 0;
    return { n, best };
  }

  // ---- Oberfläche
  const tage = n => n + (n == 1 ? ' Tag' : ' Tage');
  const minuten = s => s > 0 && s < 60 ? 'unter 1 min' : Math.floor((s || 0) / 60) + ' min';
  const zurueck = document.querySelector('.bk[data-to="home"]');
  $('#home .tiles').insertAdjacentHTML('beforebegin', '<button id="rw"></button>');
  $('#home').insertAdjacentHTML('afterend', `<main id="kal" class="tab">
<style>
#home.on{align-items:flex-start}#home .sticker{display:none}
#rw{display:block;width:100%;max-width:440px;height:auto;margin:.9rem auto 1.8rem;padding:0;border:0;border-radius:16px;overflow:hidden;background:none;box-shadow:none}
#rw svg{display:block;width:100%}
.uwelle{animation:uwelle linear infinite}@keyframes uwelle{to{transform:translateX(80px)}}
.uschaukel{animation:uschaukel 4.5s ease-in-out infinite;transform-box:fill-box;transform-origin:50% 100%}
@keyframes uschaukel{0%,100%{transform:translateY(-.7px) rotate(-1.2deg)}50%{transform:translateY(.7px) rotate(1.2deg)}}
@media (prefers-reduced-motion:reduce){.uwelle,.uschaukel{animation:none}}
#rw text{font-family:system-ui,sans-serif}
.uk{background:var(--card);border-radius:14px;padding:.8rem;margin-top:.8rem;text-align:center}
.uz{display:grid;grid-template-columns:1fr 1fr;gap:.6rem}.uz b{display:block;font-size:1.6rem}.uz small{color:var(--mut)}
#ug{display:grid;grid-template-columns:repeat(7,1fr);gap:.25rem;margin-top:.6rem}
#ug button{padding:0;height:2.4rem;border-radius:10px;border:2px solid transparent;background:none;color:var(--ink);box-shadow:none;font-size:.95rem}
#ug .voll{background:var(--gold);color:#241800}#ug .halb{border:2px dashed var(--gold)}#ug .heute{outline:2px solid var(--ink)}
.uk#uh{border:2px solid var(--gold)}#uh b{display:block;font-size:2.6rem;line-height:1.2}
#uh div{height:.6rem;border-radius:4px;background:var(--line);margin:.5rem 0}#uh i{display:block;height:100%;border-radius:4px;background:var(--gold)}
.um{display:flex;justify-content:space-between;align-items:center}
.uw{display:grid;grid-template-columns:4.2rem 1fr 4.5rem;gap:.5rem;align-items:center;font-size:.9rem;margin-top:.4rem;text-align:left}
.uw i{display:block;height:.6rem;border-radius:4px;background:var(--gold)}
</style><div><div id="ukopf"></div>
<div class="uk" id="uh"></div>
<div class="uz"><div class="uk"><small>Rückenwind seit</small><b id="ua"></b></div><div class="uk"><small>Längster Rückenwind</small><b id="ub"></b></div></div>
<div class="uk"><div class="um"><button id="uv" aria-label="Voriger Monat">‹</button><b id="ut"></b><button id="un" aria-label="Nächster Monat">›</button></div>
<div id="ug"></div><p id="ui" aria-live="polite"></p><small>Gefüllt: geübt. Gestrichelt: unter ${UEBUNG.tagesziel / 60} Minuten. Rahmen: heute.</small></div>
<div class="uk"><b>Minuten pro Woche</b><div id="uwo"></div></div></div></main>`);
  if (zurueck) {
    const b = zurueck.cloneNode(true);
    b.onclick = () => show('home', 1);
    $('#ukopf').appendChild(b);
  }

  let monat;
  function zeichnen() {
    const y = monat.getFullYear(), m = monat.getMonth(), leer = (monat.getDay() + 6) % 7, ende = new Date(y, m + 1, 0).getDate();
    const w = rueckenwind(), wochen = [];
    $('#ua').textContent = tage(w.n);
    $('#ub').textContent = tage(w.best);
    $('#ut').textContent = monat.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
    $('#ui').textContent = '';
    const s = Math.floor(D.t[tag()] || 0), ziel = UEBUNG.tagesziel;
    $('#uh').innerHTML = `<span>Heute geübt</span><b>${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min</b><div><i style="width:${Math.min(100, 100 * s / ziel)}%"></i></div><span>${s >= ziel ? '✓ Der Tag zählt' : 'Ab ' + ziel / 60 + ' Minuten zählt der Tag'}</span>`;
    let h = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map(d => `<small>${d}</small>`).join('') + '<span></span>'.repeat(leer);
    for (let d = 1; d <= ende; d++) {
      const k = tag(new Date(y, m, d)), s = D.t[k] || 0, i = Math.floor((leer + d - 1) / 7);
      const kl = (s >= UEBUNG.tagesziel ? 'voll' : s ? 'halb' : '') + (k == tag() ? ' heute' : '');
      h += `<button class="${kl}" data-k="${k}" aria-label="${d}. ${minuten(s)}">${d}</button>`;
      (wochen[i] = wochen[i] || { von: d, s: 0 }).s += s;
      wochen[i].bis = d;
    }
    $('#ug').innerHTML = h;
    const max = Math.max(1, ...wochen.map(x => x.s));
    $('#uwo').innerHTML = wochen.map(x => `<div class="uw"><span>${x.von}.–${x.bis}.</span><span><i style="width:${100 * x.s / max}%"></i></span><span>${minuten(x.s)}</span></div>`).join('');
  }
  const blaettern = d => { monat = new Date(monat.getFullYear(), monat.getMonth() + d, 1); zeichnen() };
  $('#uv').onclick = () => blaettern(-1);
  $('#un').onclick = () => blaettern(1);
  $('#ug').onclick = e => {
    const k = e.target.dataset.k;
    if (k) $('#ui').textContent = k.split('-').reverse().join('.') + ': ' + minuten(D.t[k]);
  };
  // Eigene Zeichnungen (960 x 330 px): einfach neben index.html legen.
  // Solange sie fehlen, erscheint die gezeichnete Szene unten.
  const BILD = { tag: 'rueckenwind_tag.png', nacht: 'rueckenwind_nacht.png' }, da = {};
  if (typeof Image == 'function') for (const k in BILD) {
    const im = new Image();
    im.onload = () => { da[k] = 1; zeile() };
    im.src = BILD[k];
  }
  // Beide Wellen laufen in dieselbe Richtung, gleich schnell und leicht versetzt.
  // TEMPO = Sekunden pro Wellenlänge (größer = langsamer). Der Startpunkt richtet sich
  // nach der Uhr, damit beim Neuzeichnen nichts springt
  const TEMPO = 9;
  const welle = (y, f, versatz, dauer = TEMPO) => `<g class="uwelle" style="animation-duration:${dauer}s;animation-delay:-${(Date.now() / 1000 + versatz) % dauer}s">
    <path d="M-80 ${y}q20-8 40 0${'t40 0'.repeat(11)}V120H-80Z" fill="${f}"/></g>`;
  // Segelschiff: mit Rückenwind gesetzte Segel, ohne hängen sie schlaff herunter
  const schiff = wind => `<g transform="translate(148 76) scale(.65)"><g class="uschaukel" style="animation-delay:-${(Date.now() / 1000) % 4.5}s">
    <path d="M0-40V0" stroke="#6b4a2b" stroke-width="2.5"/>
    ${wind ? `<path d="M2-38Q26-20 22-4H2Z" fill="#fffaf0" stroke="#8fa1ba"/><path d="M-2-32Q-14-18-19-4H-2Z" fill="#d9483b"/>`
      : `<path d="M2-36Q3-20 12-7Q14 0 8-3Q5-9 2-4Z" fill="#fffaf0" stroke="#8fa1ba"/><path d="M-2-32Q-3-18-10-5Q-6-7-2-4Z" fill="#d9483b"/>`}
    <path d="M-23 0H25L17 22H-15Z" fill="#8a5a33"/></g></g>`;
  function szene(nacht, wind) {
    if (da[nacht ? 'nacht' : 'tag']) return `<image href="${BILD[nacht ? 'nacht' : 'tag']}" width="320" height="110" preserveAspectRatio="xMidYMid slice"/>`;
    return `<rect width="320" height="110" fill="${nacht ? '#1d2f57' : '#cfeaf6'}"/>
      ${nacht ? '<path d="M196 45L150 32V58Z" fill="#ffd887" opacity=".35"/>' : ''}
      <path d="M192 88l4-40h10l4 40Z" fill="#fffaf0"/><path d="M195 56h12l.6 7h-13.2ZM193.6 72h14.8l.7 7h-16.2Z" fill="#d9483b"/>
      <rect x="195" y="40" width="12" height="9" fill="${nacht ? '#ffd887' : '#7fa9bd'}"/><path d="M193 40l8-8 8 8Z" fill="#d9483b"/>
      ${schiff(wind)}${welle(84, nacht ? '#17607a' : '#5fb3c9', 0)}${welle(96, nacht ? '#0d3f57' : '#2a7f9e', 1.5)}`;
  }
  function zeile() {
    const n = rueckenwind().n, sek = D.t[tag()] || 0, ziel = UEBUNG.tagesziel, soll = ziel / 60;
    const min = Math.floor(sek / 60), fertig = sek >= ziel, teil = Math.min(100, 100 * sek / ziel);
    const std = new Date().getHours(), nacht = std < 6 || std >= 18;
    const farbe = nacht ? '#fff6e4' : '#0c3550';
    const titel = n ? 'Rückenwind seit ' + (n == 1 ? '1 Tag' : n + ' Tagen') : 'Mein Übungskalender';
    const heute = fertig ? `Heute ${min} Minuten geübt` : `Heute ${min} von ${soll} Minuten geübt`;
    $('#rw').innerHTML = `<svg viewBox="0 0 320 110" role="img" aria-label="${titel}. ${heute}">${szene(nacht, n > 0)}
      <text x="14" y="30" font-size="15" font-weight="600" fill="${farbe}">${titel}</text>
      <text x="14" y="49" font-size="11.5" fill="${nacht ? '#c9d6ee' : '#1f5673'}">${heute}</text>
      <circle cx="277" cy="60" r="27" fill="${nacht ? '#14223f' : '#fffdf7'}" stroke="${nacht ? '#5a6a8f' : '#b5c9d4'}" stroke-width="7"/>
      ${teil > 0 ? `<circle cx="277" cy="60" r="27" fill="none" stroke="${nacht ? '#ffc247' : '#d9483b'}" stroke-width="7" pathLength="100" stroke-dasharray="${teil} 100" transform="rotate(-90 277 60)"/>` : ''}
      <text x="277" y="${fertig ? 68 : 65}" text-anchor="middle" font-size="${fertig ? 24 : 14}" font-weight="600" fill="${farbe}">${fertig ? '✓' : min + '/' + soll}</text></svg>`;
  }
  setInterval(() => { if (document.querySelector('#home.on')) zeile() }, 60000);   // Wechsel Tag/Abend
  $('#rw').onclick = () => { const h = new Date(); monat = new Date(h.getFullYear(), h.getMonth(), 1); show('kal', 1) };

  const altShow = show;
  show = function (t, push) {
    if (t == 'kal') { if (!monat) monat = new Date(new Date().setDate(1)); zeichnen() }
    if (t == 'home') zeile();
    altShow(t, push);
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) zeile() });
  zeile();
})();
