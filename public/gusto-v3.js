// Page Gusto (v3) : animations de la page, essai de 14 jours, arrivée par un partenaire.
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const IMG = '/images/gusto/v3/';
const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
// ?fige : tout affiché sans attendre le défilement (captures de contrôle).
if (location.search.includes('fige')) document.body.classList.add('fige');

// QR décoratif de la carte de fidélité
const qr = $('#qr');
if (qr) {
  let g = 7, cells = '';
  for (let y = 0; y < 13; y++) for (let x = 0; x < 13; x++) {
    const coin = (x < 3 && y < 3) || (x > 9 && y < 3) || (x < 3 && y > 9);
    g = (g * 73 + 41) % 251;
    cells += '<i class="' + ((coin || g % 2) ? '' : 'o') + '"></i>';
  }
  qr.innerHTML = cells;
}

// Bulle du haut de page : une information à la fois
const notes = $$('#notif div');
if (notes.length) {
  let n = 0;
  notes[0].classList.add('on');
  if (!calme) {
    setInterval(() => {
      notes[n].classList.remove('on');
      n = (n + 1) % notes.length;
      notes[n].classList.add('on');
    }, 2600);
  }
}

// Calendrier du mois programmé
const cal = $('#cal');
if (cal) {
  const photos = ['selection-105', 'selection-24', 'selection-62', 'selection-128', 'selection-90', 'selection-4', 'selection-159', 'selection-27', 'selection-99', 'selection-125', 'assiette', 'pates', 'table', 'selection-105', 'selection-62', 'selection-24'];
  let out = ['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(j => '<s>' + j + '</s>').join('');
  let k = 0;
  for (let i = 1; i <= 28; i++) {
    const publie = [0, 2, 3, 5].includes((i - 1) % 7);
    out += '<div>' + i + (publie ? '<img alt="" style="transition-delay:' + (0.9 + k * 0.09) + 's" src="' + IMG + photos[k++ % photos.length] + '.webp">' : '') + '</div>';
  }
  cal.innerHTML = out;
}
$$('.vrac img').forEach((im, i) => { im.style.transitionDelay = (i * 0.06) + 's'; });

// Apparition des blocs au défilement, et barre du bas une fois le premier bouton passé
if ('IntersectionObserver' in window) {
  const io = new IntersectionObserver(entries => entries.forEach(entry => {
    if (entry.isIntersecting) { entry.target.classList.add('in'); io.unobserve(entry.target); }
  }), { threshold: 0.12 });
  $$('.obs').forEach(section => io.observe(section));
  const fixe = $('.fixe');
  const heroBtn = $('.cta-hero .btn');
  if (fixe && heroBtn) new IntersectionObserver(e => fixe.classList.toggle('vu', !e[0].isIntersecting)).observe(heroBtn);
} else {
  $$('.obs').forEach(section => section.classList.add('in'));
}

// Le code partenaire reste dans l'URL : aucune attribution anonyme persistante.
const affiliateRef = new URLSearchParams(window.location.search).get('ref');
const affiliateCode = affiliateRef && /^[a-z0-9]{12}$/.test(affiliateRef) ? affiliateRef : null;
if (affiliateCode) {
  // Arrivée par un partenaire : le diagnostic stratégique passe devant l'essai.
  const diagnosticUrl = 'https://app.so-miam.com/partenaires/diagnostic?ref=' + encodeURIComponent(affiliateCode);
  $$('[data-recette-diagnostic]').forEach(link => { link.href = diagnosticUrl; });
  $$('.cta-hero [data-checkout], .prix [data-checkout]').forEach(button => {
    const link = document.createElement('a');
    link.className = 'btn aff';
    link.href = diagnosticUrl;
    link.textContent = 'Réserver mon diagnostic ↗';
    button.before(link);
  });
  const description = document.createElement('p');
  description.className = 'aff-desc';
  description.textContent = 'La Recette + Gusto : une méthode et des outils pour développer la communication de ton restaurant. Commence par un diagnostic stratégique. Un accompagnement payant pourra être proposé après l’échange, sans obligation d’achat.';
  const heroCta = $('.cta-hero');
  if (heroCta) heroCta.prepend(description);
}

// Tous les essais passent par le même point de paiement Stripe.
let checkoutPending = false;
const checkoutButtons = $$('[data-checkout]');
async function startCheckout() {
  if (checkoutPending) return;
  checkoutPending = true;
  checkoutButtons.forEach(button => {
    button.dataset.originalContent = button.innerHTML;
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    button.textContent = 'Ouverture de l’essai…';
  });
  try {
    const response = await fetch('/api/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ restaurantName: '', affiliateCode, provenance: window.gustoProvenance }),
      signal: AbortSignal.timeout(20000)
    });
    if (!response.ok) throw new Error('Checkout unavailable');
    const data = await response.json();
    const url = new URL(data.url);
    if (url.protocol !== 'https:' || url.hostname !== 'checkout.stripe.com') throw new Error('Invalid checkout URL');
    // Suivi Meta : départ vers la page de paiement, une fois par clic. L'appel rend
    // la main tout de suite et une erreur du pixel ne retient jamais le départ.
    try { if (typeof window.fbq === 'function') window.fbq('track', 'InitiateCheckout', { currency: 'EUR', value: 0, content_name: 'Gusto' }); } catch {}
    window.location.assign(url.href);
  } catch {
    resetCheckout();
    $('.checkout-error').showModal();
  }
}
function resetCheckout() {
  checkoutPending = false;
  checkoutButtons.forEach(button => {
    button.innerHTML = button.dataset.originalContent;
    button.disabled = false;
    button.removeAttribute('aria-busy');
  });
}
// Retour arrière depuis Stripe : le navigateur ressort la page telle quelle,
// boutons bloqués sur « Ouverture de l’essai… ». On les rend.
window.addEventListener('pageshow', event => { if (event.persisted && checkoutPending) resetCheckout(); });
checkoutButtons.forEach(button => button.addEventListener('click', startCheckout));
