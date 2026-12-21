// Mesure d'audience des pages Gusto (Google Analytics + pixel Meta).
(() => {
  'use strict';
  const measurementId = 'G-HJNNL9B0CF';
  const pixelId = '1536675787597678';
  const consentKey = 'somiam-audience-consent-v1';
  let started = false;
  let pixelStarted = false;

  function readSaved() {
    try {
      const saved = JSON.parse(localStorage.getItem(consentKey));
      if (saved && ['accepted', 'refused'].includes(saved.choice) &&
          saved.expires > Date.now()) return saved;
    } catch { /* Storage may be unavailable; default to no tracking. */ }
    return null;
  }
  const readChoice = () => readSaved()?.choice ?? null;
  // The shared key may hold an older "accepted" given for Google Analytics only.
  // The Meta pixel needs a choice made on a banner that names Meta.
  const metaAccepted = () => { const saved = readSaved(); return !!saved && saved.choice === 'accepted' && saved.meta === true; };

  function clearAnalyticsCookies() {
    for (const cookie of document.cookie.split(';')) {
      const name = cookie.split('=')[0].trim();
      if (!/^_ga(?:_|$)/.test(name) && !/^_fb[pc]$/.test(name)) continue;
      for (const domain of ['', location.hostname, '.so-miam.com']) {
        document.cookie = `${name}=; Max-Age=0; Path=/; SameSite=Lax${domain ? `; Domain=${domain}` : ''}`;
      }
    }
  }

  function startAnalytics() {
    if (started) return;
    // Never send preview/local visits to the production property.
    if (!['www.so-miam.com', 'so-miam.com'].includes(location.hostname)) return;
    started = true;
    window[`ga-disable-${measurementId}`] = false;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('consent', 'default', {
      analytics_storage: 'granted', ad_storage: 'denied',
      ad_user_data: 'denied', ad_personalization: 'denied'
    });
    window.gtag('js', new Date());
    // Drop URL parameters/fragments (including checkout session identifiers).
    const pageUrl = new URL(location.href);
    pageUrl.search = '';
    pageUrl.hash = '';
    let referrer = '';
    try {
      const source = new URL(document.referrer);
      referrer = source.origin + source.pathname;
    } catch { /* Direct visit. */ }
    window.gtag('config', measurementId, {
      page_location: pageUrl.href,
      page_referrer: referrer,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      cookie_expires: 60 * 60 * 24 * 395,
      cookie_update: false
    });
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`;
    document.head.append(script);
  }

  function startPixel() {
    if (pixelStarted) return;
    if (!['www.so-miam.com', 'so-miam.com'].includes(location.hostname)) return;
    pixelStarted = true;
    const fbq = window.fbq = function () { fbq.callMethod ? fbq.callMethod.apply(fbq, arguments) : fbq.queue.push(arguments); };
    if (!window._fbq) window._fbq = fbq;
    fbq.push = fbq; fbq.loaded = true; fbq.version = '2.0'; fbq.queue = [];
    // No automatic capture of buttons, form fields or page metadata.
    fbq('set', 'autoConfig', false, pixelId);
    fbq('init', pixelId);
    fbq('track', 'PageView');
    // Page « C'est parti » : l'essai vient de commencer. Meme identifiant que
    // l'envoi du serveur (webhook Stripe) pour que Meta ne le compte qu'une fois.
    const sessionId = new URLSearchParams(location.search).get('session_id');
    if (/^\/gusto-success(?:\.html)?$/.test(location.pathname) && sessionId && /^cs_[A-Za-z0-9_]+$/.test(sessionId)) {
      fbq('track', 'StartTrial', { currency: 'EUR', value: 0, predicted_ltv: 948, content_name: 'Gusto' }, { eventID: sessionId });
    }
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://connect.facebook.net/en_US/fbevents.js';
    document.head.append(script);
  }

  // Plus de bandeau ni de lien « Gérer les cookies » : Google Analytics et le pixel Meta démarrent
  // pour tous les visiteurs (décision de Thomas, 04/12/2026).
  startAnalytics();
  startPixel();
})();
