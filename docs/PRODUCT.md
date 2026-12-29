# Produit

## Ce qu'on vend

BotFlow IA vend des **employés IA** aux PME qui reçoivent leurs demandes par message : clinique esthétique, salon de coiffure, restaurant, garage, agence immobilière, artisan. Le premier s'appelle Sofia. Elle répond sur Instagram, WhatsApp et le site du client, en français, en portugais du Portugal et en anglais, réserve les rendez-vous et relance ceux qui hésitent.

L'offre annonce ces trois canaux, mais l'application en ligne ne répond aujourd'hui que sur le site du client : WhatsApp et Instagram restent à livrer (`sofia-app/docs/ROADMAP.md`, phases 5 et 6). Ne dis jamais à un client qu'ils fonctionnent déjà. Mets ce paragraphe à jour à chaque livraison.

Le problème qu'on règle : un message sans réponse le soir ou le week-end est un client perdu. Chaque page, chaque écran et chaque fonction doit servir cette idée. Si le lien n'est pas évident, on ne le construit pas.

## Qui fait quoi

| Application | Son travail | Ce qui dit qu'elle marche |
|---|---|---|
| Site vitrine | amener un dirigeant de PME à demander l'audit gratuit | des demandes d'audit reçues |
| SOFIA (`sofia-app/`) | répondre, réserver, relancer, et montrer ce que ça rapporte | des rendez-vous pris et du chiffre récupéré chez le client |
| Academy (`agentic-academy/`) | faire candidater à la formation | des candidatures qualifiées |

## L'offre

Une offre pilote de 3 places, puis une offre standard, toutes deux avec une installation et un abonnement mensuel sans engagement. Les montants, le contenu et les limites font foi dans `public/llms.txt` et `src/lib/employes-copy.ts`. Ils changent ensemble, dans les trois langues, avec les CGV si besoin.

## Ce qu'on ne promet jamais

- **Que Sofia est humaine.** Elle se présente toujours comme une IA.
- **Un avis médical ou juridique.** Elle passe la main à l'équipe.
- **Un prix, un horaire ou une remise** absents de ce que le client a fourni.
- **Le téléphone** : il est annoncé « bientôt », Sofia répond par écrit seulement.
- **Une réservation écrite directement dans Planity, Fresha ou Doctolib** : elle envoie le lien de réservation. Elle peut lire les heures prises d'un agenda qui fournit un lien, ce qui n'est pas confirmé pour Planity (`sofia-app/docs/AGENDA-ANALYTICS.md`).
- **Un résultat, un avis ou un client inventé.** Un chiffre publié a une source, un exemple est annoncé comme un exemple.

## Le ton

On parle au dirigeant, pas à l'informaticien : ce qu'il gagne, avant comment ça marche. Vouvoiement en français. Aucun mot technique sans son explication. Le portugais est celui du Portugal, écrit pour lui-même et non traduit mot à mot.
