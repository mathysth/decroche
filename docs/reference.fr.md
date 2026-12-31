# Référence technique

Le détail de chaque fonction, en français. Pour installer et lancer Décroche, voir le [README](../README.md) ; pour
écrire un module, le [guide des modules](modules/index.md).

## Modèles et fournisseurs

Claude reste le fournisseur par défaut de toutes les tâches. Avec `OPENAI_API_KEY`, **Réglages, Modèles et budget** permet
de choisir, pour chaque tâche (extraction, rédaction, plan, découverte, vérification), Claude ou OpenAI et l'identifiant
du modèle. Les identifiants et prix OpenAI (relevés le 19/12/2026) sont dans
`src/server/services/budget/pricing.ts` ; un modèle inconnu est compté au prix le plus élevé de son fournisseur. Une
recherche garde les modèles choisis à sa création.

Côté OpenAI, l'outil utilise l'API Responses : sorties structurées en schéma JSON strict, et pour la recherche de
prospects l'outil intégré `web_search` (10 $ les 1 000 appels, contenu des recherches facturé en jetons d'entrée)
terminé par un outil fonction strict `submit_*`. Chaque appel est enregistré dans `claude_usage` avec sa colonne
`provider` ; le budget du mois et le plafond d'une recherche comptent les deux fournisseurs.

## Comptes

