# Décroche : la charte et les règles de l'interface

Décroche est la marque de l'outil de prospection. Elle est à lui : l'application pourrait un jour
servir à d'autres. Aujourd'hui elle ne sert qu'à l'équipe, donc rien n'est construit pour cette ouverture.

La charte vivante, avec ses images et ses essais, est la page `/brand` de l'application (`src/ui/brand/guide/`). Ce
fichier dit comment s'en servir dans le code.

## 1. La marque

**L'idée.** Décrocher, c'est répondre au téléphone. C'est aussi obtenir ce qu'on voulait. Pour trouver des clients il faut
faire les deux, dans cet ordre. Tout vient de ce mot : un combiné qu'on lève, un fil qu'on suit, et du vert quand on peut
appeler. Phrase de marque : « Au bout du fil, un client. »

**Le signe.** Un « e » et un combiné. Posé, c'est un téléphone ; levé, c'est l'accent du « é ». Tout se déduit des tracés
de `brand/word.ts`.

| Composant             | Où                              | Remarque                                                              |
| --------------------- | ------------------------------- | --------------------------------------------------------------------- |
| `brand/BrandWord.vue` | connexion, charte               | `up` levé ou posé, `ringing` sonne, `still` pour l'export SVG         |
| `brand/BrandMark.vue` | navigation, icône, écrans vides | mêmes réglages, `size` en pixels, jamais sous 24                      |
| `brand/Handset.vue`   | boutons d'appel, appels passés  | combiné seul, plus épais ; `down` : personne n'a répondu              |
| `brand/Face.vue`      | photo ronde d'un client         | l'initiale quand il n'y a pas de photo                                |
| `public/app-icon-*`   | écran d'accueil d'un téléphone  | le signe sur le vert ; `maskable` a plus de marge, Android la découpe |

**Les couleurs.** Six, et chacune ne dit qu'une chose.

| Nom    | Valeur    | Jeton                 | Ce qu'elle dit                                                                     |
| ------ | --------- | --------------------- | ---------------------------------------------------------------------------------- |
| Vert   | `#3ED052` | `--call`              | On peut appeler. Un seul bouton vert par écran, jamais un accent, jamais un succès |
| Forêt  | `#0A3314` | `--on-call`           | Le texte sur le vert. Le blanc sur vert est illisible (2 pour 1)                   |
| Encre  | `#12241A` | `--text`, `--primary` | Le texte, le bouton principal                                                      |
| Brume  | `#F1F5F2` | `--sunken`            | Ce qu'on reçoit, les champs, les blocs                                             |
| Menthe | `#DCF6DF` | `--sent`              | Ce qu'on envoie                                                                    |
| Brique | `#C4351C` | `--danger`            | En retard, ou qui ne se rattrape pas                                               |

Un graphique prend ses couleurs dans `--chart-1` à `--chart-7`, dans cet ordre, et `--chart-rest` pour « Autres ». Elles restent
distinctes pour un daltonien et ne servent qu'à des séries, jamais à un texte ni à un bouton.

Le reste est blanc. Un statut est un point de couleur devant son nom, jamais un aplat. Un client peut en porter plusieurs : tous sont montrés, le principal d’abord.

Un texte se lit à 4,5 pour 1, un trait ou une icône qui sert à 3 pour 1. `--muted` tient sur tous les fonds clairs.
`--line-control` dessine ce qu'on manipule (case, interrupteur) ; `--line`, `--line-soft` et `--line-strong` ne font que
séparer. Brique devient `--danger-strong` sur son fond clair et `--danger-bright` sur l'Encre.

**Les lettres.** Onest, seule famille, hébergée par nous. Un nom en 650, un numéro en 600, un bouton en 550, un libellé en
500, le texte en 400. Ses chiffres sont tous différents : un numéro se lit d'un coup d'œil.

**Le fil.** Les images de la marque sont des lieux dessinés avec un seul fil de téléphone, vert sur vert. Elles vivent
dans la charte, sur la page de connexion et dans ce qui sort de l'application. Jamais dans une page de travail.

**La voix.** On écrit comme on parle au téléphone. On dit « tu », on dit ce qui se passe, on ne s'excuse pas.

