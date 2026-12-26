# Agenda, Analytics et animations

Bilan de l'étape qui remplace les deux pages « bientôt disponibles » Rendez-vous et Analytics.

## Rendez-vous

La page montre la semaine de l'établissement, en grille sur ordinateur et en liste par jour sur téléphone. L'équipe crée un rendez-vous depuis l'agenda, une fiche contact ou une conversation. Seuls les créneaux libres sont proposés : horaires d'ouverture, fermetures exceptionnelles, durée du soin, praticiennes qui le réalisent et rendez-vous existants. Une nouvelle réservation vérifie tout une seconde fois, une à la fois par établissement, donc deux personnes ne peuvent pas prendre le même créneau au même instant.

Sans praticienne enregistrée, l'établissement prend un rendez-vous à la fois. Avec des praticiennes, « Première personne libre » en attribue une.

Un rendez-vous se confirme, se déplace ou s'annule. Une fois l'heure passée, l'équipe indique si la cliente est venue : c'est ce qui fait compter le montant. Un bandeau rappelle les rendez-vous passés à clôturer.

**SOFIA réserve elle-même.** Quand une cliente demande un rendez-vous, SOFIA regarde les créneaux libres de cet agenda (horaires, fermetures, praticiennes, rendez-vous déjà pris), en propose, demande un prénom et un moyen de la joindre, puis inscrit le rendez-vous. Personne n'a à confirmer : l'équipe reçoit une notification, et la cliente la confirmation par email si l'automatisation est activée. Le rendez-vous et la phrase « C'est réservé » sont écrits ensemble : l'un n'existe jamais sans l'autre, et deux clientes ne peuvent pas obtenir la même heure. Si le créneau vient d'être pris, SOFIA le dit et propose les heures libres les plus proches.

SOFIA laisse la main à l'équipe dans cinq cas : la prestation demande une consultation préalable, une question de santé de la conversation attend sa réponse, la cliente a déjà trois rendez-vous à venir, l'établissement a dépassé 60 réservations par SOFIA dans la journée, ou la cliente veut déplacer ou annuler. Elle ne propose rien à moins de 2 heures ni à plus de 90 jours.

**Le réglage.** Réglages, puis SOFIA, « Qui prend les rendez-vous ? » : « SOFIA réserve elle-même » (par défaut) ou « Votre équipe confirme ». Le second choix convient tant que l'établissement note aussi des rendez-vous dans un autre agenda, que SOFIA ne voit pas.

**Ce qui est attribué à SOFIA.** Un rendez-vous qu'elle inscrit compte comme obtenu grâce à elle. Il en va de même quand elle a recueilli une demande dans les 14 jours précédents et que l'équipe fixe l'horaire, le rendez-vous compte comme obtenu grâce à elle. Le montant reste « en attente » jusqu'à la venue de la cliente. Un rendez-vous pris par l'équipe sans demande recueillie par SOFIA ne lui est jamais attribué.

**Limites.** La cliente reçoit une confirmation par email si l'automatisation est activée, voir [`AUTOMATISATIONS.md`](AUTOMATISATIONS.md). Google Calendar, Calendly, Planity et les autres agendas ne sont pas reliés : SOFIA ne voit que l'agenda de la page Rendez-vous. Elle ne déplace et n'annule rien elle-même.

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