Chacun se connecte avec son e-mail et son mot de passe (page de connexion de l'outil). Deux rôles :

- **Administrateur** : tout, plus **Réglages, Équipe** (créer un compte avec un mot de passe choisi ou généré et montré
  une seule fois, changer le rôle, désactiver, réinitialiser le mot de passe) et les autres réglages communs. Il voit
  tous les clients, les filtre par **Suivi par** et les confie un par un ou par lot (sélection de la liste).
- **Commercial** : seulement les clients qui lui sont confiés (liste, conversation, appels, textes, envois,
  compteurs) et seulement **ses propres recherches**. Le serveur le vérifie dans chaque route : un client ou une
  recherche d'un autre compte répond 404.

Un client importé, gardé depuis une recherche ou ajouté à la main est confié au compte qui l'a fait. Les recherches
appartiennent à leur créateur (l'admin les voit toutes). Appels, événements, envois acceptés et textes modifiés retiennent
leur auteur ; ce que fait l'outil seul (envoi automatique, relève des boîtes) n'a pas d'auteur. Chaque compte change son
propre mot de passe dans **Mon compte**.

**Premier administrateur.** Au démarrage, si la base n'a aucun compte :

1. `ADMIN_EMAIL` + `ADMIN_PASSWORD` (12 caractères au moins) créent le premier admin ;
2. sinon, en local, la page de connexion propose de créer le premier admin ; en ligne, le serveur refuse de démarrer.

Tout ce qui existait avant les comptes (prospects, appels, journal, validations, recherches) est attribué à ce premier
admin. Une fois des comptes en base, ces secrets sont ignorés (ils peuvent être retirés). Aucun compte par défaut n'est
codé en dur.

**Sécurité.** Mots de passe hachés avec scrypt (N = 2^15, sel propre à chaque compte, comparaison en temps constant).
Session : jeton aléatoire de 32 octets dans un cookie `HttpOnly`, `SameSite=Lax`, `Secure` derrière HTTPS
(`TRUST_PROXY=true` ou production, nom `__Host-decroche_session`) ; seule son empreinte SHA-256 est en base. Elle dure
30 jours et se prolonge à chaque visite (au plus une écriture par heure). Déconnexion, désactivation et nouveau mot de
passe ferment les sessions concernées. Connexion : 10 essais ratés en 15 minutes bloquent l'adresse IP, et 10 l'e-mail
visé ; même réponse et même temps de calcul pour un e-mail inconnu. CSRF : toute requête qui modifie doit porter
l'en-tête `X-Decroche: 1` (impossible depuis un autre site sans autorisation CORS, jamais accordée) et, si le
navigateur l'envoie, un en-tête `Origin` dont l'hôte est dans `ALLOWED_HOSTS`. L'interface (fichiers statiques) est
servie sans session mais n'affiche que la page de connexion ; aucune donnée ne sort de l'API sans compte. Restaurer une
sauvegarde d'avant les comptes recrée le premier admin depuis les secrets ; restaurer ferme les sessions en cours.

## Utilisation

Le menu est fait d'espaces : **Prospection**, **Ventes**, et d'autres quand il y a assez de modules. Chacun garde les pages d'un
sujet : Clients (`/clients`), Agenda (`/agenda`), Trouver (`/find`), Ventes (`/sales`)… **Tout** (`/all`) les a toutes, et
**Réglages** (`/settings`) est à part. Le crayon du menu (`/menu`) sert à créer ses espaces et à y mettre ce qu'on veut.
⌘K cherche partout. Les anciennes adresses (`/prospects`, `/today`, `/outbox`…) mènent au bon endroit (`src/ui/router.ts`).

1. **Ajouter des clients** : une recherche dans Trouver, un fichier CSV ou une liste collée (`/find/import` : colonnes
   nom, site, e-mail, téléphone, ville, notes reconnues seules, séparateur `,` ou `;`), ou « Ajouter un client » en collant
   ce qu'on a, une signature d'e-mail par exemple. Les doublons (même site, e-mail ou téléphone) et les contacts de « Ne
   plus contacter » sont ignorés et listés.
2. **Lire leur site** (tout seul après l'ajout, deux à la fois) : page d'accueil puis jusqu'à 8 pages utiles (tarifs,
   salles, contact, mentions légales…), 40 000 caractères au plus, sans jamais viser une adresse privée.
3. **La fiche** (`/clients/ID/record`) : Claude Haiku extrait type, nom, description, adresse, contacts, SIRET, salles,
   tarifs (TTC affichés, envoyés comme montant voulu par l'établissement), horaires et photos. Rien n'est inventé : ce qui
   manque est listé. Le SIRET est vérifié sur l'API publique Recherche d'entreprises (nom officiel, NAF, actif ou fermé,
   écarts signalés). Tout se corrige à la main, et se remplit à la main si le site est illisible.
4. **La boîte des clients** : une liste (À faire, Appels, E-mails, Nouveaux, Tous, ou tes propres listes) et une conversation par
   client, avec tout ce qui s'est passé, ce qui est prévu et de quoi écrire. La recherche comprend une phrase
   (`src/ui/clients/ask.ts`) : « intéressés avec un site à rappeler », « sans nouvelles depuis 10 jours », « rappeler
   Alma lundi à 10 h ». Les mêmes clients se rangent aussi par étapes (glisser-déposer) ou en tableau.
5. **Appeler** : le bouton vert compose le numéro (`tel:`) et ouvre le suivi de l'appel sous la conversation : issue
   (touches `1` à `5`), note, prochaine date. Pas de réponse : nouvel essai dans 2 jours. Un client peut être intéressé,
   à rappeler **et** attendre un e-mail à la fois. « Enchaîner » passe d'un client au suivant ; chaque geste s'annule.
   **L'agenda** réunit ce qui est à faire aujourd'hui, en retard et les jours suivants : rendez-vous, appels, e-mails. Un
   rendez-vous se rentre à la main (date, lien Google Meet ou adresse, avec qui) ; rien n'est relié à un calendrier
   extérieur. « Lien envoyé » se coche à part de l'étape : intéressé ou non, un client a reçu le lien ou pas, et les deux
   filtres se croisent. Chaque numéro et chaque adresse peut porter le nom de la personne à qui il est.
6. **Écrire** (modèle de la tâche « Rédaction ») : script d'appel avec objections, puis quatre e-mails : après
   l'appel, relance 1 (J+3), relance 2 (J+7), dernier message (J+14), délais comptés depuis l'e-mail après l'appel et
   modifiables dans **Réglages, Envois automatiques**. Trois versions par e-mail, écrites en un seul appel : courte,
   chaleureuse, centrée sur un bénéfice du lieu. On corrige, puis on envoie depuis sa messagerie (`mailto:`) ou on copie,
   et on dit que c'est parti ; ou on laisse partir les quatre (voir « Envoi automatique »). On peut aussi écrire un message
   libre. Toute réponse arrête les relances.
   Un premier e-mail envoyé à la main ne lance rien : l'interrupteur « Relances automatiques » de la page du client les
   allume et les éteint, client par client.
7. **Ce qu'on lui vend** : les produits et leurs champs à remplir (le lien d'un site, par exemple) se créent dans
   **Réglages, Ce que tu vends**. Tout produit et tout champ se cherche ensuite, rempli ou vide (`/clients?f=…`), sans rien
   ajouter au code. Les ventes, devis et paiements d'un client sont dans `/clients/ID/sales`, l'ensemble dans Ventes.
8. **Ne plus contacter** : son e-mail, son domaine, son téléphone (E.164) et son SIRET rejoignent la liste, son étape
   change et chaque module peut ranger ce qu'il avait préparé. La liste est vérifiée à l'import, avant la rédaction, avant la
   création d'une page et avant tout envoi.

## Le core et les modules faits dans l'application

Tout ce que l'application sait faire a un nom dans `src/server/core/methods.ts` ([liste](modules/core.md)). Un module fait dans
l'application n'a que ça : ses pages tournent dans `/module-frame.html`, une page isolée sans session, et son `server.js` dans un
petit moteur à part (`builder/server/runtime.ts`). Le mode d'emploi est dans [builder.md](modules/builder.md).

Sous `/api/modules/builder` :

| Route                                      | Pour                                                                          |
| ------------------------------------------ | ----------------------------------------------------------------------------- |
| `GET /live/:id`                            | le code d'un module en ligne                                                  |
| `POST /live/:id/call`                      | `{ method, input }` : appelle le core à travers lui, avec tes droits          |
| `GET /events`                              | ce qui se passe, au fil de l'eau (SSE)                                        |
| `GET\|POST /apps`, `POST /apps/import`     | les modules faits ici ; en créer un (administrateurs, comme tout ce qui suit) |
| `GET\|DELETE /apps/:id`, `GET …/export`    | le brouillon, son fichier                                                     |
| `PUT /apps/:id/files`                      | `{ files, revision }` : refusé si quelqu'un a enregistré entre-temps          |
| `POST /apps/:id/ask`                       | `{ request, repair, language }` : l'IA écrit, au fil de l'eau                 |
| `POST /apps/:id/turns/:turn/undo`          | revient à avant cette réponse                                                 |
| `POST /apps/:id/grant`                     | accepte ce que le brouillon demande                                           |
| `PUT /apps/:id/secrets/:name`              | `{ value }` : ne se relit jamais                                              |
| `POST /apps/:id/publish`                   | `{ revision, note, accept }`                                                  |
| `PUT /apps/:id/enabled`                    | `{ enabled }`                                                                 |
| `GET /apps/:id/versions`, `…/logs`         | ses versions, son journal                                                     |
| `POST /apps/:id/versions/:version/restore` | remet une version dans le brouillon                                           |

Un relais devant l'application (Caddy, nginx) laisse passer les en-têtes de `/module-frame.html` tels quels : c'est la seule page
que l'application a le droit d'encadrer.

## Recherche de prospects à partir d'un prompt

Page **Trouver**, sur le modèle d'Exa Websets :

1. **Prompt** (« Studios de répétition à Lyon avec au moins 2 salles ») et objectif (25 par défaut). Claude
   (`DISCOVERY_MODEL`) prépare un **plan** : type (studio, lieu, les deux), zone, 3 à 6 **critères vérifiables**,
   **colonnes** à remplir (toujours : site, téléphone, e-mail, Instagram, ville, Google Maps ; par défaut en plus :
   nombre de salles estimé, outil de réservation actuel, avis Google) et requêtes variées (annuaires compris). Tout se
   corrige avant de lancer ; l'estimation du coût est affichée.
2. **Découverte** (tâche de fond, une recherche à la fois, à côté de la file des collectes) : Claude cherche sur le web
   (`web_search`, `web_fetch`) et rend un lot de candidats. Un candidat qui n'a été vu sur aucune page consultée est
   écarté ; les doublons (domaine, téléphone, nom + ville) aussi.
3. **Vérification** de chaque candidat (`DISCOVERY_VERIFY_MODEL`, trois à la fois) : oui / non / incertain par critère,
   avec preuve et sources, coordonnées, colonnes, score 0–100 et raison. **Seules les données dont la page source a été
   réellement lue pendant l'appel sont gardées** ; les autres sources sont retirées.
4. Les candidats déjà dans les prospects ou dans « Ne plus contacter » sont marqués `duplicate` / `blocked` et ne sont
   pas vérifiés (ni payés). Les tours s'enchaînent jusqu'à l'objectif (candidats nouveaux, vérifiés, sans critère
   contredit), deux tours sans nouveauté, le plafond de la recherche ou le budget du mois (statut `stopped_budget`).
5. **Qualification automatique**, après chaque vérification, sans appel de plus à Claude :
   - trois **critères obligatoires** ajoutés à chaque recherche, vérifiés avec preuve comme les autres :
     établissement en activité, le bon genre de client (décrit par les modules), dans la zone demandée ;
   - **site joignable** (vraie requête GET via le récupérateur protégé, redirections suivies, statut et adresse finale) ;
   - **entreprise** (France) : SIRET lu dans les mentions légales, sinon nom + ville (ou enseigne) sur l'API Recherche
     d'entreprises ; nom officiel, NAF, actif ou fermé (fermé = non qualifié) ;
   - **téléphone** passé en E.164 et plausible pour le pays ; **e-mail** bien formé et domaine avec un enregistrement MX
     (`dns.resolveMx`, 3 s) ; un contact invalide n'est jamais présenté comme bon ni repris dans la fiche ;
   - **provenance** : requête de recherche web et pages où le candidat est apparu, pages lues pendant la vérification ;
   - statut **qualifié** (critères obligatoires à oui, aucun critère contredit, aucun signal bloquant, score ≥ seuil, 60 par
     défaut, réglable dans Réglages, Sources), **à vérifier** ou **non qualifié** (critère contredit, hors cible,
     entreprise fermée, site injoignable sans autre preuve), avec ses raisons. Règles dans
     `src/server/services/qualification/rules.ts`, contrôles dans `checks.ts`. L'objectif d'une recherche compte les
     qualifiés.
6. **Tri** : un candidat à la fois, avec ce qui est vérifié et ses preuves (`G` garder, `E` écarter), ou tous dans un
   tableau. Un candidat gardé devient un client « à appeler » (source `recherche: <prompt>`, notes avec score et colonnes)
   et la lecture de son site démarre. « En trouver d'autres » relance la même recherche en excluant ce qui a déjà été
   trouvé.

Prompts neutres dans `src/modules/find/server/search/`, remplacés par ceux d'un module allumé (`ai.prompts`), logique pure
dans `logic.ts` (testée), boucle d'outils web dans `src/server/services/ai/web-agent.ts`.

**Coût** (prix publics de décembre 2026 : Opus 5.5 4 $ / 20 $ par million de jetons, Sonnet 5.5 2 $ / 10 $, recherche web
10 $ les 1 000, lecture de page gratuite hors jetons) : un tour de découverte ≈ 0,35 €, une vérification ≈ 0,08 €. Pour
25 prospects qualifiés (≈ 50 candidats vérifiés, la moitié étant qualifiée), environ 3 à 7 € selon les sites, d'où le plafond de 5 € par recherche par
défaut. Coûts réels (jetons + recherches web) enregistrés dans `claude_usage` (colonnes `search_id`,
`web_search_requests`) et cumulés sur la recherche. Avec `DISCOVERY_VERIFY_MODEL=claude-haiku-5-5`, la vérification
coûte environ 4 fois moins (surtout des recherches web).

### API de la recherche (pour l'interface)

Toutes les routes sont sous `/api`, en JSON, avec l'en-tête `X-Decroche: 1` pour celles qui modifient. Types exacts
dans `src/modules/find/shared/types.ts` (`DiscoverySearchSummary`, `DiscoverySearchDetail`, `DiscoveryItem`, `DiscoveryPlan`…).
Erreurs : `{ message }` en français, 400 (données), 402 (budget du mois), 404, 409 (recherche en cours), 502 (Claude).

| Méthode et route                         | Corps                                                  | Réponse                       |
| ---------------------------------------- | ------------------------------------------------------ | ----------------------------- |
| `GET /modules/find/searches`             |                                                        | `DiscoverySearchSummary[]`    |
| `POST /modules/find/plan`                | `{ prompt, targetCount?, models? }` (voir ci-dessous)  | `DiscoverySearchDetail` (201) |
| `GET /modules/find/searches/:id`         |                                                        | `DiscoverySearchDetail`       |
| `PATCH /modules/find/searches/:id`       | `{ plan: DiscoveryPlan, targetCount }`                 | `DiscoverySearchDetail`       |
| `POST /modules/find/searches/:id/run`    | `{}` : lance (ou relance) la recherche                 | `DiscoverySearchDetail`       |
| `POST /modules/find/searches/:id/more`   | `{ count? }` : « En trouver d'autres » (10 par défaut) | `DiscoverySearchDetail`       |
| `POST /modules/find/searches/:id/stop`   | `{}` : arrêt propre après les appels en cours          | `DiscoverySearchDetail`       |
| `PUT /modules/find/searches/:id/cap`     | `{ maxUsd }` : plafond propre, `null` = par défaut     | `DiscoverySearchDetail`       |
| `DELETE /modules/find/searches/:id`      |                                                        | 204                           |
| `POST /modules/find/searches/:id/replay` | `{}` : la rejoue avec l'autre fournisseur, à lancer    | `DiscoverySearchDetail` (201) |
| `GET /modules/find/benchmark`            | Claude ou OpenAI ? (lecture seule)                     | `DiscoveryBenchmarkResponse`  |
| `POST /modules/find/items/accept`        | `{ ids: number[] }`                                    | `DiscoveryAcceptReport`       |
| `POST /modules/find/items/status`        | `{ ids: number[], status: 'rejected' \| 'pending' }`   | `{ changed }`                 |
| `POST /modules/find/items/recheck`       | `{ ids: number[] }` (100 au plus) : contrôles gratuits | `{ checked }`                 |

Statuts d'une recherche : `draft` (plan à relire), `queued`, `running`, `done`, `stopped`, `stopped_budget`,
`interrupted` (serveur arrêté pendant la recherche : la relancer reprend), `error`. `progress` donne
l'étape en clair ; l'interface interroge `GET /modules/find/searches/:id` toutes les 3 s tant que la recherche tourne.
Candidat : `status` (`pending`, `accepted`, `rejected`, `duplicate`, `blocked`, avec `statusReason`), `verifyState`
(`queued`, `running`, `done`, `error`), `criteria[i]` aligné sur `plan.criteria[i]`, `enrichments[clé]` aligné sur
`plan.enrichments[].key`, `contactSources` (page source de chaque coordonnée), `leadId` une fois gardé. Depuis la
qualification : `mandatory[i]` aligné sur `mandatoryCriteria[i]` du détail, `checks` (site, entreprise, téléphone,
e-mail), `qualification` (`{ status, reasons }`, null tant que la vérification n'est pas faite), `foundVia`
(`{ query, sources, round }`), `pagesRead`, `siret`. Le détail ajoute `mandatoryCriteria`, `qualificationThreshold`,
`queriesRun` et `rounds` ; les compteurs `qualified`, `toReview` et `notQualified`.

Comparer Claude et OpenAI : `targetCount` va de 1 à 100 (25 par défaut) ; `models` vaut `settings` (modèles
réglés par tâche, par défaut), `claude` ou `openai` pour le plan, la découverte et la vérification de cette recherche
seulement (modèle réglé de la tâche s'il est de ce fournisseur, sinon modèle conseillé ; `openai` refusé sans
`OPENAI_API_KEY`). `replay` crée une recherche `draft` avec la même demande, le même objectif, le même plafond, les
mêmes sources et le même plan, sans rappeler le planificateur ; `replayOf` la relie à l'originale (`replayOfSearch` et
`replays` dans le détail). `benchmark` ne compte que les recherches terminées ou arrêtées (`done`, `stopped`,
`stopped_budget`) et donne le nombre de recherches en cours ; affiché dans Réglages, Sources, « Claude ou OpenAI ? ».

### Interface

Vue 3, sans bibliothèque de composants. Un dossier par endroit : `src/ui/{clients,sales,settings,brand}`, chacun avec
ses adresses (`routes.ts`) et ses pages ; la navigation dans `App.vue` et `layout/` ; ce qui sert partout dans
`components/ui/`, `feedback.ts` et `format.ts`. Décisions de design et gabarits : `docs/design-notes.md`.

Textes : le français est la clé (`tr('…')`, `src/shared/i18n.ts`), l'anglais est dans `src/ui/locales/en/`, un fichier par
endroit ; les messages du serveur sont dans `locales/en-server.ts`. `pnpm i18n:check` signale ce qui manque.

- `LeadSummary` porte `activity` (studio ou lieu, depuis la fiche), `source`, `lastCallAt` (dernier appel),
  `lastContactAt` (dernier échange) et `fitScore` (meilleur score d'un candidat de recherche gardé pour ce client).
- `GET /summary/usage` → `UsageMonth[]` : coût, appels et recherches web de Claude par mois (12 derniers mois), pour
  Réglages, Modèles et budget.

### Sources de données gratuites

La recherche web de Claude n'est plus la seule source de candidats. Avant chaque tour, la recherche puise dans une
**réserve de candidats gratuits** ; Claude ne cherche sur le web que pour compléter (case « Claude (recherche web) »).
Claude reste le juge : vérification et qualification inchangées.

| Source                                   | Accès                                                                                   | Couverture                                                                                                                        | Licence                                          |
| ---------------------------------------- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| **Sirene** (API Recherche d'entreprises) | sans clé, 7 requêtes/s au plus (on en fait 3)                                           | France, établissements actifs par code NAF et département                                                                         | Licence Ouverte 2.0                              |
| **OpenStreetMap** (Overpass)             | sans clé, 3 instances essayées dans l'ordre                                             | monde, `amenity=studio` + `studio=audio…`, `amenity=music_venue`, `events_venue`, `conference_centre`, `nightclub`, `arts_centre` | ODbL 1.0                                         |
| **Overture Maps Places**                 | GeoParquet public lu avec DuckDB ; dernière publication trouvée dans le catalogue STAC  | monde, catégories `taxonomy.primary`                                                                                              | CDLA Permissive 2.0 / Apache 2.0 selon la source |
| **Foursquare OS Places**                 | `FSQ_HF_TOKEN` (jeton Hugging Face, conditions acceptées sur la page du jeu de données) | monde                                                                                                                             | Apache 2.0                                       |
| **Google Places (New)**                  | `GOOGLE_PLACES_API_KEY` ; enrichissement seulement (téléphone, site, fermé)             | monde                                                                                                                             | conditions Google                                |

- **Zone** : la zone du plan (ou celle saisie dans « Sources » du plan) est géocodée avec Nominatim (1 requête/s,
  User-Agent `Decroche`, gardée 90 jours). Départements déduits pour Sirene ; au-delà de 2,5° de côté (réglable),
  OSM, Overture et Foursquare ne sont pas interrogés.
- **Notre base** : chaque fiche reçue est enregistrée (`source_records`, avec sa licence) ; les réponses sont réutilisées
  pendant 14 jours (`source_queries`, réglable).
- **Fusion** : même SIRET, même site (`siteKey`) ou même téléphone E.164 à moins de 5 km, ou nom proche tout près
  (`merge.ts`). Un établissement = un candidat, avec la source de chaque donnée (`fieldSources`) et ses fiches
  (`origins`). Puis comparaison avec les candidats de toutes les recherches, les prospects (SIRET, site, téléphone,
  nom + ville) et « Ne plus contacter ».
- **Pré-filtre gratuit** avant toute vérification payante : fermé selon une source, hors zone, hors type, studio de radio
  ou de télévision, confiance Overture trop faible. Les candidats restants sont versés par ordre de score (plusieurs
  sources, site, téléphone, SIRET).
- **Google** : une requête Text Search par candidat versé qui n'a pas de téléphone ou de site. Téléphone et site sont des
  champs « Enterprise » (quota gratuit 1 000/mois) ; chaque requête est réservée dans `api_quota` avant l'envoi, sous un
  plafond de 800 par défaut (900 au plus) : la facturation est impossible.
- **Après la vérification**, une donnée ouverte que Claude n'a pas pu sourcer est gardée, avec la fiche comme source.
- **Types de lieux** : dans Réglages, Sources, on coche des types (« Studios de répétition », « Salles
  de concert et de spectacle », « Bars et cafés-concerts »…). Chacun correspond à des codes NAF rév. 2, des tags OSM et
  des catégories Overture et Foursquare (`PLACE_KIND_CATALOG` dans `src/modules/find/server/sources/config.ts`) ;
  `effectiveSourcesConfig` y ajoute les codes, tags et catégories saisis à la main (réglages avancés). Une configuration
  ancienne est convertie à la lecture (`migrateLegacyConfig`). L'API refuse encore les codes NAF 2025
  en filtre (elle renvoie déjà `activite_principale_naf25`).
- **Sources ouvertes sur une recherche existante** : sans rien vérifier ni payer, on remplit sa réserve ; les candidats
  déjà présents gagnent leurs sources, les nouveaux attendent la prochaine fois qu'on demande « En trouver d'autres ».

Routes : `GET|PUT /modules/find/sources/settings` (`{ config }`, `null` pour les valeurs par défaut), `GET|PUT /modules/find/sources/searches/:id`
(`{ sources, areaQuery }`), `POST /modules/find/sources/searches/:id/area`, `POST /modules/find/sources/searches/:id/open-data` (sources
ouvertes tout de suite, sans vérification → `{ summary, sources }`), `GET /modules/find/sources/overview` (page « Sources » :
état de chaque connecteur, candidats trouvés par chacun, quota Google, dépenses IA du mois ; lecture seule). Code dans
`src/modules/find/server/sources/`.

La revue d'un candidat attribue chaque coordonnée à son connecteur (`src/modules/find/ui/triage/attribution.ts`) :
`fieldSources` pour une donnée reprise d'une source ouverte, `contactSources` pour la page citée par la recherche web IA.
Sans trace enregistrée, elle affiche « source non enregistrée » plutôt que de deviner.

### Réglages (`/api/settings`)

Le dollar est la monnaie de référence, comme dans la console Anthropic : coûts (`claude_usage.cost_usd`,
`discovery_searches.cost_usd`) et budgets sont stockés en dollars. Les montants s'affichent en dollars par défaut, ou en
euros avec le taux du réglage `usdToEur` (`displayCurrency: 'EUR'`). Chaque recherche peut avoir son propre plafond
(`discovery_searches.max_usd`, modifiable sur sa page à tout moment, même pendant qu'elle tourne ; `null` = plafond par
défaut). Les anciens réglages en euros sont convertis par la migration 5.

Budget du mois, plafond par défaut d'une recherche, monnaie et taux se changent dans **Réglages, Modèles et budget** (table `settings`) ;
les variables du `.env` ne donnent que la valeur initiale. Les contrôles de budget relisent la base à chaque appel : pas
de redémarrage.

- `GET /settings` → `SettingsResponse` : `{ values, defaults, stored }` (valeurs effectives, valeurs initiales, réglages
  enregistrés).
- `PUT /settings` → `{ monthlyBudgetUsd?, discoveryMaxUsdPerSearch?, usdToEur?, qualificationThreshold?,
displayCurrency? }` (valeur, ou `null` pour revenir à la valeur initiale) ; bornes : budget 0–100 000 $, plafond
  0,10–1 000 $, taux 0,1–10, seuil entier 0–100 (60 par défaut), monnaie `USD` ou `EUR`. Réponse : `SettingsResponse`.
  Délais des relances : `followUpDays1`, `followUpDays2`, `lastMessageDays`, entiers 1–90 jours après l'e-mail
  après l'appel, strictement croissants (3, 7 et 14 par défaut).

## Envoi des e-mails

Décroche envoie les e-mails depuis de vraies boîtes, Hostinger ou Google Workspace (Inboxkit), sans séquenceur tiers, et
lit ces boîtes pour les réponses, les « stop » et les rebonds. Deux façons de partir :

- **à la main** : « Envoyer » dans la conversation, tout de suite, même en mode essai et en dehors des horaires ;
- **en séquence** : quatre e-mails qui partent seuls, décrits plus bas.

**Mise en route** :

1. Rien à préparer : la clé qui protège les mots de passe est créée au premier lancement, dans `DATA_DIR/encryption.key` (ou donnée par `ENCRYPTION_KEY`). En garder une copie : si elle change, il faut ressaisir les mots de passe. Elle n'est pas dans les sauvegardes.
2. Réglages, « Boîtes d'envoi » : ajouter chaque boîte (adresse, adresse de connexion si c'est un alias, nom affiché, mot de passe d'application
   donné par Inboxkit pour Google, mot de passe de la boîte pour Hostinger). Le mot de passe est chiffré en AES-256-GCM dans la base ; il n'est jamais renvoyé à
   l'interface ni écrit dans les journaux.
3. « Tester la boîte » (SMTP et IMAP, adresses par fournisseur dans `src/shared/outbox.ts`), puis « Envoyer un e-mail de
   test à moi ».
4. Le **mode essai** est actif par défaut pour les séquences : tout se déroule (file, créneaux, journal) mais rien ne part. Le couper
   quand tout est prêt ; une séquence garde le mode qu'elle avait à sa validation.

**Lire sa boîte** (module Boîte de réception, `/m/inbox`) : une boîte est à la personne qui l'ajoute
(`mailboxes.owner_user_id`), ses alias aussi. Elle seule peut la lire, même face à un autre administrateur ; les boîtes
d'avant la version 54 vont au premier administrateur. Les messages sont lus chez l'hébergeur au moment où on les ouvre :
rien n'est copié dans la base, et l'assistant n'y a pas accès. Un message ouvert est marqué comme lu dans la boîte. Une
pièce jointe se voit sur place (PDF, image, texte ; `pdfjs-dist` ne se charge qu'à ce moment). Son HTML
est nettoyé puis affiché dans un cadre sans script, images du web masquées tant qu'on ne les demande pas ; demandées une fois, elles s'affichent pour tous les messages de cette personne (`mail_images`). Les messages reçus d'un même fil (`Message-ID`, `References`) font une seule ligne ; sous un
message ouvert viennent le reste du fil, reçu et envoyé, puis les autres échanges avec cette personne. La réponse à un
client part par sa conversation ; à quelqu'un d'autre, directement. « Écrire » (`/m/inbox/new`) suit la même règle, avec un
seul brouillon gardé dans le navigateur. « Rattacher à un client » (`services/outbox/attach.ts`) met un message reçu dans la
conversation d'un client déjà connu, ajoute l'adresse à sa fiche (sauf « no-reply » : celle où répondre, sinon aucune) et
arrête sa suite automatique. « Envoyés » lit le dossier de l'hébergeur et dit si
chaque e-mail parti de Décroche a été ouvert (retrouvé par son `Message-ID`), avec le journal de ses ouvertures
(`sent_email_opens`) et un filtre ouverts / pas ouverts ; « Pas envoyés » réunit les brouillons de ce
navigateur et les e-mails automatiques à valider, prévus ou refusés.

**Parcours** d'un prospect (réglable dans sa conversation, au moment d'écrire, et par défaut sur une recherche ou un
import) : « Appeler d'abord » (la séquence suit un appel positif) ou « E-mail d'abord » (la séquence part d'abord ; sans
réponse quelques jours après le dernier message, le client revient dans « À faire »).

**La file** (`/settings/outbox`) : « Laisser Décroche envoyer les quatre » depuis la conversation (les quatre e-mails
doivent être écrits). Chaque premier e-mail attend un accord, un par un ou en bloc ; ensuite l'e-mail 1 et les relances
partent seuls jusqu'à une réponse, un rebond, un « stop », « Ne plus contacter » ou un arrêt manuel. Le texte est relu
au moment de l'envoi : une modification faite avant le départ est prise en compte.

**Règles d'envoi** (modifiables) : 20 e-mails par jour et par boîte, montée en charge 5, 8, 11, 14, 17, 20 les premiers
jours ouvrés ; jours ouvrés seulement (jours fériés non exclus), 9:00–17:30 heure de Paris ; heures tirées au hasard,
4 minutes au moins entre deux envois d'une boîte ; prospects répartis sur la boîte la moins chargée ; relances depuis
la même boîte, dans le même fil (`Re:`, `In-Reply-To`, `References`). Juste avant chaque envoi, « Ne plus contacter »
et le statut du prospect sont revérifiés. Pause générale possible. Un passage toutes les 60 s ; un envoi échoué est
réessayé 3 fois à 15 minutes d'écart ; un envoi interrompu par un redémarrage passe en échec (jamais renvoyé seul).

**Format** : texte + HTML (le GIF dans l'e-mail après l'appel), lien de reprise, un pixel d'ouverture, pas de suivi des liens,
en-tête `List-Unsubscribe: <mailto:boîte?subject=unsubscribe>` et la phrase « Pas intéressé ? Répondez « stop ». ».

**Ouvertures** : chaque e-mail parti de Décroche porte une image d'un pixel, `GET /i/:token.gif`, lue sans
être connecté. L'adresse vient de `ALLOWED_HOSTS` ; sans nom de domaine, il n'y a pas de pixel. La conversation, la liste,
l'agenda, le filtre « E-mails reçus » et l'onglet « E-mails » disent qui a ouvert et qui n'a jamais ouvert. Une image chargée par
une machine (Apple Mail, antivirus, moins de 10 secondes après l'envoi) compte comme « peut-être ouvert ». Un client qui
bloque les images reste « pas encore ouvert ». Un message à plusieurs adresses porte un seul pixel. « Savoir s'il l'ouvre », coché d'office, se
décoche pour un e-mail (`track: false`) ou pour toute une suite automatique : il part alors sans pixel et n'apparaît dans
aucun compte d'ouvertures. L'e-mail de test d'une boîte est suivi aussi, sa page dit quand il est ouvert. La copie rangée dans
« Envoyés » n'en a pas, et rien n'est compté après une réponse. Un e-mail ouvert dans sa propre messagerie n'est pas suivi.

**Lecture des boîtes** toutes les 5 minutes (INBOX, sans rien marquer comme lu, à partir du dernier UID lu) : une
réponse arrête les envois et met le client en tête de « À faire », un « stop » ou un rebond définitif le met dans « Ne
plus contacter » ; les réponses automatiques (absence) sont notées sans rien arrêter. Chaque envoi, réponse, rebond et
arrêt se lit dans sa conversation.

| Méthode et route                            | Corps                                                                 | Réponse                |
| ------------------------------------------- | --------------------------------------------------------------------- | ---------------------- |
| `GET /api/outbox`                           |                                                                       | `OutboxResponse`       |
| `PUT /api/outbox/settings`                  | réglages partiels (`SendingSettings`)                                 | `OutboxResponse`       |
| `POST /api/leads/:id/messages/send`         | `{ subject, body, mailboxId, to?, track? }` : envoie maintenant       | `LeadDetail`           |
| `POST /api/outbox/enqueue`                  | `{ ids }` : met des prospects dans la file                            | `OutboxReport`         |
| `POST /api/outbox/approve`                  | `{ ids }` : valide des premiers e-mails                               | `OutboxReport`         |
| `POST /api/outbox/emails/:id/cancel`        |                                                                       | `OutboxResponse`       |
| `POST /api/outbox/emails/:id/retry`         |                                                                       | `OutboxResponse`       |
| `POST /api/outbox/sequences/:id/stop`       |                                                                       | `LeadDetail`           |
| `PUT /api/outbox/sequences/:id/tracking`    | `{ track }` : suivre l'ouverture des prochains                        | `LeadDetail`           |
| `POST /api/outbox/leads/:id/reply-handled`  |                                                                       | `LeadDetail`           |
| `POST /api/outbox/poll`                     | relève les boîtes tout de suite                                       | `PollReport`           |
| `POST /api/outbox/mailboxes`                | `{ provider?, address, login?, displayName, appPassword, dailyCap? }` | `OutboxResponse` (201) |
| `PATCH /api/outbox/mailboxes/:id`           | `{ displayName?, appPassword?, dailyCap?, active?, signature? }`      | `OutboxResponse`       |
| `DELETE /api/outbox/mailboxes/:id`          | arrête les séquences de la boîte                                      | `OutboxResponse`       |
| `GET /api/outbox/signatures/:id`            | signature en HTML, pour l'aperçu                                      | `MailboxSignature`     |
| `POST /api/outbox/mailboxes/:id/test`       | connexion SMTP et IMAP                                                | `MailboxTestResult`    |
| `POST /api/outbox/mailboxes/:id/test-email` | `{ to }` (jamais l'adresse d'un prospect)                             | `{ messageId }`        |
| `GET /api/outbox/mailboxes/:id/test-email`  | `?message=<messageId>`                                                | `EmailOpens`           |

Aussi : `PUT /api/modules/find/searches/:id/journey` (`{ journey }`), `journey` sur `PATCH /api/leads/:id` et sur les
routes d'import. Code dans `src/server/services/outbox/` (migration 13 de la base).

## Sauvegardes et exports

- Sauvegarde automatique au démarrage puis toutes les 24 h dans `DATA_DIR/backups/` (copie cohérente `VACUUM INTO`),
  les 14 plus récentes sont gardées.
- **Réglages, Sauvegardes et export** : exporter la base SQLite, les clients en CSV, la liste « ne plus contacter » en CSV,
  télécharger une sauvegarde, restaurer une base (vérifiée, la base actuelle est sauvegardée juste avant).
- Les fichiers déposés dans les modules (Documents…) **ne sont pas dans ces sauvegardes** : la base n'en garde que le nom et la
  clé. Leur contenu est dans `DATA_DIR/files`, ou dans le bucket de `DOCUMENTS_S3_*` s'il est réglé. Avec Docker, `DATA_DIR` est
  le volume `/data`, et le bucket est le volume `documents` : les deux restent quand on met l'application à jour.
- Brancher ou retirer le S3 ne déplace rien : chaque fichier reste lisible là où il a été déposé, tant que ce stockage existe.
- Copie régulièrement `backups` et `files` (ou le bucket) ailleurs que sur le serveur. Une base restaurée retrouve les fichiers
  encore là ; un fichier supprimé depuis reste dans la liste et dit qu'il n'est plus dans le stockage.

## Coûts

Chaque appel à Claude est enregistré (jetons, coût estimé en dollars, par prospect et par mois). Ordre de grandeur aux
prix publics de décembre 2026 : extraction Haiku 5.5 ≈ 12 000 jetons d'entrée et 2 000 de sortie, soit environ
0,002 € par site ; rédaction Sonnet 5.5 ≈ 3 000 jetons d'entrée et 3 000 de sortie (réflexion comprise), soit environ
0,03 à 0,05 € par prospect. Au-delà du budget du mois (réglable dans Réglages, « Modèles et budget »), tout nouvel appel est refusé avec un message clair. Les prix
sont dans `src/server/services/budget/pricing.ts` (un modèle inconnu est compté au prix le plus élevé).