| Non                                              | Oui                                                              |
| ------------------------------------------------ | ---------------------------------------------------------------- |
| Vous avez 1 tâche en retard.                     | Hélène attend ton appel depuis hier.                             |
| Aucun résultat ne correspond à votre requête.    | Personne avec ces mots. Enlève la ville ?                        |
| Opération effectuée avec succès.                 | C'est noté.                                                      |
| Erreur lors de l'enregistrement.                 | Pas enregistré : le serveur ne répond pas. Réessaie.             |
| Êtes-vous sûr de vouloir supprimer cet élément ? | Supprimer Péniche Alma ? Ses appels et ses e-mails partent avec. |

## 2. L'interface

**La marque est forte dehors, discrète dedans.** Dans l'application il ne reste que le blanc, l'Encre et un bouton vert.
Rien ne doit gêner quelqu'un qui passe des appels toute la journée.

1. **Des espaces, pas vingt pages.** Prospection, Ventes, puis Suivi et Pilotage quand il y a de quoi les remplir : une
   nouveauté va dans l'un d'eux, jamais dans une colonne de plus. L'équipe, puis chacun, crée les siens et y met ce qu'il veut.
   « Tout » garde le reste. À côté, l'assistant répond sur tout et prépare les actions : en page, ou à droite de n'importe quelle page avec ⌘J. Il ne
   change rien sans un clic.
2. **Une liste à gauche, un contenu à droite.** Sur téléphone, l'un puis l'autre, avec un retour.
3. **Dire la prochaine chose à faire, et la faire sur place.** Pas de page à ouvrir pour une action d'un geste.
4. **Le nécessaire se voit, le reste s'ouvre.** Un réglage rare est derrière « Plus de réglages » ou un menu, jamais
   supprimé. Une information n'est écrite qu'à un endroit.
5. **Un seul bouton principal par vue** (`.btn.primary`), avec un verbe qui dit ce qui va se passer. Le toast reprend ce
   verbe : « Garder », puis « Gardé ».
6. **Pas de bloc dans un bloc.** Un `.card` ou un `.cells` sur fond blanc, des tableaux nus, de l'espace pour séparer.
7. **Annuler plutôt que confirmer** quand on peut revenir en arrière. Confirmer seulement ce qui ne se rattrape pas ou ce
   qui coûte.
8. **Le mouvement répond à un geste** et montre ce qui a changé. Aucune entrée animée au chargement.

À ne pas faire : libellés en capitales, texte en deux couleurs dans un titre, « A · B · C », « MOT — fragment », flèche
« → » dans un bouton, dégradé, ombre sous un bloc, police à chasse fixe, emoji, icône dans un rond coloré au-dessus d'un
titre, badge partout, grande carte de chiffres pour décorer.

### Gabarits

| Gabarit                    | Usage                                                                                                                                                                                      |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `layout/MainNav.vue`       | Le menu : les espaces, et les pages de celui qui est ouvert. Sous 1240 px, elles s'ouvrent par-dessus la page                                                                              |
| `layout/SplitView.vue`     | Liste à gauche (`#side`), contenu à droite. `open` : le contenu couvre l'écran sur téléphone                                                                                               |
| `layout/PaneHead.vue`      | En-tête d'un contenu : `back`, `back-label`, `title`, `text`, `#actions` ; `always` montre le retour partout                                                                               |
| `layout/SectionLayout.vue` | Section à plusieurs pages (Réglages) : la liste vient de `pages.ts`                                                                                                                        |
| `layout/SectionPage.vue`   | Page d'une section : `title`, une phrase (`text`), `#actions`, puis le contenu. `wide` pour un tableau ou un graphique (1160 px), sinon 780 px. `back` pour une page d'un niveau au-dessus |
| `.flow`                    | Colonne de texte centrée dans une zone `.scroll`                                                                                                                                           |

La fenêtre ne défile jamais, seules les zones `.scroll` défilent. Pour amener un élément à l'écran :
`revealInScrollArea` (`scroll.ts`), jamais `scrollIntoView`, qui décale toute l'application.

Deux réglages d'une adresse : `meta.bare` cache la navigation (la charte prend tout l'écran), `meta.viewKey` garde la même
page montée d'une adresse à l'autre (la liste des clients garde sa recherche et son défilement).

