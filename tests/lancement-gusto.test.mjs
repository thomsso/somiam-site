import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import Stripe from 'stripe';
process.env.STRIPE_SECRET_KEY = 'sk_test_unit_only';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_unit_only';
process.env.STRIPE_PRICE_ID = 'price_unit_only';
process.env.INVITE_SECRET = 'unit_invite_only';
const { default: checkout } = await import('../api/checkout.js');
const { default: webhook } = await import('../api/webhook.js');
const { provenanceMetadata } = await import('../lib/provenance.js');
const { reminderEmail } = await import('../lib/rappel-essai.js');

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
// Aucun appel a Stripe : les methodes partagees par toutes les instances sont remplacees.
const Sessions = Object.getPrototypeOf(stripe.checkout.sessions);
const Customers = Object.getPrototypeOf(stripe.customers);
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; delete process.env.RAPPEL_ESSAI; delete process.env.RESEND_API_KEY; });

const response = () => ({ status(n) { this.code = n; return this; }, json(v) { this.body = v; return this; }, setHeader() {}, end() {} });
const DIAG = '11111111-2222-4333-8444-555555555555';

async function openCheckout(body, { email } = {}) {
  let params;
  Sessions.create = async (p) => { params = p; return { url: 'https://checkout.stripe.com/c/pay/cs_test_x' }; };
  globalThis.fetch = async () => Response.json({ email, restaurantName: 'Chez Test' });
  const res = response();
  await checkout({ method: 'POST', headers: { 'x-forwarded-for': '203.0.113.1', 'user-agent': 'test' }, body }, res);
  assert.equal(res.code, 200);
  return params;
}

// ── Provenance ──
test('les UTM et la provenance arrivent sur la session et sur l’abonnement', async () => {
  const p = await openCheckout({ restaurantName: '', affiliateCode: null, provenance: { utm_source: 'linkedin', utm_medium: 'social', utm_campaign: 'lancement', referrer: 'www.linkedin.com', page: '/gusto' } });
  for (const m of [p.metadata, p.subscription_data.metadata]) {
    assert.equal(m.provenance, 'linkedin');
    assert.equal(m.utm_source, 'linkedin');
    assert.equal(m.utm_campaign, 'lancement');
    assert.equal(m.page_arrivee, '/gusto');
  }
  assert.equal(p.subscription_data.metadata.source, 'gusto-landing-page');
});
test('chaque canal est reconnu', () => {
  const of = (raw, o) => provenanceMetadata(raw, o).provenance;
  assert.equal(of({ utm_source: 'ig', utm_medium: 'paid' }), 'pub');
  assert.equal(of({ utm_source: 'facebook', utm_medium: 'paid_social' }), 'pub');
  assert.equal(of({ utm_source: 'ghl', utm_medium: 'email' }), 'email');
  assert.equal(of({ utm_source: 'relance', utm_medium: 'e-mail' }), 'email');
  assert.equal(of({ utm_source: 'instagram', utm_medium: 'bio' }), 'instagram');
  assert.equal(of({ utm_source: 'podcast' }), 'autre');
  assert.equal(of({ referrer: 'l.instagram.com' }), 'instagram');
  assert.equal(of({ referrer: 'www.linkedin.com' }), 'linkedin');
  assert.equal(of({ referrer: 'mail.google.com' }), 'email');
  assert.equal(of({ referrer: 'www.google.fr' }), 'google');
  assert.equal(of({ referrer: 'notinstagram.com' }), 'autre');
  assert.equal(of({ fbclid: true }), 'meta');
  assert.equal(of({}, { partner: true }), 'partenaire');
  for (const rien of [undefined, null, 'x', [], {}]) assert.deepEqual(provenanceMetadata(rien), { provenance: 'direct' });
});
test('une provenance piégée est nettoyée', () => {
  const m = provenanceMetadata({ utm_source: 'a'.repeat(900), utm_campaign: 'moi@exemple.fr', utm_term: { x: 1 }, referrer: '<script>', page: 'javascript:1', meta_ip: 'faux' });
  assert.equal(m.utm_source.length, 200);
  assert.deepEqual(Object.keys(m).sort(), ['provenance', 'utm_source']);
});
test('le code partenaire est gardé avec les UTM', async () => {
  const p = await openCheckout({ affiliateCode: 'abc123def456', provenance: { utm_source: 'instagram' } });
  assert.equal(p.metadata.affiliate_code, 'abc123def456');
  assert.equal(p.subscription_data.metadata.affiliate_code, 'abc123def456');
  assert.match(p.cancel_url, /\/gusto\?ref=abc123def456$/);
});

