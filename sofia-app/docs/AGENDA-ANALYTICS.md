# Agenda, Analytics et animations

Bilan de l'étape qui remplace les deux pages « bientôt disponibles » Rendez-vous et Analytics.

## Rendez-vous

La page montre la semaine de l'établissement, en grille sur ordinateur et en liste par jour sur téléphone. L'équipe crée un rendez-vous depuis l'agenda, une fiche contact ou une conversation. Seuls les créneaux libres sont proposés : horaires d'ouverture, fermetures exceptionnelles, durée du soin, praticiennes qui le réalisent et rendez-vous existants. Une nouvelle réservation vérifie tout une seconde fois, une à la fois par établissement, donc deux personnes ne peuvent pas prendre le même créneau au même instant.

Sans praticienne enregistrée, l'établissement prend un rendez-vous à la fois. Avec des praticiennes, « Première personne libre » en attribue une.

Un rendez-vous se confirme, se déplace ou s'annule. Une fois l'heure passée, l'équipe indique si la cliente est venue : c'est ce qui fait compter le montant. Un bandeau rappelle les rendez-vous passés à clôturer.

**SOFIA réserve elle-même.** Quand une cliente demande un rendez-vous, SOFIA regarde les créneaux libres de cet agenda (horaires, fermetures, praticiennes, rendez-vous déjà pris), en propose, demande un prénom et un moyen de la joindre, puis inscrit le rendez-vous. Personne n'a à confirmer : l'équipe reçoit une notification, et la cliente la confirmation par email si l'automatisation est activée. Le rendez-vous et la phrase « C'est réservé » sont écrits ensemble : l'un n'existe jamais sans l'autre, et deux clientes ne peuvent pas obtenir la même heure. Si le créneau vient d'être pris, SOFIA le dit et propose les heures libres les plus proches.

SOFIA laisse la main à l'équipe dans six cas : un agenda relié ne répond pas, la prestation demande une consultation préalable, une question de santé de la conversation attend sa réponse, la cliente a déjà trois rendez-vous à venir, l'établissement a dépassé 60 réservations par SOFIA dans la journée, ou la cliente veut déplacer ou annuler. Elle ne propose rien à moins de 2 heures ni à plus de 90 jours.

**Le réglage.** Réglages, puis SOFIA, « Qui prend les rendez-vous ? » : « SOFIA réserve elle-même » (par défaut) ou « Votre équipe confirme ». Le second choix convient quand l'établissement note aussi des rendez-vous dans un agenda qui ne donne pas de lien.

**Ce qui est attribué à SOFIA.** Un rendez-vous qu'elle inscrit compte comme obtenu grâce à elle. Il en va de même quand elle a recueilli une demande dans les 14 jours précédents et que l'équipe fixe l'horaire. Le montant reste « en attente » jusqu'à la venue de la cliente. Un rendez-vous pris par l'équipe sans demande recueillie par SOFIA ne lui est jamais attribué.

**Limites.** La cliente reçoit une confirmation par email si l'automatisation est activée, voir [`AUTOMATISATIONS.md`](AUTOMATISATIONS.md). SOFIA ne déplace et n'annule rien elle-même. Les limites des agendas reliés sont détaillées ci-dessous.

## Les autres agendas

Chaque institut garde le sien : Google, Outlook, Apple, Fresha, Treatwell, Planity ou un autre. Tout se règle dans Réglages, puis Agendas, et dans l'étape « Agenda » de la mise en route.

**SOFIA lit l'agenda.** Presque tous les agendas savent donner un « lien iCal » : une adresse secrète qui permet de les lire, sans les modifier. La page montre les étapes à suivre pour chaque logiciel. L'agenda est lu une première fois avant d'être enregistré : un lien qui ne marche pas est refusé tout de suite, avec la raison. On peut relier jusqu'à 12 agendas, chacun à une praticienne ou à toute l'équipe.

| Agenda | Donne un lien | À savoir |
|---|---|---|
| Google, Outlook, Apple | Oui | Un compte professionnel peut le bloquer : c'est l'administrateur du compte qui l'autorise |
| Fresha | Oui | Fresha annonce jusqu'à 15 minutes pour se mettre à jour, dans chaque sens. Il se relie deux fois : une fois pour exporter (SOFIA le lit), une fois pour importer (il lit SOFIA) |
| Treatwell | À demander | Treatwell sait recevoir un lien ; l'inverse n'est pas confirmé dans son aide |
| Planity | À demander | Aucun lien public trouvé. Sans lien, choisir « Votre équipe confirme » |

**Quand l'agenda est lu.** Jamais en arrière-plan : avant de proposer une heure (si la dernière lecture a plus de 2 minutes), puis juste avant de réserver (plus de 20 secondes). Un événement marqué « disponible » ou annulé ne bloque rien. Un rendez-vous noté sans heure de fin, ou qui finit à l'heure où il commence, bloque 30 minutes : quelqu'un est attendu à cette heure-là. Dans un agenda d'équipe, un événement prend une personne sans dire laquelle, et une journée entière ferme l'établissement.

