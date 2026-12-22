// Prix affiche selon la date (heure de Paris). Memes dates que lib/prix-gusto.js, qui choisit le prix Stripe.
// Avant le 18/01/2027 : 79 €. Du 18/01 au 18/02 : 79 €, avec l'offre de lancement. Des le 19/02 : 129 €.
(function () {
  var debut = Date.parse('2027-01-18T00:00:00+01:00'), fin = Date.parse('2027-02-19T00:00:00+01:00'), t = Date.now();
  window.PRIX_GUSTO = t < fin ? 79 : 129;
  if (t >= debut && t < fin) document.documentElement.setAttribute('data-offre-gusto', '');
  function poser() {
    if (window.PRIX_GUSTO === 79) return;
    document.querySelectorAll('[data-prix-gusto]').forEach(function (e) { e.textContent = '129\u00a0€'; });
    document.querySelectorAll('[data-tables-gusto]').forEach(function (e) { e.textContent = '4 tables'; });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', poser); else poser();
})();
