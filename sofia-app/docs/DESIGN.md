# Design de SOFIA

La charte de la plateforme : ce qu'on voit, et pourquoi. Les valeurs vivent dans `src/app/globals.css`, la page `/design-system` les montre (en développement, ou avec `SHOW_DESIGN_SYSTEM`).

## L'idée

De l'encre sur du papier blanc, posé sur un fond porcelaine. Deux couleurs seulement ont le droit de parler, et chacune a un seul métier.

Le **corail** est SOFIA : son logo, son statut, ce qu'elle a rapporté, le contour de l'élément actif au clavier. S'il apparaît, il est question d'elle.

Le **bordeaux** est la surface forte. Il porte le chiffre ou la phrase qui compte : le CA récupéré, les clientes à relancer, la part des messages reçus hors horaires, le panneau de connexion. Une seule fois par écran. S'il y en a deux, il n'y en a plus aucune.

Tout le reste est calme : du blanc, des filets fins, de l'encre.

## Les couleurs

| Nom | Jeton | Valeur | Rôle |
|---|---|---|---|
| Encre | `--foreground` | `#171415` | Texte, actions principales |
| Papier | `--background`, `--card` | `#ffffff` | La page et ses cartes |
| Porcelaine | `--canvas` | `#f4f3f1` | Autour de la page, menu |
| Filet | `--border` | `#e8e5e2` | Séparateurs, contours de cartes |
| Gris | `--muted-foreground` | `#6b6568` | Texte secondaire (5,1:1 sur porcelaine) |
| Corail | `--sofia` | `#e0552b` | SOFIA : marque, statut, focus |
| Corail profond | `--sofia-strong` | `#a83a17` | Petits textes, pastilles, boutons SOFIA |
| Bordeaux | `--wine` | `#43121f` | La surface forte |
| Corail clair | `--wine-accent` | `#ff9b75` | Accent sur bordeaux (7,6:1) |

Le corail n'atteint que 3,8:1 avec le blanc : jamais de petit texte blanc dessus, ni de petit texte corail sur blanc. Le corail profond est là pour ça. Les couleurs des graphiques ont leurs propres règles, dans `docs/DATAVIZ.md`.

## La typographie

Geist partout, la police de botflow-ia.fr. La hiérarchie vient de la taille et de la graisse, jamais des capitales : aucune étiquette n'est écrite en majuscules espacées. Les grands chiffres sont serrés (`-0.035em`) et en chiffres proportionnels ; dans les tableaux et les listes, ils sont alignés (`tabular-nums`).

## La mise en page

Sur ordinateur, le menu fait partie du fond porcelaine et la page est une feuille blanche posée dessus. Sur téléphone, la feuille prend tout l'écran. Le contenu ne dépasse pas 72 rem.

Les cartes sont à plat, sur un filet. L'ombre est réservée à ce qui flotte vraiment : menus, fenêtres, info-bulles. Les indicateurs qui se lisent ensemble partagent un seul cadre (`KpiLedger`, `KpiStrip`) au lieu d'une carte chacun.

Une page qui gère son propre défilement, comme l'inbox, porte `data-fullbleed`.

## Le mouvement

Un mouvement répond à une question : qu'est-ce qui a changé, où regarder ? Le reste est immobile. Tout s'arrête avec le réglage « réduire les animations » du système.

Trois composants viennent de [Magic UI](https://magicui.design) (licence MIT), copiés dans `src/components/magicui/` :

- `animated-beam` relie les canaux à SOFIA puis aux résultats, sur l'écran de connexion (`FlowDiagram`).
- `animated-circular-progress-bar` montre l'avancement de la mise en route.
- `border-beam` fait courir une lumière autour de la console « Tester SOFIA » pendant qu'elle écrit, et seulement à ce moment.

## Les mots

Phrases courtes, casse normale, verbe d'action sur les boutons (« Nouveau contact », pas « Valider »). Un même geste garde le même nom d'un bout à l'autre du parcours. Un écran vide dit quoi faire ensuite.
