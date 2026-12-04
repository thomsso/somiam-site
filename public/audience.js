(() => {
  'use strict';
  const measurementId = 'G-HJNNL9B0CF';
  const consentKey = 'somiam-audience-consent-v1';
  let started = false;

  function readChoice() {
    try {
      const saved = JSON.parse(localStorage.getItem(consentKey));
      if (saved && ['accepted', 'refused'].includes(saved.choice) &&
          saved.expires > Date.now()) return saved.choice;
    } catch { /* Storage may be unavailable; default to no tracking. */ }
    return null;
  }

  function clearAnalyticsCookies() {
    for (const cookie of document.cookie.split(';')) {
      const name = cookie.split('=')[0].trim();
      if (!/^_ga(?:_|$)/.test(name)) continue;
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

  // Plus de bandeau ni de lien « Gérer les cookies » : la mesure démarre pour tous les visiteurs
  // (décision de Thomas, 04/12/2026).
  startAnalytics();
})();
