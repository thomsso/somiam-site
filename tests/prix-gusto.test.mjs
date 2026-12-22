import test, { mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import Stripe from 'stripe';
process.env.STRIPE_SECRET_KEY = 'sk_test_unit_only';
process.env.STRIPE_PRICE_ID = 'price_79';
const { default: checkout } = await import('../api/checkout.js');
const { reminderEmail } = await import('../lib/rappel-essai.js');
const { FIN_OFFRE, prixGusto } = await import('../lib/prix-gusto.js');
const Sessions = Object.getPrototypeOf(new Stripe('sk_test_unit_only').checkout.sessions);
afterEach(() => mock.timers.reset());
const AVANT = Date.parse('2027-02-18T23:59:59+01:00'), APRES = FIN_OFFRE;

async function payer(date) {
  mock.timers.enable({ apis: ['Date'], now: date });
  let params;
  Sessions.create = async (p) => { params = p; return { url: 'https://checkout.stripe.com/x' }; };
  const res = { status(n) { this.code = n; return this; }, json() { return this; }, setHeader() {}, end() {} };
  await checkout({ method: 'POST', headers: {}, body: {} }, res);
  assert.equal(res.code, 200);
  return params;
}
test('le 18 février à 23h59, l’essai part à 79 € HT', async () => {
  const p = await payer(AVANT);
  assert.equal(p.line_items[0].price, 'price_79');
  assert.match(p.custom_text.submit.message, /79 € HT par mois/);
});
test('le 19 février à 0h00, l’essai part à 129 €', async () => {
  const p = await payer(APRES);
  assert.equal(p.line_items[0].price, 'price_1UpWd2AEgHpbiNyfeuWtIawB');
  assert.match(p.custom_text.submit.message, /: 129 € par mois/);
  assert.doesNotMatch(p.custom_text.submit.message, /79/);
});
test('le rappel annonce le prix de la page de paiement abandonnée', () => {
  assert.match(reminderEmail('https://x', prixGusto(AVANT).texte).text, /79 € HT par mois/);
  assert.match(reminderEmail('https://x', prixGusto(APRES).texte).text, /129 € par mois/);
});
test('l’affichage et le paiement basculent à la même seconde', () => {
  const affiche = (t) => { const attrs = []; const w = {}; vm.runInNewContext(readFileSync('public/prix-gusto.js', 'utf8'), { window: w, document: { readyState: 'loading', addEventListener() {}, documentElement: { setAttribute: (a) => attrs.push(a) } }, Date: { parse: Date.parse, now: () => t } }); return [w.PRIX_GUSTO, attrs.length]; };
  assert.deepEqual(affiche(Date.parse('2027-01-17T23:59:59+01:00')), [79, 0]);
  assert.deepEqual(affiche(Date.parse('2027-01-18T00:00:00+01:00')), [79, 1]);
  assert.deepEqual(affiche(AVANT), [79, 1]);
  assert.deepEqual(affiche(APRES), [129, 0]);
});
