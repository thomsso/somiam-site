# Site so-miam.com

## Stack
- Astro (static) + pages HTML dans `public/`
- Blog Astro dans `src/content/blog/`
- Serverless functions Vercel dans `api/`
- Hébergé sur Vercel, déploiement auto via GitHub push

## Règles

### Anti-régression obligatoire
Avant de commit/push toute modification d'un fichier HTML ou CSS :
1. **Vérifier tous les chemins** (images, liens, scripts) dans le fichier modifié — pas seulement les lignes touchées
2. **Les fichiers dans `public/` sont servis à la racine** — jamais de `public/` dans les URLs (écrire `/images/...` pas `public/images/...`)
3. **Tester la page dans un navigateur** (dev server ou preview) avant de push — pas juste vérifier le code
4. **Si un CTA ou lien est modifié**, vérifier TOUS les CTAs/liens de la page (nav, mid, pricing, footer, sticky bar)

### SEO & contenu
- **Email de contact officiel : `thomas@so-miam.com`** — partout (pages, CTA, schémas JSON-LD). Ne jamais réintroduire `thomas@so-media.fr` : deux adresses concurrentes cassent le NAP que Google recoupe entre le site, les données structurées et la fiche Google Business.
- **Téléphone : aucun numéro sur le site (Thomas, 09/12/2026).** Son numéro est personnel : ni texte, ni pied de page, ni `/contact`, ni schéma JSON-LD (`telephone`), ni lien `tel:`. Ne jamais le réintroduire, même si un outil SEO réclame le champ `telephone`. Contact = `thomas@so-miam.com` et le diagnostic offert.
- **Un schéma `FAQPage` exige un rendu visible** de ses questions/réponses sur la page. Baliser du contenu invisible viole les guidelines Google (risque d'action manuelle). Vérifier avant d'ajouter ou de déplacer un bloc FAQ.
- **Toute nouvelle page** → l'ajouter à `public/sitemap.xml`. Un **article de blog** est lié depuis `/blog` (automatique) : il ne va **plus** dans le pied de page.
- **Logo So MIAM (Thomas, 15/12/2026)** : toujours l'image officielle, lettres larges, SO noir et MIAM jaune. `/images/logo-so-miam.svg` sur fond clair, `/images/logo-so-miam-fond-sombre.svg` sur fond noir. Ne jamais le réécrire en texte (ni Anton, ni Syne) : le logo garde sa propre police, différente de celle des titres.
- **Pied de page (maquette validée par Thomas le 16/11/2026)** : contenu FIGÉ, identique sur toutes les pages (`public/*.html` + `src/layouts/BlogLayout.astro` + `src/pages/blog/index.astro`), styles dans `public/site-footer.css` (préfixe `.smf`). Ne rien y ajouter ni retirer sans l'accord de Thomas ; une modification se reporte dans les 16 fichiers.
- **La Recette So MIAM passe en premier (Thomas, 08/12/2026)** : le site vise d'abord le restaurateur qui gère lui-même sa communication. Page `/la-recette-so-miam` (aucun prix). Ses 3 boutons « Réserver mon diagnostic offert » mènent à `https://recette.so-miam.com/` (Thomas, 10/12/2026 : le visiteur y trouve la vidéo et le calendrier, il choisit) ; les autres pages gardent le calendrier direct `https://app.iclosed.io/e/somiam/audit`. Tout lien « La Recette » du site pointe vers `/la-recette-so-miam`. Les 3 pages de l'agence restent en ligne pour « Lille », hors des menus. Blog : `offer: formation` par défaut.
- Cibles à ne pas cannibaliser : la home vise « communication restaurant » (national), `/la-recette-so-miam` vise « gérer la communication de son restaurant soi-même », `/agence-communication-restaurant-lille` vise la requête locale.

### Cloudflare
Scrape Shield obfusque les emails du HTML servi (`[email protected]` + décodeur JS). **C'est normal, ne pas « corriger ».** Les visiteurs voient bien l'adresse une fois le script exécuté, et les blocs JSON-LD ne sont pas touchés : le signal NAP destiné à Google passe par les schémas.

### Déploiement
- Toujours commit + push après chaque modification (convention Thomas)
- Variables sensibles dans `.env.local` (gitignored) + Vercel env vars
- Jamais de clé API, secret, ou token dans le code
- **Redirections apex → www** : configurées au niveau du domaine dans le dashboard Vercel, exécutées AVANT le routage du projet. Une règle `vercel.json` avec `has: host` reste donc inerte — le status code (307/308) se change dans Settings → Domains.

### Stripe
- Checkout Session : 79 € HT/mois jusqu’au 18/02/2027, puis 129 € TTC (bascule automatique, `lib/prix-gusto.js` pour Stripe et `public/prix-gusto.js` pour l’affichage), 14 jours d’essai avec carte ; tarifs historiques préservés. Aucune mention HT ni TTC sur les pages, sauf CGV et page de paiement
- Webhook `/api/webhook` → crée compte sur app.so-miam.com via invite-restaurateur (hasFormation: false)
- Price ID : dans env var `STRIPE_PRICE_ID`

### Affiliation Gusto — 15/10/2026
- `/gusto?ref=CODE` : diagnostic prioritaire, essai secondaire. Pas de cookie de tracking ; 180 jours après identification serveur.
- Page `/gusto/partenaires` et dashboard gratuit sur app.so-miam.com. Vrai personnage Gusto conservé.
- Checkout transmet `affiliate_code` dans metadata ; webhook signé transmet `session.id` et `event.created` pour déduplication durable. Aucun droit à commission sur Gusto seul.
- Échec temporaire invitation/attribution : réponse 503 pour rejeu Stripe. Code partenaire inactif/inconnu : 404 terminal sans bloquer l’achat.
- Paiements via Gusto/Stripe exclusivement. GHL : contacts et calendrier diagnostic. Commission La Recette manuelle dans panel Gusto.
- Validation : `node --test tests/affiliate-webhook.test.mjs`, build, seo:check, QA navigateur 390/768/1440. Déployer la plateforme avant le site.