// ── Récupération, éteinte par défaut ──
test('éteint : la session Stripe ne change pas', async () => {
  const p = await openCheckout({ diagnosticId: DIAG }, { email: 'resto@example.invalid' });
  assert.equal(p.customer_email, 'resto@example.invalid');
  assert.equal('after_expiration' in p, false);
  assert.equal('rappel_essai' in p.metadata, false);
});
test('allumé : lien de reprise seulement si l’e-mail est déjà connu', async () => {
  process.env.RAPPEL_ESSAI = '1';
  const known = await openCheckout({ diagnosticId: DIAG }, { email: 'resto@example.invalid' });
  assert.equal(known.after_expiration.recovery.enabled, true);
  assert.equal(known.metadata.rappel_essai, '1');
  assert.equal('after_expiration' in await openCheckout({}), false);
});

const expired = (over = {}) => ({
  id: 'cs_test_expiree', mode: 'subscription', status: 'expired', created: 2000, recovered_from: null,
  customer_email: 'resto@example.invalid', customer_details: null, metadata: { rappel_essai: '1' },
  after_expiration: { recovery: { enabled: true, url: 'https://buy.stripe.com/r/test_abc?x=1&y=2' } }, ...over,
});
async function deliver(session, { on = true, badSignature = false, sessions = [], subscriptions = [], resend = 200, listFails = false } = {}) {
  if (on) { process.env.RAPPEL_ESSAI = '1'; process.env.RESEND_API_KEY = 're_unit_only'; }
  Sessions.list = async () => { if (listFails) throw new Error('Stripe indisponible'); return { data: [session, ...sessions], has_more: false }; };
  Customers.list = async () => ({ data: subscriptions.length ? [{ subscriptions: { data: subscriptions } }] : [] });
  const mails = [];
  globalThis.fetch = async (url, o) => { mails.push({ url, headers: o.headers, body: JSON.parse(o.body) }); return new Response('{}', { status: resend }); };
  const payload = JSON.stringify({ type: 'checkout.session.expired', created: 3000, data: { object: session } });
  const req = Readable.from([Buffer.from(payload)]);
  req.method = 'POST';
  req.headers = { 'stripe-signature': badSignature ? 'bad' : stripe.webhooks.generateTestHeaderString({ payload, secret: process.env.STRIPE_WEBHOOK_SECRET }) };
  const res = response();
  await webhook(req, res);
  return { code: res.code, mails };
}
test('éteint : une session expirée ne fait rien', async () => {
  assert.deepEqual(await deliver(expired(), { on: false }), { code: 200, mails: [] });
});
test('allumé : un e-mail, avec le lien de reprise', async () => {
  const { code, mails } = await deliver(expired());
  assert.equal(code, 200);
  assert.equal(mails.length, 1);
  assert.equal(mails[0].url, 'https://api.resend.com/emails');
  assert.deepEqual(mails[0].body.to, ['resto@example.invalid']);
  assert.equal(mails[0].body.reply_to, 'thomas@so-miam.com');
  assert.equal(mails[0].headers['Idempotency-Key'], 'rappel-essai/cs_test_expiree');
  assert.match(mails[0].body.text, /https:\/\/buy\.stripe\.com\/r\/test_abc\?x=1&y=2/);
  assert.match(mails[0].body.html, /test_abc\?x=1&amp;y=2/);
});
test('signature fausse : refus, aucun e-mail', async () => {
  assert.deepEqual(await deliver(expired(), { badSignature: true }), { code: 400, mails: [] });
});
test('personne ne reçoit un rappel de trop', async () => {
  const none = async (s, o) => assert.deepEqual(await deliver(s, o), { code: 200, mails: [] });
  await none(expired({ customer_email: null }));
  await none(expired({ after_expiration: null }));
  await none(expired({ metadata: {} }));
  await none(expired({ recovered_from: 'cs_test_origine' }));
  await none(expired(), { sessions: [{ id: 'a', status: 'expired', created: 1000, metadata: { rappel_essai: '1' } }] });
  await none(expired(), { sessions: [{ id: 'a', status: 'complete', created: 2500, metadata: { rappel_essai: '1' } }] });
  await none(expired(), { subscriptions: [{ status: 'trialing' }] });
  await none(expired(), { listFails: true });
});
test('un second abandon plus récent n’empêche pas le premier rappel', async () => {
  const { mails } = await deliver(expired(), { sessions: [{ id: 'b', status: 'expired', created: 2500, metadata: { rappel_essai: '1' } }] });
  assert.equal(mails.length, 1);
});
test('Resend en panne : Stripe reçoit quand même 200', async () => {
  assert.equal((await deliver(expired(), { resend: 500 })).code, 200);
});
test('texte du rappel : ni tiret long, ni vouvoiement, ni V3, ni promo', () => {
  const { subject, text, html } = reminderEmail('https://buy.stripe.com/r/x');
  for (const t of [subject, text, html]) assert.doesNotMatch(t, /[—–]|\bvous\b|\bvotre\b|V3|promo|réduction|dernière chance|vite/i);
});
