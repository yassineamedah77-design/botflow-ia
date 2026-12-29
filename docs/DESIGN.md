# Design du site vitrine

SOFIA a sa propre charte, claire et différente : `sofia-app/docs/DESIGN.md`. Ne mélange pas les deux.

## Deux habillages en ligne

**La page d'accueil et les pages « agent IA » et « assistant IA »** portent la charte actuelle (`src/components/employes/`, classes préfixées `.em-`). Toute nouvelle page part de celle-ci.

**Le blog, le calculateur, les pages légales et les autres services** portent l'ancienne, sombre et verte (`src/components/site/Shell.tsx`). On la répare, on ne l'étend pas.

## La charte actuelle

L'idée : du noir et du blanc froid qui alternent, un seul rose vif pour agir, et des faisceaux de lumière pour la couleur. Les valeurs vivent dans `src/components/employes/employes.css`.

| Rôle | Valeur | Règle |
|---|---|---|
| Section sombre | `#000`, texte `#F4F4F8` | `.em-dark` |
| Section claire | `#F3F3F8`, texte `#08080B` | `.em-light` |
| Action | `#FF4D8D` | le bouton principal, et presque rien d'autre |
| Mot en lumière | dégradé rose vers orange | un par titre au plus |

Geist porte tout le texte, avec des titres grands, légers et serrés. Geist Mono en capitales sert aux boutons et au menu. Instrument Serif en italique est réservé au mot mis en lumière.

## Les règles qui ne bougent pas

- Une action principale par écran : demander l'audit gratuit.
- Le téléphone d'abord : rien de coupé ni d'illisible à 390 px, et des zones tactiles d'au moins 44 px.
- Le mouvement explique ou récompense, il ne bloque jamais la lecture. Il s'arrête si la personne a demandé moins d'animations (`prefers-reduced-motion`).
- Tout s'utilise au clavier, avec un contour visible.
- On montre le produit réel : une vraie conversation vaut mieux qu'une illustration abstraite.
- Un changement visible se juge sur capture, mobile et ordinateur, pas sur le code.
