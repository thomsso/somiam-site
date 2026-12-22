// D'où vient le visiteur : UTM du lien et site précédent, transmis à Stripe au
// départ vers l'essai. Gardé le temps de l'onglet (sessionStorage) pour survivre
// au passage d'une page Gusto à l'autre et à un retour depuis Stripe. Aucun cookie.
(() => {
  'use strict';
  const CLE = 'gusto-provenance';
  const UTM = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'utm_id'];
  const lireUtm = (params) => {
    const out = {};
    for (const k of UTM) { const v = params.get(k); if (v) out[k] = v.slice(0, 200); }
    return out;
  };
  let garde = null;
  try { garde = JSON.parse(sessionStorage.getItem(CLE)); } catch { /* stockage indisponible */ }

  const params = new URLSearchParams(location.search);
  let utm = lireUtm(params);
  let referrer = '';
  try {
    const avant = new URL(document.referrer);
    referrer = avant.hostname;
    // Arrivé par une autre page du site qui portait les UTM (accueil, article…).
    if (!Object.keys(utm).length && avant.origin === location.origin) utm = lireUtm(avant.searchParams);
  } catch { /* visite directe */ }

  // Un nouveau lien avec UTM remplace l'ancien ; sinon la première arrivée compte.
  if (!garde || typeof garde !== 'object' || Object.keys(utm).length) {
    garde = { ...utm, referrer, fbclid: params.has('fbclid'), page: location.pathname };
    try { sessionStorage.setItem(CLE, JSON.stringify(garde)); } catch { /* tant pis */ }
  }
  window.gustoProvenance = garde;
})();