**Un agenda illisible n'est jamais pris pour un agenda vide.** S'il ne répond plus depuis 5 minutes, SOFIA ne réserve plus seule : elle transmet les demandes à l'équipe, et les responsables reçoivent une alerte, une par jour au plus. Il en va de même pour un fichier coupé en route ou que SOFIA ne comprend pas entièrement.

**Les rendez-vous repartent vers l'agenda, de deux façons.** Par email : la personne choisie reçoit une invitation à chaque rendez-vous pris, déplacé ou annulé ; elle répond « Oui » et l'heure se bloque dans son agenda. Seuls les membres de l'équipe dont l'adresse est confirmée peuvent être choisis. Par un lien : le logiciel s'abonne aux rendez-vous de SOFIA et les relit à son rythme (15 minutes pour Fresha, parfois plusieurs heures pour Google). Le lien existe pour toute l'équipe et pour chaque praticienne, afin que les rendez-vous de l'une ne bloquent pas les heures de l'autre.

Une invitation acceptée garde son identifiant : relue dans l'agenda relié, elle est reconnue et ne compte pas deux fois. Fresha et Treatwell, eux, renomment ce qu'ils importent : la copie est vue comme une heure prise, à la même heure que le rendez-vous. Rien n'est réservé en double, mais une heure annulée dans SOFIA peut rester fermée jusqu'à leur mise à jour.

**Ce qui est gardé et ce qui sort.** De l'agenda lu, SOFIA ne garde que les heures prises : ni titre, ni nom, ni note. L'adresse est chiffrée et n'est jamais réaffichée, seulement son site (« calendar.google.com »). L'invitation contient le nom, le téléphone et la prestation ; le lien, seulement le prénom, l'initiale et la prestation. Les notes du rendez-vous, qui peuvent parler de santé, ne sortent jamais.

**Protection.** L'adresse est tapée par un utilisateur et ouverte par notre serveur : elle doit être en `https`, sur un site public. Une adresse de réseau interne est refusée, y compris derrière une redirection ou un nom de domaine qui y mène.

**Limites.** Entre deux lectures, une cliente peut prendre la même heure sur Fresha et auprès de SOFIA : c'est rare, et l'équipe le voit dans l'agenda. Dans l'agenda du gérant, l'heure n'est ferme qu'une fois l'invitation acceptée, selon ses réglages. Déplacer un rendez-vous de SOFIA depuis Google ne le déplace pas dans SOFIA : il faut le faire dans SOFIA. Dans la démo, la page montre les étapes et ne relie rien.

**Où arrivent les réponses.** Un « Oui » à une invitation part vers `contact.botflow@gmail.com`. Pour une autre boîte, ajouter `CALENDAR_REPLY_TO` sur Vercel, voir [`VERCEL.md`](VERCEL.md).

**Dans le code.** `src/server/calendars` : `fetch.ts` (ouvre l'adresse), `ics.ts` (comprend le fichier), `sync.ts` (quand relire, que faire en panne), `write.ts` et `outgoing.ts` (lien et invitations). Les étapes par logiciel sont dans `src/lib/calendars.ts`.

## Analytics

Périodes de 30 jours, 90 jours, 12 mois ou dates libres (deux ans au plus), comparées à la même durée juste avant. Chiffre d'affaires par prestation et par praticienne, origine des nouveaux contacts, heures auxquelles les clientes écrivent et part des messages reçus quand l'établissement est fermé. L'export s'ouvre dans Excel et ne contient aucune donnée personnelle.

## Quand l'IA est indisponible

Crédit épuisé, clé refusée ou panne inattendue : l'équipe est prévenue, la conversation passe dans « demande humaine », et le widget cesse d'afficher que SOFIA écrit. Avant, la visiteuse attendait sans que personne ne le sache.

## Saisie dans le widget

À l'ouverture de la fenêtre, le curseur était parfois placé trop tôt : la visiteuse tapait et rien ne s'écrivait tant qu'elle ne cliquait pas dans le champ. Le curseur attend maintenant que la fenêtre soit prête (50 ouvertures sur 50 vérifiées, contre 11 sur 20 avant).

## Langues

Une phrase ne mélange plus deux langues : les exemples de la console de test sont écrits en entier dans chaque langue, et les conversations de démonstration en portugais et en anglais traduisent le nom du soin. Un test relit toutes ces conversations. Les démos créées avant cette version gardent leurs anciens textes ; une copie de visiteur est effacée après 24 heures.

## Animations

Tout est en CSS (`src/app/globals.css`, classes `motion-*`), sans bibliothèque ajoutée : conversation qui se joue message par message sur la page de connexion et les pages de démo, chiffres et barres qui apparaissent dans le tableau de bord, cartes qui montent au défilement. Le contenu est lisible sans elles, et le réglage « réduire les animations » de l'appareil les coupe.
