---
name: verify
description: Prouve qu'un changement de SOFIA (sofia-app/) marche, avec une vraie base PostgreSQL et un vrai navigateur, avant un commit, une PR ou un « c'est fait ».
---

# Vérifier SOFIA

Tout se lance depuis `sofia-app/`. La référence reste `.github/workflows/sofia-ci.yml` : si une commande diffère, c'est elle qui a raison.

## Préparer, une fois par session

```bash
npm ci
service postgresql start
su postgres -c "psql -qc \"alter user postgres password 'postgres'\""
export DATABASE_ADMIN_URL=postgres://postgres:postgres@localhost:5432/postgres
export DATABASE_URL=postgres://sofia:sofia@localhost:5432/sofia_dev
npm run db:setup -- --with-test
```

Ce sont les accès jetables de la base locale, les mêmes qu'en CI. Ne vise jamais la base de production.

## Vérifier

Ces quatre-là sont indépendantes, lance-les en même temps :

```bash
npm run lint
npm run typecheck
npm run test:unit
npm run test:integration
```

Puis, dans l'ordre :

```bash
npm run build
E2E_SKIP_BUILD=1 npm run test:e2e -- --trace off
```

Dans une session cloud, Playwright ne peut pas télécharger son navigateur : ajoute `E2E_CHROMIUM_PATH=/opt/pw-browsers/chromium` devant la commande e2e.

## Selon ce qui change

- Une table ou une migration : le test d'intégration qui vérifie l'isolation entre établissements doit passer, jamais être contourné (`docs/ARCHITECTURE.md`, partie 4).
- Le prompt, les outils ou les garde-fous de l'IA : `npm run ai:bench -- --replay` ne coûte rien, mais rejoue des réponses toutes faites : il contrôle le banc, pas le prompt. Seul le banc complet prouve qu'un prompt marche. Il appelle le vrai modèle et se paie : demande d'abord, et tant qu'il n'a pas tourné, dis que le changement n'est pas vérifié.
- Un écran : capture à 390 px et 1440 px, en clair et en sombre, comparée à `docs/DESIGN.md`.

## Rendre compte

Donne le nombre de tests passés par suite. Un échec se montre avec sa sortie. Ce qui n'a pas été lancé se dit, avec la raison.
