# Les emails automatiques

SOFIA écrit aux clientes de l'établissement, en son nom et dans leur langue (français, portugais du Portugal ou anglais). Tout se règle dans la page Automatisations ; rien n'est activé par défaut pour un vrai établissement.

| Message | Quand | À qui |
|---|---|---|
| Confirmation | Dès qu'un rendez-vous est pris, déplacé ou annulé | Toute cliente avec une adresse email |
| Rappel | 2 jours, 24 h ou 3 h avant la visite | Toute cliente avec une adresse email |
| Relance après absence | 1 h puis 24 h après l'absence notée | Sauf refus ou désinscription |
| Relance d'une demande | 2 h, 24 h puis 3 jours après le dernier message sans réponse | Avec accord, ou cliente existante |
| Campagne de réactivation | Lancée à la main depuis Réactivation | Clientes inactives avec accord ; sans accord renseigné, seulement si la case est cochée |

Le bouton « Relancer » de l'inbox envoie une relance tout de suite, une fois par jour et par personne au plus.

## Ce qui protège les clientes

Les relances et campagnes partent entre 9 h et 20 h, heure de l'établissement, avec un lien de désinscription qui prend effet immédiatement. L'objet d'un email ne nomme jamais le soin. Personne ne reçoit deux campagnes en 30 jours, une campagne s'arrête à 500 personnes, et la plateforme entière à 200 relances et offres par jour, pour garder de la place aux confirmations et aux mots de passe dans le quota de Brevo. Activer un réglage ne déclenche jamais de message sur le passé.

## Ce qui déclenche les envois

Un rendez-vous pris ou modifié envoie son email aussitôt. Le reste part quand l'application est utilisée (équipe connectée, visiteur sur le widget), et une tâche planifiée passe une fois par jour, ce que permet le plan gratuit de Vercel. **Conséquence :** un rappel « 3 h avant » peut être en retard si personne n'utilise SOFIA à ce moment-là. Avec le plan Pro, remplace l'horaire de `vercel.json` par `*/5 * * * *` et tout part à l'heure. La tâche exige la variable `CRON_SECRET` (voir [`VERCEL.md`](VERCEL.md)).

## Dans la démo

Les automatisations sont activées et suivent le même chemin, mais aucun email ne part : les clientes sont fictives. L'envoi apparaît dans « Derniers messages » et dans la conversation.

## Dans le code

`src/lib/automations.ts` contient les règles, `src/server/automations/` le moteur, les textes et la désinscription. Chaque message a une clé unique en base : deux passages simultanés n'envoient jamais deux fois. Un envoi raté est retenté deux fois ; un envoi interrompu est clos, jamais répété.