### Boîte à outils (`styles/app.css`)

- Boutons : `.btn` avec `.primary`, `.ghost`, `.danger`, `.danger-solid`, `.sm`, `.lg`, `.icon` ; `.btn.call` pour
  appeler (avec `<Handset />`), `.send` pour envoyer un message, `.link` dans une phrase.
- Choix : `.chips` (`.line` : une rangée qui défile) et `.chip` (`aria-pressed`, `.sm`, `.count`), `.segmented`,
  `UiSegmented`.
- Champs : `input`, `select`, `textarea` sont déjà habillés. `UiField` met le libellé, `.fields` la grille. Un champ refusé
  porte `aria-invalid="true"` : le trait Brique et le point d'exclamation viennent avec. La raison se lit juste dessous.
- Réglages : `.cells` et `.cell` (`> .label` avec `small` pour l'explication, le contrôle à droite ; `.column` pour
  empiler). C'est la forme par défaut d'une page de réglages.
- Blocs : `.card`, `.card-head`, `.section-title`, `.notice` (`.danger`, `.info`, `.ok`).
- Bulles : `.them` ce qu'on reçoit, `.me` ce qu'on envoie, `.ahead` ce qui est prévu.
- Tableaux : `.tbl-wrap > .tbl`, `.th-sort`, `.stack-sm` pour l'empiler sur téléphone (chaque `td` a un `data-label`,
  le nom porte `.cell-main`), `.sticky-first`.
- Repères : `.tag`, `.status-dot`, `.kbd`, `.skeleton`, `.sticky-bar`.
- Aides : `.muted`, `.text-2`, `.small`, `.xsmall`, `.num`, `.row`, `.spread`, `.stack`, `.grow`, `.ellipsis`,
  `.list-plain`, `.divider`, `.pre`, `.sr-only`.

Un champ ou un bouton prend la bonne couleur tout seul selon ce qui le porte (`--field-bg`, `--btn-bg`). Aucune valeur en
dur dans un composant : uniquement les jetons de `styles/tokens.css`. Sur téléphone, le `::after` d'une pastille, d'un
bouton `.sm` ou d'une liste déroulante est pris : il porte sa cible à 44 px.

### Composants (`components/`)

