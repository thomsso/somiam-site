// D'ou vient un essai de Gusto (pub, e-mail, Instagram, LinkedIn...). Le
// navigateur envoie les UTM et le site precedent (public/gusto-provenance.js) ;
// ici on les nettoie et on en tire un mot simple, `provenance`, range dans les
// metadata Stripe de la session ET de l'abonnement.

const UTM = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'utm_id'];

// Une adresse e-mail n'a rien a faire dans un UTM : on ne la recopie pas.
const clean = (v, n = 200) => {
  if (typeof v !== 'string' || v.includes('@')) return '';
  return v.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, n);
};

const PAID = ['paid', 'paidsocial', 'cpc', 'cpm', 'ppc', 'ad', 'ads', 'pub', 'pubs', 'sponsorise'];
const EMAIL = ['email', 'emails', 'mail', 'mailing', 'newsletter', 'ghl', 'gohighlevel'];
const NETWORKS = {
  instagram: ['instagram', 'ig'],
  linkedin: ['linkedin', 'li'],
  facebook: ['facebook', 'fb'],
  tiktok: ['tiktok'],
  youtube: ['youtube', 'yt'],
  whatsapp: ['whatsapp'],
  google: ['google'],
  meta: ['meta'],
};
const HOSTS = [
  [/^(mail\.|outlook\.|webmail\.)|(^|\.)mail\.yahoo\.com$/, 'email'],
  [/(^|\.)instagram\.com$/, 'instagram'],
  [/(^|\.)(linkedin\.com|lnkd\.in)$/, 'linkedin'],
  [/(^|\.)facebook\.com$/, 'facebook'],
  [/(^|\.)tiktok\.com$/, 'tiktok'],
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'youtube'],
  [/(^|\.)whatsapp\.com$/, 'whatsapp'],
  [/(^|\.)google\.[a-z.]+$/, 'google'],
  [/(^|\.)so-miam\.com$/, 'site'],
];

function classify({ utm, referrer, fbclid, partner }) {
  if (utm.utm_source || utm.utm_medium) {
    const words = `${utm.utm_source || ''} ${utm.utm_medium || ''}`.toLowerCase().split(/[^a-z0-9]+/);
    const has = (list) => words.some((w) => list.includes(w));
    if (has(PAID)) return 'pub';
    if (has(EMAIL)) return 'email';
    for (const [name, list] of Object.entries(NETWORKS)) if (has(list)) return name;
    return 'autre';
  }
  if (partner) return 'partenaire';
  const known = referrer && HOSTS.find(([pattern]) => pattern.test(referrer));
  if (known) return known[1];
  // Meta ajoute fbclid a tous ses liens, pub ou non : on ne sait pas lequel.
  if (fbclid) return 'meta';
  return referrer ? 'autre' : 'direct';
}

export function provenanceMetadata(raw, { partner = false } = {}) {
  const p = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const utm = Object.fromEntries(UTM.map((k) => [k, clean(p[k])]).filter(([, v]) => v));
  const host = clean(p.referrer, 100).toLowerCase();
  const referrer = /^[a-z0-9.-]+$/.test(host) ? host : '';
  const page = clean(p.page, 100);
  return {
    provenance: classify({ utm, referrer, fbclid: p.fbclid === true, partner }),
    ...utm,
    ...(referrer ? { referrer } : {}),
    ...(/^\/[\w/.-]*$/.test(page) ? { page_arrivee: page } : {}),
  };
}
