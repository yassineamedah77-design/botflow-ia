@AGENTS.md

# BotFlow IA

Trois applications indépendantes, chacune avec ses dépendances et son déploiement Vercel :

| Dossier | Quoi | En ligne |
|---|---|---|
| racine (`src/`, `public/`) | site vitrine FR, PT, EN | www.botflow-ia.fr |
| `sofia-app/` | SOFIA, l'application vendue aux clients | sofia.botflow-ia.fr |
| `agentic-academy/` | page de vente Academy, HTML statique et `api/lead.js` | academy.botflow-ia.fr |

`sofia/` est l'ancien prototype n8n, gardé pour mémoire.

**Ce dépôt est public.** Jamais de liste de prospects, de donnée client, de clé ni de faille détaillée ici : la prospection vit dans le dépôt privé `automat-ia`.

## Avant de décider

`docs/PRODUCT.md` dit à qui on vend et ce qu'on ne promet pas, `docs/DESIGN.md` à quoi ça ressemble, `docs/SECURITY.md` ce qu'on protège. Pour SOFIA, `sofia-app/docs/` fait foi.

## Façon de travailler

- Yassine donne l'objectif. Choisis le chemin, et ne pose une question que si la réponse change le résultat.
- Rien n'est « fait » sans preuve : lance le skill `verify` et montre sa sortie, captures comprises pour ce qui se voit.
- Avant de sortir une PR du brouillon : `/code-review medium`, puis corrige ce qui est confirmé.
- Une optimisation part d'un chiffre mesuré et d'une cible, et finit par la même mesure.
- Yassine valide toujours ce qui ne se rattrape pas : fusion vers `main` (elle déploie), envoi à un client, dépense, suppression de données.
- La même erreur corrigée deux fois mérite une ligne ici. Une ligne devenue inutile se supprime.
