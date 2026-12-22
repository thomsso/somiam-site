// Un seul e-mail de rappel quand un essai de Gusto est reste sur la page de
// paiement (evenement Stripe `checkout.session.expired`, 24 h apres).
//
// ETEINT PAR DEFAUT : il faut RAPPEL_ESSAI=1 et RESEND_API_KEY dans Vercel.
//
// Stripe ne donne l'e-mail tape sur sa page que si le client coche une case
// d'accord reservee aux entreprises et aux clients americains. En France, on ne
// connait donc que l'e-mail deja donne avant Stripe (diagnostic, `customer_email`).
//
// Une erreur ici est notee et jamais remontee a Stripe : un rappel manque vaut
// mieux qu'un doublon ou qu'un webhook mis en echec.

import { prixGusto } from './prix-gusto.js';

export const reminderEnabled = () => process.env.RAPPEL_ESSAI === '1';

const FROM = 'Thomas de So MIAM <noreply@so-miam.com>';
const REPLY_TO = 'thomas@so-miam.com';
const LIVE = ['trialing', 'active', 'past_due', 'unpaid', 'paused'];

const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function reminderEmail(url, prix = prixGusto().texte) {
  const before = [
    'Salut,',
    'Tu as voulu commencer ton essai de Gusto, mais tu t’es arrêté à la page de paiement. Je sais ce que c’est : un service qui démarre, un fournisseur qui appelle, et on passe à autre chose.',
    'Si tu veux reprendre, c’est ici :',
  ];
  const after = [
    `Les 14 premiers jours sont gratuits. Ensuite, c’est ${prix} par mois, sans engagement, et tu arrêtes quand tu veux depuis ton compte.`,
    'Une question, ou quelque chose t’a bloqué ? Réponds à cet e-mail, c’est moi qui te lis.',
  ];
  const foot = 'Tu reçois ce message parce que tu as ouvert un essai de Gusto sur so-miam.com. Pour ne plus recevoir d’e-mail de So MIAM (EURL So MEDIA), réponds « stop ».';
  const p = (t) => `<p style="margin:0 0 16px;">${esc(t)}</p>`;
  return {
    subject: 'Ton essai de Gusto n’a pas démarré',
    text: [...before, `Reprendre mon essai : ${url}`, ...after, 'Thomas de So MIAM', foot].join('\n\n'),
    html: `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:0;background-color:#ffffff;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td align="center" style="padding:24px 16px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="560" style="max-width:560px;width:100%;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.55;color:#121211;"><tr><td>
${before.map(p).join('\n')}
<p style="margin:24px 0;"><a href="${esc(url)}" style="display:inline-block;background-color:#F5C403;color:#121211;font-weight:700;text-decoration:none;padding:14px 22px;border-radius:8px;">Reprendre mon essai</a></p>
${after.map(p).join('\n')}
<p style="margin:0 0 24px;">Thomas de So MIAM</p>
<p style="margin:0;font-size:12px;line-height:1.5;color:#6b6b6b;">${esc(foot)}</p>
</td></tr></table></td></tr></table></body></html>`,
  };
}

/** Envoie le rappel si toutes les conditions sont reunies ; rend la raison sinon. */
export async function sendTrialReminder(stripe, session) {
  try {
    if (!reminderEnabled()) return 'eteint';
    const url = session.after_expiration?.recovery?.url;
    const email = (session.customer_details?.email || session.customer_email || '').trim();
    // `rappel_essai` est pose par api/checkout.js : La Recette et les liens de
    // closing passent par le meme compte Stripe et ne sont pas concernes.
    if (session.mode !== 'subscription' || session.metadata?.rappel_essai !== '1') return 'autre paiement';
    // Session ouverte depuis le rappel lui-meme : jamais de rappel du rappel.
    if (session.recovered_from) return 'deja un rappel';
    if (!email || typeof url !== 'string' || !url.startsWith('https://')) return 'sans e-mail ou sans lien';
    const key = process.env.RESEND_API_KEY;
    if (!key) { console.error('Trial reminder: RESEND_API_KEY absent'); return 'sans cle'; }

    // Une personne, un rappel : seule sa premiere session abandonnee compte, et
    // rien si elle a termine un paiement ou possede deja un abonnement.
    const [sessions, customers] = await Promise.all([
      stripe.checkout.sessions.list({ customer_details: { email }, limit: 100 }),
      stripe.customers.list({ email, limit: 100, expand: ['data.subscriptions'] }),
    ]);
    const others = sessions.data.filter((s) => s.id !== session.id && s.metadata?.rappel_essai === '1');
    if (sessions.has_more || others.some((s) => s.status === 'complete' || (s.status === 'expired' && s.created < session.created))) return 'deja relance ou essai commence';
    if (customers.data.some((c) => c.subscriptions?.data.some((s) => LIVE.includes(s.status)))) return 'deja abonne';

    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        // Stripe peut livrer deux fois le meme evenement : Resend n'envoie qu'une fois.
        'Idempotency-Key': `rappel-essai/${session.id}`,
      },
      body: JSON.stringify({
        from: FROM, to: [email], reply_to: REPLY_TO, ...reminderEmail(url, prixGusto(session.created * 1000).texte),
        headers: { 'List-Unsubscribe': `<mailto:${REPLY_TO}?subject=stop>` },
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) { console.error('Trial reminder failed:', r.status); return 'refuse'; }
    console.log('Trial reminder sent:', session.id);
    return 'envoye';
  } catch (err) {
    console.error('Trial reminder error:', err.message);
    return 'erreur';
  }
}
