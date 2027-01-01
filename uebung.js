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
  let zuletzt = 0;
  const altStep = step;
  step = function (dt) {
    const i = S.mi, x = S.mel[i], modus = P.mode;
    altStep(dt);
    if (modus == 'practise' && S.mi > i && ventil(x)) treffer();
    const jetzt = performance.now(), sek = Math.min((jetzt - zuletzt) / 1000, .5, rest);
    zuletzt = jetzt;
    if (modus == 'watch' || document.hidden || !(sek > 0)) return;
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
  $('#home .tiles').insertAdjacentHTML('beforebegin', '<div style="text-align:center;margin:.9rem 0"><button id="rw"></button></div>');
  $('#home').insertAdjacentHTML('afterend', `<main id="kal" class="tab">
<style>
#rw{padding:.35rem .9rem;border-radius:99px;border:1px solid var(--teal);background:var(--card);color:var(--teal);font-size:.9rem;box-shadow:none}
#kal>div{width:100%;max-width:440px;margin:0 auto}
.uk{background:var(--card);border-radius:14px;padding:.8rem;margin-top:.8rem;text-align:center}
.uz{display:grid;grid-template-columns:1fr 1fr;gap:.6rem}.uz b{display:block;font-size:1.6rem}.uz small{color:var(--mut)}
#ug{display:grid;grid-template-columns:repeat(7,1fr);gap:.25rem;margin-top:.6rem}
#ug button{padding:0;height:2.4rem;border-radius:10px;border:2px solid transparent;background:none;color:var(--ink);box-shadow:none;font-size:.95rem}
#ug .voll{background:var(--gold);color:#241800}#ug .halb{border:2px dashed var(--gold)}#ug .heute{outline:2px solid var(--ink)}
.um{display:flex;justify-content:space-between;align-items:center}
.uw{display:grid;grid-template-columns:4.2rem 1fr 4.5rem;gap:.5rem;align-items:center;font-size:.9rem;margin-top:.4rem;text-align:left}
.uw i{display:block;height:.6rem;border-radius:4px;background:var(--gold)}
</style><div><div id="ukopf"></div>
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
    $('#ui').textContent = 'Heute: ' + minuten(D.t[tag()]);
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
  function zeile() {
    const n = rueckenwind().n;
    $('#rw').textContent = (n ? 'Rückenwind seit ' + (n == 1 ? '1 Tag' : n + ' Tagen') : 'Mein Übekalender') + ' ›';
  }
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