| Composant                                                           | Usage                                                                                                                                                 |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ui/UiSelect`                                                       | Liste déroulante : `v-model`, `options {value,label,hint,count}`, `variant` field, pill ou bare, `prefix`                                             |
| `ui/UiMenu`                                                         | Menu d'actions : `items {key,label,hint,icon,danger,separated,group,count,on}`, `@select(key)`, slot `trigger`                                        |
| `ui/UiSwitch`, `ui/UiCheckbox`, `ui/UiRadioGroup`, `ui/UiSegmented` | Contrôles, tous en `v-model`                                                                                                                          |
| `clients/WhenChips`                                                 | Quand ? Quatre dates dites en mots, ou une date précise                                                                                               |
| `ui/RichTextEditor`, `ui/RichTextView`                              | Texte long mis en forme ; la valeur reste du texte brut                                                                                               |
| `UiField`                                                           | Libellé, aide, champ ; `group` quand il y a plusieurs contrôles                                                                                       |
| `FormDialog`                                                        | Petite saisie : `title`, `submit-label`, `submit` (une erreur s'affiche dedans), `danger`. Elle demande avant de jeter ce qu'on a écrit               |
| `Fold`                                                              | Ce qui peut attendre un clic de plus : `title`, `hint`, `count`, `small` dans un panneau. `name` : ouvert chez un client, il le reste chez le suivant |
| `feedback.ts`                                                       | `toast(message, tone, ms, action)`, `confirmAction()`, `ask()`, `copyText(valeur, message)`, `copyContact()`                                          |
| `clients/keys.ts`                                                   | `isShortcut(event)` avant toute touche seule : elle se tait dans un champ, un menu ou une fenêtre                                                     |
| `EmptyState`                                                        | Rien à montrer : `title`, `text`, et l'action en slot                                                                                                 |
| `Icon`                                                              | Tracés Lucide, 16 à 22 px ; en ajouter un dans `Icon.vue`                                                                                             |
| `LevelMeter`                                                        | Jauge : `value` de 0 à 1, `mode="budget"` passe en Brique à 90 %                                                                                      |

Une liste, un menu ou une fenêtre devient une feuille qui monte du bas sous 860 px, sans rien écrire de plus.

**Fenêtres.** `ConfirmDialog`, `FormDialog` et ⌘K passent par `useModal` (`ui/modal.ts`) : la dernière ouverte est devant,
Échap ne ferme qu'elle, la page derrière ne répond plus, le focus revient d'où il venait. Une fenêtre faite à la main s'en
sert aussi : un `Teleport` vers `body`, `.scrim`, une boîte avec `aria-modal="true"` et `tabindex="-1"`, le tout monté par
un `v-if` au moment de l'ouvrir.

**Piège.** Un `emit()` après le démontage du composant est perdu sans bruit. Si une action fait disparaître le composant
qui attend sa réponse, c'est au parent de regarder le résultat.

### Chercher

- La liste des clients et ⌘K comprennent les mêmes phrases, dans les deux langues (`clients/ask.ts`). Ce qui est compris
  devient, quand c'est possible, un filtre qu'on peut garder comme liste.
- Un client se trouve par ce qu'on lui vend, et par un champ de ce produit, rempli ou vide (« Site web » sans son lien) :
  `productFields` dans `shared/views.ts`, lu par `lead-views.ts`. Un champ ajouté dans Réglages se cherche aussitôt : rien
  n'est écrit pour un produit en particulier.
- Une page se trouve par son nom et par ses `words` (`pages.ts`), écrits dans `tr()` pour marcher aussi en anglais.

### Téléphone, clavier, lecture d'écran

- Deux largeurs charnières : 1100 px et 860 px (téléphone). Vérifier à 1440, 1024, 860 et 390 px, sans défilement
  horizontal de la page.
- Cibles de 44 px au doigt, champs à 16 px (déjà fait dans `app.css`). Rien d'important seulement au survol.
- Un vrai `<button>` ou `<a>`, un nom pour chaque bouton sans texte, `aria-pressed` ou `aria-current` sur ce qui est
  choisi, un titre `h1` par page. Le focus reste visible.
- `prefers-reduced-motion` est géré par `app.css`. En JavaScript, un défilement prend `scrollMotion()` (`scroll.ts`), une
  animation regarde `CALM_QUERY` (`viewport.ts`).

### Textes et langues

L'interface est en français et en anglais. Le texte français est la clé : `tr('Garder {name}', { name })`,
`{count:client|clients}` pour l'accord, `plural(n, 'client')`, `quoted()`, `withColon()`, et `trServer()` pour un texte
venu du serveur (`en-server.ts`).

La traduction va dans `locales/en/`, dans le fichier de sa partie : `clients` (liste, conversation), `record` (fiche),
`board`, `find`, `sales`, `settings`, `brand`, `shell` (navigation, ⌘K, connexion), `shared` si deux parties s'en
servent. `legacy` garde les textes d'avant la refonte : on n'y ajoute rien. Une clé n'est écrite qu'une fois.
`pnpm i18n:check` signale ce qui manque et ce qui ne sert plus.

- Dates, nombres, montants : `format.ts` et `clients/words.ts`, ou `formatter(currentLocale())` de `src/shared/base`.
  Jamais `'fr-FR'` ni `Intl` en dur.
- **Des espaces normales partout**, dans le code comme dans les traductions : `tr()`, `withColon()` et `quoted()` posent
  les insécables à l'affichage. Écrites dans la clé, elles la rendraient introuvable. Apostrophe ’ dans ce qui s'affiche.
- On dit « client », jamais « prospect » ni « lead ». En anglais aussi : « client », jamais « customer ».
- Les noms de fichiers, d'adresses et de variables sont en anglais, les commentaires de `src/` en français. Dans `modules/`,
  tout est écrit en anglais, et le français est dans `locales/fr.json`.

### Sécurité

Tout `href` ou `src` construit avec des données venues du web passe par `safeUrl()` ou `instagramHref()`
(`shared/safe-url.ts`). Jamais de `v-html` avec ces données.

## 3. Où sont les choses

```text
src/ui/
  App.vue           la coquille : navigation, compte, bandeaux
  router.ts         les adresses, et celles d'avant qui mènent au bon endroit
  layout/           le menu, gabarits communs, recherche partout (⌘K)
    spaces/         « Tout », et de quoi ranger les espaces
  brand/            le signe, le mot, le combiné, la photo ronde ; guide/ : la page /brand
  clients/          la boîte des clients : liste, conversation, appel, e-mail
    table/ board/   la même liste en tableau, et en étapes
    record/         la fiche d'un client
    import/         ajouter des clients depuis un fichier
  sales/            ventes et devis ; les autres pages viennent des modules
  settings/         tous les réglages
  components/       ce qui sert à plusieurs endroits
  styles/           tokens.css puis app.css
  locales/en/       une traduction par partie
