import Stripe from 'stripe';
import { provenanceMetadata } from '../lib/provenance.js';
import { reminderEnabled } from '../lib/rappel-essai.js';
import { prixGusto } from '../lib/prix-gusto.js';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { restaurantName: typedName, affiliateCode, diagnosticId: rawDiagnosticId, provenance: rawProvenance } = req.body || {};
    const partnerCode = typeof affiliateCode === 'string' && /^[a-z0-9]{12}$/.test(affiliateCode) ? affiliateCode : null;

    // Essai lance depuis le diagnostic gratuit : Gusto rend l'e-mail deja
    // donne (pre-rempli chez Stripe) et note l'ouverture du paiement. Si Gusto
    // ne repond pas, l'essai s'ouvre quand meme, sans pre-remplissage.
    let diagnosticId = null, customerEmail = null, restaurantName = typedName;
    if (typeof rawDiagnosticId === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(rawDiagnosticId) && process.env.INVITE_SECRET) {
      try {
        const lookup = await fetch(`${(process.env.PLATFORM_URL || 'https://app.so-miam.com').replace(/\/$/, '')}/api/public/diagnostic/${rawDiagnosticId}/checkout`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-invite-secret': process.env.INVITE_SECRET },
          body: '{}',
          signal: AbortSignal.timeout(8000),
        });
        if (lookup.ok) {
          const found = await lookup.json();
          diagnosticId = rawDiagnosticId;
          if (typeof found.email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(found.email)) customerEmail = found.email;
          if (typeof found.restaurantName === 'string') restaurantName = found.restaurantName;
        }
      } catch (err) {
        console.error('Diagnostic lookup error:', err.message);
      }
    }
    const site = process.env.SITE_URL || 'https://www.so-miam.com';

    // Suivi Meta (essai commence) : le webhook renvoie ces infos a Meta par le
    // serveur. Cookies du pixel du site, adresse IP et navigateur du visiteur.
    const cookies = Object.fromEntries(String(req.headers.cookie || '').split(';').map((c) => {
      const i = c.indexOf('=');
      return i > 0 ? [c.slice(0, i).trim(), decodeURIComponent(c.slice(i + 1).trim())] : ['', ''];
    }));
    const clip = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
    const ip = clip(String(req.headers['x-forwarded-for'] || '').split(',')[0].trim(), 64);
    const tracking = {
      ...(/^fb\.\d\.\d+\.\d+$/.test(cookies._fbp || '') ? { meta_fbp: clip(cookies._fbp, 100) } : {}),
      ...(/^fb\.\d\.\d+\.\S+$/.test(cookies._fbc || '') ? { meta_fbc: clip(cookies._fbc, 400) } : {}),
      ...(ip ? { meta_ip: ip } : {}),
      ...(req.headers['user-agent'] ? { meta_ua: clip(req.headers['user-agent'], 400) } : {}),
    };

    // D'ou vient l'essai (pub, e-mail, Instagram, LinkedIn...) : lisible sur la
    // session et sur l'abonnement dans Stripe.
    const provenance = provenanceMetadata(rawProvenance, { partner: Boolean(partnerCode) });

    // Rappel d'un paiement abandonne (lib/rappel-essai.js), eteint par defaut.
    // Sans e-mail connu avant Stripe, aucun rappel n'est possible.
    const reminder = reminderEnabled() && Boolean(customerEmail);

    const prix = prixGusto();
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      line_items: [
        {
          price: prix.price,
          quantity: 1,
        },
      ],
      subscription_data: {
        trial_period_days: 14,
        metadata: {
          restaurant_name: typeof restaurantName === 'string' ? restaurantName.trim().slice(0, 200) : '',
          source: 'gusto-landing-page',
          ...(partnerCode ? { affiliate_code: partnerCode } : {}),
          ...(diagnosticId ? { diagnostic_id: diagnosticId } : {}),
          ...provenance,
        },
      },
      metadata: {
        restaurant_name: typeof restaurantName === 'string' ? restaurantName.trim().slice(0, 200) : '',
        ...(partnerCode ? { affiliate_code: partnerCode } : {}),
        ...(diagnosticId ? { diagnostic_id: diagnosticId } : {}),
        ...provenance,
        ...tracking,
        ...(reminder ? { rappel_essai: '1' } : {}),
      },
      ...(reminder ? { after_expiration: { recovery: { enabled: true, allow_promotion_codes: true } } } : {}),
      // Telephone demande pour l'appel du 7e jour de l'essai (decision du 21/12/2026).
      phone_number_collection: { enabled: true },
      ...(customerEmail ? { customer_email: customerEmail } : {}),
      custom_text: {
        submit: { message: `0 € aujourd’hui. Après 14 jours : ${prix.texte} par mois, sans engagement. Tu arrêtes quand tu veux depuis ton compte. Hors de France, ta facture part en HT.` },
      },
      success_url: `${site}/gusto-success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: diagnosticId
        ? `${site}/gusto/diagnostic?d=${diagnosticId}`
        : `${site}/gusto${partnerCode ? '?ref=' + encodeURIComponent(partnerCode) : ''}`,
      locale: 'fr',
      allow_promotion_codes: true,
      // 79 EUR HT (puis 129 EUR TTC, lib/prix-gusto.js) : Stripe Tax calcule la TVA d'apres l'adresse de facturation
      // (obligatoire). Jamais de case « numero de TVA » : une fois cochee, Stripe
      // rend le numero obligatoire et bloque le paiement (vente perdue, 22/12/2026).
      // Hors de France, il paie HT (decision du 21/12/2026) : le webhook de Gusto marque le client
      // `tax_exempt: reverse` avant la premiere facture (lib/tva-hors-france.ts).
      automatic_tax: { enabled: true },
      billing_address_collection: 'required',
      integration_identifier: 'gusto_landing_checkout_kX9mQ2wL',
    });

    return res.status(200).json({ url: session.url });
  } catch (err) {
    console.error('Stripe checkout error:', err.message);
    return res.status(500).json({ error: 'Erreur lors de la création du paiement' });
  }
}
