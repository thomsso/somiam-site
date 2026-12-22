// Prix de Gusto selon la date (decision de Thomas, 22/12/2026) :
// 79 € (HT) jusqu'au 18 fevrier 2027 inclus, 129 € (TTC) a partir du 19 fevrier.
// Heure de Paris. Meme date dans public/prix-gusto.js : les deux doivent rester egales.
export const FIN_OFFRE = Date.parse('2027-02-19T00:00:00+01:00');
// Stripe : lookup_key gusto_monthly_129_ttc. Un identifiant de prix n'est pas un secret.
const PRIX_129 = 'price_1UpWd2AEgHpbiNyfeuWtIawB';

export function prixGusto(maintenant = Date.now()) {
  return maintenant < FIN_OFFRE
    ? { price: process.env.STRIPE_PRICE_ID, texte: '79 € HT', horsTva: 79 }
    : { price: PRIX_129, texte: '129 €', horsTva: 107.5 };
}
