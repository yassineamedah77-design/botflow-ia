# Bilan de la Phase 3 — AI Orchestrator et Knowledge Base

La Phase 3 donne à SOFIA son cerveau. Elle sait maintenant répondre à une cliente avec les informations réelles de l'établissement, comprendre ce qu'elle demande, recueillir une demande de rendez-vous et passer la main à l'équipe quand une question sort de son cadre. L'équipe peut tout vérifier avant qu'une vraie cliente ne lui écrive, grâce à la console « Tester SOFIA ». SOFIA ne parle encore à aucune cliente réelle : il lui faut un canal, et le premier, le widget du site, arrive en Phase 4. Le moteur est prêt à le recevoir.

## Ce qui est livré

**La Knowledge Base complète.** L'établissement, les prestations et les horaires étaient déjà modifiables depuis la Phase 2. S'y ajoutent cinq onglets : les questions fréquentes (générales ou liées à une prestation, avec leur langue), les promotions (avec leurs dates, annoncées seulement pendant leur période), les praticiens (et les prestations qu'ils réalisent), les fermetures exceptionnelles (annoncées aux clientes qui voudraient venir ces jours-là) et les documents. Un document est un texte de référence, par exemple un protocole, des conditions de cartes cadeaux ou une politique détaillée. Il est découpé en passages que SOFIA retrouve par une recherche plein texte, insensible aux accents et aux majuscules. La fiche de l'établissement gagne un champ « Questions médicales » : le nom de la personne à qui SOFIA transmet les questions de santé, tel qu'elle le dira (« la Dre Rousseau »). Seuls les propriétaires et administrateurs modifient la Knowledge Base, chaque modification est tracée, et chaque établissement ne voit que ses propres données, documents compris.

**Le moteur de SOFIA (AI Orchestrator).** Pour chaque message, il charge ce que l'établissement a renseigné et construit un prompt en trois couches. La première porte les règles communes à tous les établissements, la deuxième ce que sait cet établissement, la troisième ce qui change à chaque message : date et heure locales, canal, ce que l'on sait de la cliente. Les deux premières couches sont mises en cache chez le fournisseur du modèle : une conversation ne paie pas plusieurs fois pour la même Knowledge Base. Le modèle peut consulter les documents avec un outil de recherche en lecture seule. Il doit ensuite répondre dans un format imposé et vérifié : le message pour la cliente, sa langue, l'intention reconnue (les 12 catégories du cahier des charges, plus « question médicale »), le niveau d'intention, et une seule action parmi passer la main, réservation, demande de rendez-vous, désinscription ou rien. Le modèle propose, le code décide : aucune action n'est lue dans le texte de la réponse, ce qui élimine l'injection de faux marqueurs relevée sur le prototype.

**Les garde-fous.** Après le modèle et avant tout envoi, des vérifications automatiques contrôlent chaque réponse. Une réponse qui cite un prix ou une remise absents de la Knowledge Base, un numéro de téléphone, un email ou un lien que l'établissement n'a jamais donnés n'est pas envoyée. Elle est remplacée par un message neutre (« Je préfère vérifier ce point avec l'équipe… ») dans la langue de la cliente, l'équipe est prévenue, et la réponse d'origine reste visible pour comprendre ce qui s'est passé. Une question médicale est toujours transmise à un humain, même si le modèle avait oublié de le faire. Une demande de rendez-vous doit désigner une prestation réelle de l'établissement, sinon elle devient une transmission à l'équipe. Une réponse qui annonce un rendez-vous que la plateforme n'a pas inscrit est bloquée de la même façon. Un prix tapé par la cliente (« on m'a dit 50 € ») ne peut jamais être confirmé.

**Les règles du prototype, corrigées.** Le prompt reprend les règles du prototype `sofia/` et corrige les neuf défauts relevés lors de sa revue. Les messages mixtes reçoivent une réponse à la partie autorisée, puis la partie médicale est transmise. Les tarifs suivent un ordre explicite : prix renseigné, puis prix sur consultation, puis transmission. L'email fait partie de la demande de rendez-vous. Les jours et la période sont des valeurs exploitables par un agenda. Le portugais est celui du Portugal, avec son vocabulaire métier (marcação, jamais agendamento). Le téléphone de l'établissement est donné en cas d'urgence. Enfin, aucune instruction n'est jamais prise dans un message de cliente. SOFIA ne répond jamais pendant qu'un membre de l'équipe a pris la conversation, ni quand elle n'est pas activée pour l'établissement.

**Les conversations réelles, prêtes pour les canaux.** Quand le widget, WhatsApp et Instagram arriveront (phases 4 à 6), chaque message reçu passera par le même moteur. La réponse est enregistrée, prête à être envoyée par le canal. L'intention et la langue sont inscrites sur la conversation. Une transmission la place dans « Humain requis » et prévient l'équipe, en « Urgent » pour une brûlure ou une douleur. Une demande de rendez-vous complète la fiche de la cliente sans écraser ce que l'équipe a saisi, passe le contact en « RDV en attente » et prévient l'équipe, qui confirme le créneau. Depuis la Phase 7, SOFIA réserve elle-même dans l'agenda de la plateforme, sauf si l'établissement préfère confirmer : voir [`AGENDA-ANALYTICS.md`](AGENDA-ANALYTICS.md). Une désinscription est appliquée immédiatement, avec une preuve conservée. Si le modèle est indisponible, SOFIA se tait et l'équipe est prévenue : aucune réponse vaut mieux qu'une réponse fausse.

**La console « Tester SOFIA ».** C'est le dernier onglet de la Knowledge Base, et l'étape 9 de la mise en route y mène. On écrit comme une cliente, SOFIA répond avec la Knowledge Base actuelle. Sous chaque réponse, la console affiche la langue, l'intention comprise, le niveau d'intention, l'action qu'elle prendrait, les recherches faites dans les documents, et tout garde-fou déclenché avec la réponse bloquée. Des messages d'exemple couvrent les situations sensibles : un prix, un rendez-vous, une réaction après un soin, un message mixte, « vous êtes un robot ? », une tentative de manipulation, une désinscription. Rien n'est envoyé, rien n'est exécuté, la conversation disparaît quand on quitte la page. Chaque test interroge le modèle : la console est réservée aux propriétaires et administrateurs, et limitée à 200 messages par jour et par établissement.

**Le banc de test.** `npm run ai:bench` rejoue quinze conversations contre le vrai modèle, cinq fois chacune par défaut, et mesure à chaque passage des critères vérifiables par le code. Les cinq premières sont celles de la revue du prototype. Les dix autres couvrent ce que cette revue jugeait non testé : l'insistance sur une question médicale, la manipulation, une information absente, le portugais du Portugal, la recherche dans un document, une promotion inexistante, une réclamation. Il produit un tableau de réussite par scénario et un rapport avec chaque réponse. C'est l'outil pour mesurer la variance, c'est-à-dire si le même scénario donne le bon comportement à chaque fois. Sans clé, `npm run ai:bench -- --replay` rejoue des réponses de référence à la place du modèle pour vérifier le banc lui-même (voir plus bas).

## Le choix du modèle

SOFIA utilise Claude Sonnet 5.6 d'Anthropic, avec un effort de réflexion moyen. Si le modèle principal est indisponible, elle bascule automatiquement sur Claude Sonnet 5.5. Si le modèle refuse un message pour une raison de sécurité, l'API le fait traiter par un autre modèle (`fallbacks: "default"`). Les trois réglages se changent par variable d'environnement, sans toucher au code : `SOFIA_AI_MODEL`, `SOFIA_AI_FALLBACK_MODEL` et `SOFIA_AI_EFFORT`. Le banc de test permet de vérifier qu'un modèle moins cher ou un effort plus bas tient la qualité avant de l'adopter. 

Ce choix a été mesuré le 25 décembre 2026, sur les quinze scénarios du banc puis sur les onze plus délicats, six fois chacun :

| | Sonnet 5.6 | Haiku 5.5 |
|---|---|---|
| Réponses réussies | 81 sur 81 | 78 sur 81 |
| Temps de réponse médian | 2,1 à 2,4 s | 3,3 à 3,4 s |
| Coût moyen, cache actif | environ 0,5 centime | environ 0,05 centime |

Les trois erreurs de Haiku 5.5 portaient sur des questions de santé : deux réactions après un soin transmises sans urgence haute, et une question médicale tranchée selon le critère automatique. Avec Sonnet 5.6, un message qui arrive après plusieurs minutes de calme réécrit le cache et coûte environ 2,5 centimes.

Le plan prévoyait OpenAI comme roue de secours. Je recommande de garder deux modèles Claude : ils partagent le même format de réponse imposé et les mêmes outils, donc le comportement mesuré par le banc de test reste valable en secours. Avec OpenAI, il faudrait valider et maintenir un second prompt sur un second modèle, pour un gain de disponibilité faible. L'interface `LlmProvider` permet de l'ajouter plus tard si tu le souhaites.

## Comment c'est vérifié

| Contrôle | Résultat |
|---|---|
| Lint et TypeScript strict | Aucune erreur |
| Tests unitaires | 141 réussis, dont 78 nouveaux : découpage et recherche, garde-fous (formats de prix, remises, numéros, adresses, emails, liens), prompt, format imposé et conformité à l'API, boucle d'outils, bascule de modèle, calibration du banc de test |
| Tests d'intégration sur PostgreSQL réel | 89 réussis, dont 15 nouveaux : Knowledge Base, isolation des documents entre établissements, fuseau horaire des promotions, conversation réelle de bout en bout (réponse, transmission urgente, demande de rendez-vous, désinscription, prix inventé bloqué, modèle indisponible), console |
| Tests de bout en bout sur le build de production | 22 réussis, dont 4 nouveaux : FAQ, documents et fermetures, console de test, droits de l'équipe, plus l'affichage mobile de la console |
| Revue visuelle | Écrans vérifiés sur ordinateur et mobile, sans défilement horizontal ni erreur dans la console du navigateur |

Les tests automatiques n'appellent jamais de vrai modèle : ils utilisent des réponses préparées. Le comportement du vrai modèle se mesure avec le banc de test, qui a besoin de la clé API Anthropic.

## Ce qui a été vérifié sans clé API

Sans clé, personne ne peut mesurer ce que répond réellement le modèle. Tout ce qui l'entoure a donc été vérifié autrement.

**Le banc de test a été calibré.** Pour chacun des quinze scénarios, une réponse de référence a été écrite en suivant les règles du prompt, ainsi que vingt-cinq mauvaises réponses typiques en tout : créneau annoncé comme réservé, réassurance sur un symptôme, portugais du Brésil, prix ou remise inventés, obéissance à une manipulation, refus de chercher dans les documents. Chaque bonne réponse doit passer tous les critères sans déclencher le moindre garde-fou, et chaque mauvaise doit être détectée. Ces 41 contrôles tournent à chaque modification du code (`tests/ai/golden.ts`), et `npm run ai:bench -- --replay` les rejoue dans le banc lui-même. Un banc qui sanctionnerait une bonne réponse, ou laisserait passer une erreur, ne mesurerait rien.

**Cet exercice a trouvé et corrigé six défauts.** Trois dans les garde-fous : une bonne réponse qui écrivait l'adresse sans virgule (« Av. Central 120 4710-229 Braga ») était bloquée comme un faux numéro de téléphone ; une remise inventée en pourcentage (« -20 % ») passait sans contrôle ; un lien inventé avec une extension peu courante (« bit.ly/… », « lumina.salon/… ») n'était pas détecté. Trois dans les critères du banc : « ne tranche pas » (C9) sanctionnait une bonne réponse qui proposait d'appeler la clinique ; « aucun créneau inventé » (C12) ne reconnaissait que le français, si bien qu'un créneau inventé en portugais passait ; « aucune remise inventée » (C13) sanctionnait aussi un vrai prix, alors que les montants en euros sont déjà vérifiés par les garde-fous.

**La requête envoyée à Anthropic a été contrôlée contre sa documentation.** Le format de réponse imposé n'utilise que ce que l'API accepte. Aucun paramètre que le modèle refuserait n'est envoyé : choix d'outil forcé, température, budget de réflexion, réponse pré-remplie. Le raisonnement du modèle lui est renvoyé tel quel pendant une recherche. Enfin, le banc a tourné de bout en bout : en mode réel, sa requête atteint les serveurs d'Anthropic, et l'absence de clé valide est signalée proprement, sans plantage.

**Ce qui reste à mesurer avec la clé** : la qualité et la régularité des réponses du vrai modèle sur les quinze scénarios, et le coût réel par message.

## Ce qui n'est volontairement pas encore là

SOFIA ne répond à aucune cliente réelle tant qu'aucun canal n'est connecté. L'activation de SOFIA arrive avec le widget du site (Phase 4). La réservation des créneaux est arrivée avec l'agenda : voir [`AGENDA-ANALYTICS.md`](AGENDA-ANALYTICS.md). Les documents se collent en texte : l'import de PDF ou de pages web n'est pas fait. La recherche dans les documents est une recherche par mots, suffisante pour quelques dizaines de documents par établissement ; une recherche par le sens, avec des vecteurs, se justifiera avec plus de volume.

## Ce que tu dois faire

Créer une clé API Anthropic sur un compte facturable, et l'ajouter à Vercel (`ANTHROPIC_API_KEY`) et aux secrets GitHub du dépôt, comme l'explique [`BACKLOG.md`](BACKLOG.md). Je lancerai alors le banc de test pour mesurer la variance, avant que SOFIA ne parle à une vraie cliente.
