---
name: verify
description: Prouve de bout en bout qu'un changement marche avant un commit, une PR ou un « c'est fait ». À utiliser pour le site vitrine (src/, public/) et pour agentic-academy/ ; pour sofia-app/, suivre sofia-app/.claude/skills/verify.
---

# Vérifier un changement

Regarde ce qui a changé (`git status --short`, et `git diff --stat origin/main...` pour toute la branche), puis lance les blocs concernés. Lance en même temps les commandes indépendantes. Si `node_modules/` manque : `npm ci`.

## Site vitrine : `src/`, `public/`, fichiers de configuration à la racine

```bash
npx tsc --noEmit
npx eslint FICHIERS_MODIFIES
npm run build && node .claude/skills/verify/site-smoke.mjs CHEMIN_DES_CAPTURES
```

`site-smoke.mjs` ouvre chaque page du sitemap en mobile et en ordinateur sur le build de production. Il signale statuts, erreurs JavaScript, h1, texte coupé, liens et ancres morts. Regarde ensuite les captures : lui ne voit pas si c'est laid. Pour une page hors de `/`, `/pt` et `/en`, prends ta propre capture.

`npm run lint` sur tout le dépôt sort 23 erreurs anciennes (relevé du 29/12/2026). N'en ajoute pas, et supprime cette phrase quand il passe.

**N'envoie jamais le formulaire de contact pour tester** : il écrit à la vraie boîte mail, même en local. Le script coupe tout le trafic sortant ; fais pareil dans les tiens.

Un texte ou un prix de la page d'accueil existe en trois langues (`src/lib/employes-copy.ts`) et dans `public/llms.txt`. Une page modifiée change sa date `updated` dans `src/lib/seo-routes.ts`.

## Academy : `agentic-academy/`

```bash
cd agentic-academy && node --test tests/*.test.js
```

Pour un changement visible, ouvre `index.html` et `candidature.html` dans Chromium à 390 px et 1440 px. N'envoie jamais de candidature d'essai sur le site en ligne.

## SOFIA : `sofia-app/`

Lis et applique `sofia-app/.claude/skills/verify/SKILL.md`.

## Rendre compte

Donne la commande et son résultat, pas « ça devrait marcher ». Un échec se montre avec sa sortie. Ce qui n'a pas pu être testé se dit, avec la raison. Un test ne se désactive jamais pour passer au vert.