```

Chaque endroit déclare ses adresses dans `routes.ts`, et Ventes et Réglages leur liste de pages dans `pages.ts`.

| Adresse d'un client  | Ce qu'on y trouve                                                            |
| -------------------- | ---------------------------------------------------------------------------- |
| `/clients/12`        | La conversation. `?write=mail` ouvre le message à écrire                     |
| `/clients/12/record` | Sa fiche. `?field=rooms.0.prices.1` mène droit au champ                      |
| `/clients/12/sales`  | Ses ventes. `?new=1` en ouvre une, remplie avec ce qu'on comptait lui vendre |

## 4. Ce qu'on a repris des autres

| Sujet                        | Références                                                                                                                                                                                                                            | Ce qu'on en garde                                                                              |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| La boîte des clients         | [Quo](https://mobbin.com/screens/fb74585a-b354-40fb-a544-542f7ec2a5af), [Intercom](https://mobbin.com/screens/6651eeee-af04-4b98-a423-cd75800b43f1), [HubSpot](https://mobbin.com/screens/f486dfbd-2f24-4bde-9a45-68ab53b8eca5)       | Une conversation par client : appels, e-mails et notes dans le même fil                        |
| Écrire et rappeler plus tard | [Intercom](https://mobbin.com/screens/60778106-fa33-4231-95a2-ce3362d8ff06), [Proton](https://mobbin.com/screens/f26ff84f-4dbe-425e-ae4c-d197ac4dee17), [Front](https://mobbin.com/screens/b1fa7fb0-4b0d-403b-890b-b4d4078ece45)      | « Envoyer et rappeler dans 3 jours » en un geste, des dates dites en mots                      |
| Trouver des clients          | [Wrangle](https://mobbin.com/screens/792ddad9-bfa2-4cbc-bfbe-c34202290737), [Juicebox](https://mobbin.com/screens/90f31e41-5f08-49b7-98bc-0ff16e31fd71), [Wellfound](https://mobbin.com/screens/d74daa56-99f4-453a-8f00-b35df8d85eba) | On demande avec ses mots, on trie un lieu à la fois au clavier, avec la raison de chaque choix |
| Recherche partout            | [Bonsai](https://mobbin.com/screens/dafa190c-f519-489e-a575-6b63716e57d3), [Mistral AI](https://mobbin.com/screens/8450c1c7-7c10-40a3-9af3-c9c234ac4b53)                                                                              | Derniers ouverts, puis actions, puis pages                                                     |
| Chiffres                     | [Pipedrive](https://mobbin.com/screens/b1c356b5-460b-421c-9bfd-f8a72d989e4d), [Pin](https://mobbin.com/screens/760114c0-9a50-4d4e-81d5-851cb24043c1)                                                                                  | Une phrase qui donne la réponse, puis le graphique                                             |

## 5. Décisions

- **Une boîte plutôt que des listes.** Aujourd'hui, Clients, la fiche, les e-mails à envoyer et la session d'appels ne
  sont plus des pages séparées : tout se fait depuis la conversation du client.
- **Un client peut être à rappeler et attendre un e-mail.** Les deux se voient et se notent ensemble. L'étape dit où il en
  est, ce qui est prévu dit quoi faire.
- **L'argent, les prix et les refus sont dans Ventes**, tout ce qui se règle une fois est dans Réglages.
- **Les anciennes adresses mènent toujours au bon endroit** (`router.ts`).
- **La base n'a pas changé.** La refonte ne touche que l'interface ; le serveur renvoie en plus la photo, le contact, la
  capacité et la dernière note de chaque client.
