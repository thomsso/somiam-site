import Stripe from 'stripe';
import { buffer } from 'node:stream/consumers';
import { createHash } from 'node:crypto';
import { sendTrialReminder } from '../lib/rappel-essai.js';
import { prixGusto } from '../lib/prix-gusto.js';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

const META_PIXEL_ID = '1536675787597678';
const sha = (v) => createHash('sha256').update(v).digest('hex');
const norm = (v) => (typeof v === 'string' ? v.trim().toLowerCase() : '');

// Dit a Meta qu'un essai de Gusto a commence (API Conversions, par le serveur).
// Meme identifiant d'evenement que le pixel de la page « C'est parti » : Meta
// ne le compte qu'une fois. Sans META_CAPI_TOKEN, rien n'est envoye. Une erreur
// ici ne bloque jamais l'ouverture du compte.
async function sendTrialToMeta(session, created) {
  const token = process.env.META_CAPI_TOKEN;
  if (!token) return;
  const d = session.customer_details || {};
  const m = session.metadata || {};
  const a = d.address || {};
  const phone = typeof d.phone === 'string' ? d.phone.replace(/\D/g, '') : '';
  const names = norm(d.name).split(/\s+/).filter(Boolean);
  const user = {
    ...(d.email ? { em: [sha(norm(d.email))] } : {}),
    ...(phone ? { ph: [sha(phone)] } : {}),
    ...(names.length > 1 ? { fn: [sha(names[0])], ln: [sha(names[names.length - 1])] } : {}),
    ...(a.city ? { ct: [sha(norm(a.city).normalize('NFD').replace(/[^a-z]/g, ''))] } : {}),
    ...(a.postal_code ? { zp: [sha(norm(a.postal_code).replace(/\s/g, ''))] } : {}),
    ...(a.country ? { country: [sha(norm(a.country))] } : {}),
    ...(session.customer ? { external_id: [sha(String(session.customer))] } : {}),
    ...(m.meta_fbp ? { fbp: m.meta_fbp } : {}),
    ...(m.meta_fbc ? { fbc: m.meta_fbc } : {}),
    ...(m.meta_ip ? { client_ip_address: m.meta_ip } : {}),
    ...(m.meta_ua ? { client_user_agent: m.meta_ua } : {}),
  };
  const body = {
    data: [{
      event_name: 'StartTrial',
      event_time: created,
      event_id: session.id,
      action_source: 'website',
      event_source_url: 'https://www.so-miam.com/gusto',
      user_data: user,
      custom_data: { currency: 'EUR', value: 0, predicted_ltv: prixGusto(session.created * 1000).horsTva * 12, content_name: 'Gusto' },
    }],
    ...(process.env.META_CAPI_TEST_CODE ? { test_event_code: process.env.META_CAPI_TEST_CODE } : {}),
  };
  try {
    const r = await fetch(`https://graph.facebook.com/v26.0/${META_PIXEL_ID}/events?access_token=${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) console.error('Meta StartTrial failed:', r.status, (await r.text()).slice(0, 300));
    else console.log('Meta StartTrial sent:', session.id);
  } catch (err) {
    console.error('Meta StartTrial error:', err.message);
  }
}

export const config = {
  api: {
    bodyParser: false,
  },
};

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).end();
  }

  let rawBody;
  try {
    rawBody = await buffer(req);
  } catch (err) {
    console.error('Failed to read raw body:', err.message);
    return res.status(400).json({ error: 'Could not read body' });
  }

  const sig = req.headers['stripe-signature'];

  let event;
  try {
    event = stripe.webhooks.constructEvent(
      rawBody,
      sig,
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (err) {
    console.error('Webhook signature verification failed:', err.message);
    return res.status(400).json({ error: 'Invalid signature' });
  }

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object;

    // Only process subscription checkouts
    if (session.mode !== 'subscription') {
      return res.status(200).json({ received: true });
    }

    const email = session.customer_details?.email;
    const restaurantName =
      session.metadata?.restaurant_name || '';

    if (!email) {
      console.error('No email in checkout session:', session.id);
      return res.status(200).json({ received: true });
    }

    // Invite the restaurateur on app.so-miam.com with Gusto-only access
    try {
      const inviteRes = await fetch(
        `${process.env.PLATFORM_URL || 'https://app.so-miam.com'}/api/auth/invite-restaurateur`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-invite-secret': process.env.INVITE_SECRET,
          },
          body: JSON.stringify({
            email,
            hasFormation: false,
          }),
          signal: AbortSignal.timeout(15000),
        }
      );

      const result = await inviteRes.json();

      if (!inviteRes.ok) {
        // 409 = adresse deja connue de Gusto : pas d'invitation possible, mais
        // la page « C'est parti » promet un e-mail. On lui envoie son lien
        // (invitation renvoyee si jamais ouvert, sinon lien de connexion).
        if (inviteRes.status === 409) {
          console.log(`User already exists: ${email}`);
          try {
            const again = await fetch(`${process.env.PLATFORM_URL || 'https://app.so-miam.com'}/api/billing/resend-invite`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ email }),
              signal: AbortSignal.timeout(15000),
            });
            if (!again.ok) console.error('Resend link failed:', again.status);
          } catch (err) {
            console.error('Resend link error:', err.message);
          }
        } else {
          console.error('Invite failed:', inviteRes.status);
          return res.status(503).json({ error: 'Invitation temporarily unavailable' });
        }
      } else {
        console.log(`Invited ${email} (Gusto-only) — userId: ${result.userId}`);
      }
    } catch (err) {
      console.error('Failed to call invite API:', err.message);
      return res.status(503).json({ error: 'Invitation temporarily unavailable' });
    }

    await sendTrialToMeta(session, event.created);

    // Attribution seulement : aucune commission sur l'abonnement Gusto.
    const affiliateCode = session.metadata?.affiliate_code;
    if (typeof affiliateCode === 'string' && /^[a-z0-9]{12}$/.test(affiliateCode)) {
      try {
        const attributionRes = await fetch(
          `${process.env.PLATFORM_URL || 'https://app.so-miam.com'}/api/public/affiliate/register-checkout`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-invite-secret': process.env.INVITE_SECRET },
            body: JSON.stringify({ email, affiliateCode, restaurantName, checkoutSessionId: session.id, occurredAt: new Date(event.created * 1000).toISOString() }),
            signal: AbortSignal.timeout(15000),
          }
        );
        if (!attributionRes.ok && attributionRes.status !== 404) {
          console.error('Partner attribution failed:', attributionRes.status);
          return res.status(503).json({ error: 'Attribution temporarily unavailable' });
        }
      } catch (err) {
        console.error('Partner attribution error:', err.message);
        return res.status(503).json({ error: 'Attribution temporarily unavailable' });
      }
    }
  }

  // Essai laisse sur la page de paiement : un seul e-mail de rappel, eteint par
  // defaut (RAPPEL_ESSAI). N'echoue jamais vis-a-vis de Stripe.
  if (event.type === 'checkout.session.expired') await sendTrialReminder(stripe, event.data.object);

  return res.status(200).json({ received: true });
}
