/**
 * Server messages in French, translated at display time by `trServer`. The `{name}` placeholders recognise values; a
 * message missing here is shown in English.
 */
export const frServer: Readonly<Record<string, string>> = {
  'Host refused: {host}. Add it to ALLOWED_HOSTS if needed.':
    'Hôte refusé : {host}. Ajoute-le à ALLOWED_HOSTS si besoin.',
  'Request refused (X-Decroche header missing)': 'Requête refusée (en-tête X-Decroche manquant)',
  'Request refused (unknown origin)': 'Requête refusée (origine inconnue)',
  'Unknown route': 'Route inconnue',
  'Password too short: at least {minPasswordLength} characters.':
    'Mot de passe trop court : {minPasswordLength} caractères au moins.',
  'Password too long: at most {maxPasswordLength} characters.':
    'Mot de passe trop long : {maxPasswordLength} caractères au plus.',
  'This client is on the “Do not contact” list: {reasons}':
    'Ce client est dans la liste « Ne plus contacter » : {reasons}',
  'Client not found': 'Client introuvable',
  'Suggestion not found: write the suggestions first':
    'Proposition introuvable : rédige les propositions d’abord',
  'Text not found': 'Texte introuvable',
  'No longer assigned to anyone': 'Plus attribué à personne',
  'Product not found': 'Produit introuvable',
  'Note not found': 'Note introuvable',
  'Sale not found': 'Vente introuvable',
  'Payment not found': 'Paiement introuvable',
  'Quote not found': 'Devis introuvable',
  'Status not found': 'Statut introuvable',
  'Choose another status to replace this one.': 'Choisis un autre statut pour remplacer celui-ci.',
  '“{label}” is a built-in status: the app uses it. Rename it or change its colour instead.':
    '« {label} » est un statut de base : l’appli s’en sert. Renomme-le ou change sa couleur plutôt.',
  'Tag not found': 'Tag introuvable',
  'The tag “{label}” already exists.': 'Le tag « {label} » existe déjà.',
  'View not found': 'Vue introuvable',
  'Name required': 'Nom obligatoire',
  'Invalid address': 'Adresse invalide',
  'Password required': 'Mot de passe obligatoire',
  'Email required': 'E-mail obligatoire',
  'Invalid website address': 'Adresse du site invalide',
  'Invalid link': 'Lien invalide',
  'Give each field a name.': 'Donne un nom à chaque champ.',
  'Invalid number: a SIRET has 14 digits, a SIREN 9.':
    'Numéro invalide : un SIRET a 14 chiffres, un SIREN 9.',
  'This number isn’t in the register.': 'Ce numéro est introuvable au registre.',
  'Page on {name}: {listingUrl}': 'Fiche chez {name} : {listingUrl}',
  'Backup not found': 'Sauvegarde introuvable',
  'No file received': 'Aucun fichier reçu',
  'Something is still running ({work}): wait until it finishes before restoring.':
    'Du travail est en cours ({work}) : attends la fin avant de restaurer.',
  'reading websites': 'collecte de sites',
  'sending emails': 'envoi d’e-mails',
  'erasing deleted clients': 'effacement de clients supprimés',
  'reading mailboxes': 'lecture des boîtes',
  'an action in the tool': 'une action dans l’outil',
  'Nothing changed: this backup has no account. {reason}':
    'Rien n’a changé : cette sauvegarde n’a aucun compte. {reason}',
  'Above {amount}, ask an administrator to raise the cap.':
    'Au-dessus de {amount}, demande à un administrateur de relever le plafond.',
  'Already followed by the team': 'Déjà suivi par l’équipe',
  'Page too heavy to read: it has too many elements.':
    'Page trop lourde à lire : elle a trop d’éléments.',
  'Page too complex to read: its elements are nested too deeply.':
    'Page trop compliquée à lire : ses éléments sont trop imbriqués.',
  'The email went out, but I couldn’t prepare the next ones: sending is stopped.':
    'L’e-mail est parti, mais je n’ai pas pu préparer la suite : les envois sont arrêtés.',
  'unknown sender': 'expéditeur inconnu',
  'OpenAI isn’t connected: add your key first.':
    'OpenAI n’est pas branché : ajoute d’abord ta clé.',
  'Candidate not found': 'Candidat introuvable',
  'Value can’t be read for this type: {body}': 'Valeur illisible pour ce type : {body}',
  'Log in to continue.': 'Connecte-toi pour continuer.',
  'Administrators only.': 'Réservé aux administrateurs.',
  'Too many attempts. Try again in a few minutes.':
    'Trop d’essais. Réessaie dans quelques minutes.',
  'Invalid data — {details}': 'Données invalides — {details}',
  'Invalid ID': 'Identifiant invalide',
  'File too large': 'Fichier trop lourd',
  'Unreadable request': 'Requête illisible',
  'Internal server error. Try again.': 'Erreur interne du serveur. Réessaie.',
  'website address can’t be read: {website}': 'adresse de site illisible : {website}',
  'no name, website, email or phone': 'ni nom, ni site, ni e-mail, ni téléphone',
  '{reason}, client no. {id}': '{reason}, prospect n° {id}',
  'Unknown status: reload the page.': 'Statut inconnu : recharge la page.',
  'Callback date required': 'Date de rappel obligatoire',
  'Invalid action': 'Action invalide',
  'Fill in or extract the profile before generating the texts.':
    'Remplis ou extrais la fiche avant de générer les textes.',
  'Unknown type of text': 'Type de texte inconnu',
  'The call script can’t be sent.': "Le script d'appel ne s'envoie pas.",
  'Their emails are waiting for your OK: remove them first to write to them yourself.':
    'Ses e-mails attendent ton accord : retire-les d’abord pour lui écrire à la main.',
  'Their emails go out on their own: stop them first to write to them yourself.':
    'Ses e-mails partent tout seuls : arrête d’abord les envois pour lui écrire à la main.',
  'Only the first message of the “Contact form” track goes through the website.':
    'Seul le premier message du parcours « Formulaire de contact » passe par le site.',
  'through the website’s contact form': 'via le formulaire de contact du site',
  'This client doesn’t want to be contacted any more: the follow-ups stay stopped.':
    'Ce client ne veut plus être contacté : les relances restent arrêtées.',
  'Asked by the client': 'Demande du client',
  'Instruction: at most {ruleMaxLength} characters':
    'Consigne : {ruleMaxLength} caractères au plus',
  'Display name required': 'Nom affiché obligatoire',
  'Password too short': 'Mot de passe trop court',
  'Mailbox not found': 'Boîte introuvable',
  'Give the product a name.': 'Donne un nom au produit.',
  'Invalid date': 'Date invalide',
  'Describe what is being sold.': 'Décris ce qui est vendu.',
  'Add at least one line.': 'Ajoute au moins une ligne.',
  'Enter your name.': 'Indique ton nom.',
  'Enter your address.': 'Indique ton adresse.',
  'Enter your SIRET.': 'Indique ton SIRET.',
  'The PDF can’t be created: Chromium is missing on the server.':
    'Le PDF ne peut pas être créé : Chromium manque sur le serveur.',
  'Client {leadId}': 'Client {leadId}',
  'Enter an amount.': 'Indique un montant.',
  'Enter the client’s name.': 'Indique le nom du client.',
  'First fill in your address in “My details”.':
    'Renseigne d’abord ton adresse dans « Mes coordonnées ».',
  'Give the status a name.': 'Donne un nom au statut.',
  'Invalid colour': 'Couleur invalide',
  'Give the tag a name.': 'Donne un nom au tag.',
  'Log in with an account to save views.': 'Connecte-toi avec un compte pour enregistrer des vues.',
  'No filter matches. Try searching the records instead.':
    'Aucun filtre ne correspond. Essaie la recherche dans les fiches.',
  'Give the view a name.': 'Donne un nom à la vue.',
  'This link is already on the profile.': 'Ce lien est déjà sur la fiche.',
  'This address is already on the profile.': 'Cette adresse est déjà sur la fiche.',
  'At most {maxEmails} addresses.': '{maxEmails} adresses au plus.',
  'At most {maxOtherWebsites} links besides the main website.':
    '{maxOtherWebsites} liens au plus en dehors du site principal.',
  'Email not found': 'E-mail introuvable',
  'Emails not found': 'Envois introuvables',
  'Incorrect email or password.': 'E-mail ou mot de passe incorrect.',
  'The first account already exists.': 'Le premier compte existe déjà.',
  'At least one active administrator must remain.':
    'Il faut garder au moins un administrateur actif.',
  'Current password is incorrect.': 'Mot de passe actuel incorrect.',
  'Unknown account.': 'Compte inconnu.',
  'This account is deactivated.': 'Ce compte est désactivé.',
  'Account not found': 'Compte introuvable',
  'An account with this email already exists.': 'Un compte existe déjà avec cet e-mail.',
  'GPT-6 Luna (fast, low cost)': 'GPT-6 Luna (rapide, économique)',
  'GPT-6.1 Terra (writing)': 'GPT-6.1 Terra (rédaction)',
  'GPT-6.2 Sol (all-round, agents)': 'GPT-6.2 Sol (polyvalent, agents)',
  'GPT-6.3 Astra (most capable)': 'GPT-6.3 Astra (le plus capable)',
  'Unknown provider': 'Fournisseur inconnu',
  'Model: text expected': 'Modèle : texte attendu',
  'Model: ID expected': 'Modèle : identifiant attendu',
  'Model: at most 100 characters': 'Modèle : 100 caractères au plus',
  'Model: letters, digits and . _ - : / only': 'Modèle : lettres, chiffres et . _ - : / seulement',
  'Your OpenAI key is missing: add it in Settings, Models and budget.':
    'Il manque ta clé OpenAI : ajoute-la dans Réglages, Modèles et budget.',
  'OpenAI key refused: change it in Settings, Models and budget.':
    'Clé OpenAI refusée : change-la dans Réglages, Modèles et budget.',
  'OpenAI rate limit or credit reached: try again in a minute or check your credit.':
    'Limite de débit ou crédit OpenAI atteint : réessaie dans une minute ou vérifie ton crédit.',
  'OpenAI API error ({status}): {message}': "Erreur de l'API OpenAI ({status}) : {message}",
  'Couldn’t call OpenAI: {message}': 'Appel à OpenAI impossible : {message}',
  'Unknown key.': 'Clé inconnue.',
  'This key was refused: check that you copied all of it.':
    'Cette clé est refusée : vérifie que tu l’as copiée en entier.',
  'OpenAI refused to process this content.': 'OpenAI a refusé de traiter ce contenu.',
  'OpenAI’s response was cut off (max_output_tokens reached).':
    'Réponse d’OpenAI tronquée (max_output_tokens atteint).',
  'Unreadable response from OpenAI (invalid JSON).': 'Réponse d’OpenAI illisible (JSON invalide).',
  'Unreadable response from OpenAI (doesn’t match the expected format).':
    'Réponse d’OpenAI illisible (ne respecte pas le schéma attendu).',
  'OpenAI refused to process this request.': 'OpenAI a refusé de traiter cette demande.',
  'OpenAI returned no result ({name}).': "OpenAI n'a pas rendu de résultat ({name}).",
  'OpenAI didn’t finish within {maxRequests} requests ({name}).':
    "OpenAI n'a pas terminé en {maxRequests} requêtes ({name}).",
  'This file isn’t a database from the prospecting tool (or it is damaged).':
    "Ce fichier n'est pas une base de l'outil de prospection (ou il est abîmé).",
  'Valid until {format}': 'Valable jusqu’au {format}',
  'Claude key refused: change it in Settings, Models and budget.':
    'Clé Claude refusée : change-la dans Réglages, Modèles et budget.',
  'Claude rate limit reached: try again in a minute.':
    'Limite de débit Claude atteinte : réessaie dans une minute.',
  'Claude API error ({status}): {message}': "Erreur de l'API Claude ({status}) : {message}",
  'Claude’s response was cut off before the end: try again, or report it if it keeps happening.':
    'Réponse de Claude coupée avant la fin : réessaie, ou signale-le si ça se répète.',
  'Couldn’t call Claude: {message}': 'Appel à Claude impossible : {message}',
  'Your Claude key is missing: add it in Settings, Models and budget.':
    'Il manque ta clé Claude : ajoute-la dans Réglages, Modèles et budget.',
  'Claude refused to process this content.': 'Claude a refusé de traiter ce contenu.',
  'Claude’s response was cut off (max_tokens reached).':
    'Réponse de Claude tronquée (max_tokens atteint).',
  'Unreadable response from Claude (doesn’t match the expected format).':
    'Réponse de Claude illisible (ne respecte pas le schéma attendu).',
  'Website unreadable: {message}': 'Site illisible : {message}',
  'No employees': 'Aucun salarié',
  '1 or 2 employees': '1 ou 2 salariés',
  '3 to 5 employees': '3 à 5 salariés',
  '6 to 9 employees': '6 à 9 salariés',
  '10 to 19 employees': '10 à 19 salariés',
  '20 to 49 employees': '20 à 49 salariés',
  '50 to 99 employees': '50 à 99 salariés',
  '100 to 199 employees': '100 à 199 salariés',
  '200 to 249 employees': '200 à 249 salariés',
  '250 to 499 employees': '250 à 499 salariés',
  '500 to 999 employees': '500 à 999 salariés',
  '1,000 to 1,999 employees': '1 000 à 1 999 salariés',
  '2,000 to 4,999 employees': '2 000 à 4 999 salariés',
  '5,000 to 9,999 employees': '5 000 à 9 999 salariés',
  '10,000 employees or more': '10 000 salariés ou plus',
  'Non-profit association': 'Association',
  'Sole trader': 'Entreprise individuelle',
  'The public register isn’t responding. Try again in a moment.':
    'Le registre public ne répond pas. Réessaie dans un moment.',
  '{providerLabel} isn’t connected: add your key first.':
    '{providerLabel} n’est pas branché : ajoute d’abord ta clé.',
  'Already in your clients (no. {id}{part})': 'Déjà dans tes clients (n° {id}{part})',
  'Already rejected in another search (“{name}”)':
    'Déjà écarté dans une autre recherche (« {name} »)',
  'Do not contact: {blocked}': 'Ne plus contacter : {blocked}',
  'Already in your clients (no. {id}, {reason})': 'Déjà dans tes clients (n° {id}, {reason})',
  'Same business as “{name}” in this search':
    'Même établissement que « {name} » dans cette recherche',
  'Invalid phone: {detail}.': 'Téléphone invalide : {detail}.',
  '{label}: verification {done} / {items}': '{label} : vérification {done} / {items}',
  Resuming: 'Reprise',
  'Round {round}: looking for candidates ({qualified} / {target} found)':
    'Tour {round} : recherche de candidats ({qualified} / {target} trouvés)',
  'Round {round}': 'Tour {round}',
  'Target not reached: {qualified} of {target} (no new candidates left). Try “Find more” or widen the area.':
    'Objectif non atteint : {qualified} sur {target} (plus de nouveaux candidats). Essaie « En trouver d’autres » ou élargis la zone.',
  'Second check finished: {failed} candidate(s) still with errors.':
    'Revérification terminée : {failed} {failed:candidat|candidats} encore en erreur.',
  'Found by the search “{prompt}”{part}.': 'Trouvé par la recherche « {prompt} »{part}.',
  'Claude refused to process this request.': 'Claude a refusé de traiter cette demande.',
  'Claude returned no result ({name}).': "Claude n'a pas rendu de résultat ({name}).",
  'Claude didn’t finish within {maxRequests} requests ({name}).':
    "Claude n'a pas terminé en {maxRequests} requêtes ({name}).",
  'Timed out': 'Délai dépassé',
  'No website to read: add it or fill in the profile by hand.':
    'Pas de site web à lire : ajoute-le ou remplis la fiche à la main.',
  'The website has almost no readable text (JavaScript or protected site): fill in the profile by hand.':
    'Le site ne contient presque pas de texte lisible (site en JavaScript ou protégé) : remplis la fiche à la main.',
  'Extracting the profile with Claude': 'Extraction de la fiche avec Claude',
  'Checking the SIRET': 'Vérification du SIRET',
  'Looking for its company': 'Recherche de son entreprise',
  'Waiting for extraction': "En attente d'extraction",
  'Too many instructions: keep at most {maxStoredRules}.':
    'Trop de consignes : garde-en {maxStoredRules} au plus.',
  'Already {maxStoredRules} instructions: remove one before adding more.':
    'Déjà {maxStoredRules} consignes : retires-en une avant d’en ajouter.',
  'MAILBOX_ENCRYPTION_KEY is missing: generate it with `openssl rand -hex 32` and add it to the server’s environment.':
    'MAILBOX_ENCRYPTION_KEY manque : génère-la avec `openssl rand -hex 32` et ajoute-la aux variables du serveur.',
  'MAILBOX_ENCRYPTION_KEY is invalid: 64 hexadecimal characters expected (`openssl rand -hex 32`).':
    'MAILBOX_ENCRYPTION_KEY invalide : 64 caractères hexadécimaux attendus (`openssl rand -hex 32`).',
  'Saved password can’t be read: enter it again.':
    'Mot de passe enregistré illisible : ressaisis-le.',
  'Saved password can’t be decrypted: has MAILBOX_ENCRYPTION_KEY changed? Enter the mailbox password again.':
    'Mot de passe enregistré indéchiffrable : MAILBOX_ENCRYPTION_KEY a changé ? Ressaisis le mot de passe de la boîte.',
  'Invalid mailbox address.': 'Adresse de la boîte invalide.',
  'This mailbox is already saved.': 'Cette boîte est déjà enregistrée.',
  'Credentials refused: check the address and the password (an app password with Google).':
    'Identifiants refusés : vérifie l’adresse et le mot de passe (chez Google, un mot de passe d’application).',
  'Timed out: server unreachable.': 'Délai dépassé : serveur injoignable.',
  'SMTP connection successful ({host}:465).': 'Connexion SMTP réussie ({host}:465).',
  'IMAP connection successful ({host}:993), {count} message(s) in the inbox.':
    'Connexion IMAP réussie ({host}:993), {count} {count:message|messages} dans la boîte de réception.',
  'Invalid test address.': 'Adresse de test invalide.',
  'This address belongs to a client: the test only goes to an address of yours.':
    'Cette adresse est celle d’un client : le test ne part qu’à une adresse à toi.',
  'Test email not found': 'E-mail de test introuvable',
  'Couldn’t send the test: {connectionError}': 'Envoi du test impossible : {connectionError}',
  'Inbox not found': 'Boîte de réception introuvable',
  'Unexpected manual send': 'Envoi manuel inattendu',
  '{textKind} · {subject} · from {address}': '{textKind} · {subject} · depuis {address}',
  'Connection lost while sending: check in the mailbox’s “Sent” folder whether it went out, otherwise “Try again”.':
    'Connexion coupée pendant l’envoi : vérifie dans « Messages envoyés » de la boîte s’il est parti, sinon « Réessayer ».',
  'Sending interrupted by a restart: check in the mailbox’s “Sent” folder whether it went out, otherwise “Try again”.':
    'Envoi interrompu par un redémarrage : vérifie dans « Messages envoyés » de la boîte s’il est parti, sinon « Réessayer ».',
  'They are at the step “{statusLabel}”.': 'Il est à l’étape « {statusLabel} ».',
  'They’re already a client.': 'C’est déjà un client.',
  'On the “Do not contact” list: {blocked}.': 'Dans « Ne plus contacter » : {blocked}.',
  'Their emails are already queued or going out.':
    'Ses e-mails sont déjà prêts ou en train de partir.',
  'The first email was already sent by hand. Send the next ones yourself, from their conversation.':
    'Le premier e-mail est déjà parti à la main. Envoie les suivants toi-même, depuis sa conversation.',
  'First choose a version of: {missing}.': 'Choisis d’abord une version de : {missing}.',
  'The first message gets pasted into the form on their website. Send the next ones by hand, from their conversation.':
    'Le premier message se colle dans le formulaire de son site. Les suivants s’envoient à la main, depuis sa conversation.',
  'Emails go out after a good call. Call them, or say where you stand in the message menu: “Asked me for an email” or “Never spoken on the phone”.':
    'Les e-mails partent après un appel positif. Appelle-le, ou dis où vous en êtes dans le menu des messages : « M’a demandé un e-mail » ou « Jamais eu au téléphone ».',
  'Four emails to {to}, waiting for approval': 'Quatre e-mails à {to}, en attente de validation',
  'This email is no longer waiting for approval.': 'Cet e-mail n’attend plus de validation.',
  'These emails no longer need your OK.': 'Ces e-mails n’attendent plus ton accord.',
  'No sending mailbox is on: add one in Settings, “Sending mailboxes”.':
    'Aucune boîte d’envoi allumée : ajoute-en une dans Réglages, « Boîtes d’envoi ».',
  'No sending slot in the next 30 days: check the sending window and the caps.':
    'Aucun créneau d’envoi dans les 30 prochains jours : vérifie la fenêtre d’envoi et les plafonds.',
  '{part}From {address}, first email scheduled for {p}':
    '{part}Depuis {address}, premier envoi prévu le {p}',
  'This email has already gone out or been stopped.': 'Cet e-mail est déjà parti ou arrêté.',
  'This email hasn’t failed.': 'Cet e-mail n’est pas en échec.',
  'The emails stopped for another reason: they don’t start again.':
    'Les envois se sont arrêtés pour une autre raison : ils ne reprennent pas.',
  'The mailbox that sent these emails was deleted.':
    'La boîte qui envoyait ces e-mails a été supprimée.',
  'No sending slot in the next 30 days.': 'Aucun créneau d’envoi dans les 30 prochains jours.',
  'No sending slot for the next follow-up': 'Aucun créneau d’envoi pour la relance suivante',
  'No reply: to call': 'Aucune réponse : à appeler',
  'All four emails have gone out, no reply': 'Les quatre e-mails sont partis, sans réponse',
  'Replied “stop” to an email': 'A répondu « stop » à un e-mail',
  'Invalid address (email returned)': 'Adresse invalide (e-mail revenu)',
  '{label}: time in “HH:MM” format expected': '{label} : heure « HH:MM » attendue',
  'Daily cap: whole number expected': 'Plafond par jour : nombre entier attendu',
  'Daily cap: at least 1': 'Plafond par jour : 1 au moins',
  'Daily cap: at most 100 (beyond that, Google suspends the mailbox)':
    'Plafond par jour : 100 au plus (au-delà, Google suspend la boîte)',
  'Warm-up: at most 30 days': 'Montée en charge : 30 jours au plus',
  'Minimum gap: whole number of minutes': 'Écart minimal : nombre entier de minutes',
  'Minimum gap: at least 1 minute': 'Écart minimal : 1 minute au moins',
  'Minimum gap: at most 120 minutes': 'Écart minimal : 120 minutes au plus',
  'Wait after the last message: whole number of days':
    'Attente après le dernier message : nombre entier de jours',
  'Wait after the last message: at least 1 day':
    'Attente après le dernier message : 1 jour au moins',
  'Wait after the last message: at most 30 days':
    'Attente après le dernier message : 30 jours au plus',
  'The sending window must end after it starts.':
    'La fin de la fenêtre d’envoi doit suivre son début.',
  'responds with HTTP {status} (probably anti-bot protection)':
    'répond avec HTTP {status} (protection anti-robots probable)',
  'National number from an unsupported country ({upper}): to check':
    'Numéro national d’un pays non pris en charge ({upper}) : à vérifier',
  '{nanp} number, business in {upper}': 'Numéro {nanp}, établissement {upper}',
  '{phoneCountry} dialling code, business in {upper}':
    'Indicatif {phoneCountry}, établissement {upper}',
  'Sound recording and music publishing': 'Enregistrement sonore et édition musicale',
  'Operation of arts venues': 'Gestion de salles de spectacles',
  'Bars and pubs': 'Débits de boissons',
  'Cultural education': 'Enseignement culturel',
  'Valid email (server {mx} found)': 'E-mail valide (serveur {mx} trouvé)',
  'Email with no mail server ({domain}): invalid':
    'E-mail sans serveur de messagerie ({domain}) : invalide',
  'Invalid email: {detail}': 'E-mail invalide : {detail}',
  'Not verified: {label}': 'Non vérifié : {label}',
  '{label}: no ({evidence})': '{label} : non ({evidence})',
  'Criterion not met: {criterion}': 'Critère non rempli : {criterion}',
  'Company closed in the register{part}': 'Entreprise fermée au registre{part}',
  'Company with the same name closed in the register{part}: to confirm':
    'Entreprise homonyme fermée au registre{part} : à confirmer',
  'Company active in the register{part}': 'Entreprise active au registre{part}',
  'Website unreachable ({detail})': 'Site injoignable ({detail})',
  'Website unreachable ({detail}) and no other evidence that it exists':
    'Site injoignable ({detail}) et aucune autre preuve d’existence',
  'Valid phone ({e164})': 'Téléphone valide ({e164})',
  'Invalid phone: {detail}': 'Téléphone invalide : {detail}',
  'Score {score} below the threshold ({threshold})': 'Score {score} sous le seuil ({threshold})',
  'File too large ({declared} bytes)': 'Fichier trop lourd ({declared} octets)',
  'File too large (over {maxBytes} bytes)': 'Fichier trop lourd (plus de {maxBytes} octets)',
  'Timed out ({fetchTimeoutMs} s): {href}': 'Délai dépassé ({fetchTimeoutMs} s) : {href}',
  'Couldn’t connect: {href}': 'Connexion impossible : {href}',
  'Redirect with no destination: {href}': 'Redirection sans destination : {href}',
  'HTTP {status}: {href}': 'HTTP {status} : {href}',
  'Content type refused ({contentType}): {href}': 'Type de contenu refusé ({contentType}) : {href}',
  'Too many redirects: {rawUrl}': 'Trop de redirections : {rawUrl}',
  'timed out ({timeoutMs} s)': 'délai dépassé ({timeoutMs} s)',
  'too many redirects': 'trop de redirections',
  'Reading the home page': "Lecture de la page d'accueil",
  'Reading the pages ({index}/{links})': 'Lecture des pages ({index}/{links})',
  'Invalid address: {raw}': 'Adresse invalide : {raw}',
  'Scheme refused: {protocol}': 'Schéma refusé : {protocol}',
  'Credentials in the URL are refused': 'Identifiants dans l’URL refusés',
  'Port refused: {port}': 'Port refusé : {port}',
  'Private address refused: {host}': 'Adresse privée refusée : {host}',
  'Domain not found: {host}': 'Domaine introuvable : {host}',
  'The domain {host} points to a private address':
    'Le domaine {host} pointe vers une adresse privée',
  'Choose or write this email first.': 'Choisis ou rédige cet e-mail d’abord.',
  'I don’t have their email address: add it to their profile.':
    'Je n’ai pas son adresse e-mail : ajoute-la à sa fiche.',
  'Search cap: number expected': 'Plafond de la recherche : nombre attendu',
  'Search cap: at least $0.10': 'Plafond de la recherche : 0,10 $ au moins',
  'Search cap: at most $1,000': 'Plafond de la recherche : 1 000 $ au plus',
  '{label}: number of days expected': '{label} : nombre de jours attendu',
  '{label}: whole number of days expected': '{label} : nombre entier de jours attendu',
  '{label}: at least 1 day': '{label} : 1 jour au moins',
  '{label}: at most 90 days': '{label} : 90 jours au plus',
  'Monthly budget: number expected': 'Budget du mois : nombre attendu',
  'Monthly budget: at least $0': 'Budget du mois : 0 $ au moins',
  'Monthly budget: at most $100,000': 'Budget du mois : 100 000 $ au plus',
  'Cap per search: number expected': 'Plafond par recherche : nombre attendu',
  'Cap per search: at least $0.10': 'Plafond par recherche : 0,10 $ au moins',
  'Cap per search: at most $1,000': 'Plafond par recherche : 1 000 $ au plus',
  'Dollar → euro rate: number expected': 'Taux dollar → euro : nombre attendu',
  'Dollar → euro rate: at least 0.1': 'Taux dollar → euro : 0,1 au moins',
  'Dollar → euro rate: at most 10': 'Taux dollar → euro : 10 au plus',
  'Qualification threshold: number expected': 'Seuil de qualification : nombre attendu',
  'Qualification threshold: whole number expected':
    'Seuil de qualification : nombre entier attendu',
  'Qualification threshold: at least 0': 'Seuil de qualification : 0 au moins',
  'Qualification threshold: at most 100': 'Seuil de qualification : 100 au plus',
  'Currency: USD or EUR expected': 'Monnaie : USD ou EUR attendu',
  'Site closed or company dissolved in the register':
    'Établissement fermé ou entreprise cessée au registre',
  'Different official name: “{officialName}”': 'Nom officiel différent : « {officialName} »',
  'Different city in the register: “{address}”': 'Ville différente au registre : « {address} »',
  'API Recherche d’entreprises unreachable': 'API Recherche d’entreprises injoignable',
  'Unexpected response from API Recherche d’entreprises':
    'Réponse inattendue de l’API Recherche d’entreprises',
  'Number not found in the register': 'Numéro introuvable au registre',
  'Area not found on OpenStreetMap: “{query}”.':
    'Zone introuvable sur OpenStreetMap : « {query} ».',
  'DuckDB unavailable: {part}': 'DuckDB indisponible : {part}',
  'Query interrupted after {round} s': 'Requête interrompue après {round} s',
  'Already in your clients (no. {id})': 'Déjà dans tes clients (n° {id})',
  'Already found by search no. {search_id}': 'Déjà trouvé par la recherche n° {search_id}',
  'Couldn’t locate the area: {error}': 'Géocodage impossible : {error}',
  'Area too large ({areaSpanDegrees}° > {maxAreaDegrees}°): give a city or a department':
    'Zone trop large ({areaSpanDegrees}° > {maxAreaDegrees}°) : précise une ville ou un département',
  'answer from {fetchedAt} reused': 'réponse du {fetchedAt} réutilisée',
  'Free sources: looking for candidates ({source})':
    'Sources gratuites : recherche de candidats ({source})',
  'Already in this search (“{name}”): sources added':
    'Déjà dans cette recherche (« {name} ») : sources ajoutées',
  'Open data: {facts}': 'Données ouvertes : {facts}',
  'No name': 'Sans nom',
  'Closed according to {part}': 'Fermé selon {part}',
  '{elements} OSM items': '{elements} éléments OSM',
  'release {release}, no files': 'publication {release}, aucun fichier',
  'release {release}, {files} file(s) read':
    'publication {release}, {files} {files:fichier lu|fichiers lus}',
  'Area too large for Sirene ({departements} departments).':
    'Zone trop large pour Sirene ({departements} départements).',
  '{requests} request(s), departments {departements}{part}':
    '{requests} {requests:requête|requêtes}, départements {departements}{part}',
  'Action not found': 'Action introuvable',
  'Already undone.': 'C’est déjà annulé.',
  'You’ve logged something else for this client since: undo that first.':
    'Tu as noté autre chose depuis pour ce client : annule-le d’abord.',
  'This client has changed step since: change it by hand.':
    'Ce client a changé d’étape depuis : change-la à la main.',
  '{unclear} uncertain criteria': '{unclear} critères incertains',
  'From {address}, first email scheduled for {date}':
    'Depuis {address}, premier envoi prévu le {date}',
  'Company active in the register': 'Entreprise active au registre',
  'Valid phone': 'Téléphone valide',
  'Valid email': 'E-mail valide',
  Other: 'Autre',
  'Nice view': 'Vue',
  'Wi-Fi': 'Wi-Fi',
  Tables: 'Tables',
  Microphone: 'Micro',
  Catering: 'Restauration',
  'Emails stopped': 'Envois arrêtés',
  'Invalid email address': 'Adresse e-mail invalide',
  'The highest price has to be above the lowest one.':
    'Le prix maximum doit dépasser le prix minimum.',
  'couldn’t connect': 'connexion impossible',
  'Waiting to be read': 'En attente de collecte',
  'same website ({value})': 'même site ({value})',
  'same email ({value})': 'même e-mail ({value})',
  'same phone number ({value})': 'même téléphone ({value})',
  '{address}: A message from {from} couldn’t be read: open it in the mailbox.':
    '{address} : Un message de {from} n’a pas pu être lu : ouvre-le dans la boîte.',
  'This month’s AI budget is used up, Claude and OpenAI included ({spentUsd} spent out of {budgetUsd}). Raise it in Settings, “Models and budget”, or wait until next month.':
    'Budget IA du mois atteint, Claude et OpenAI compris ({spentUsd} dépensés sur {budgetUsd}). Augmente-le dans Réglages, « Modèles et budget », ou attends le mois prochain.',
  'Search cap reached ({cost} spent out of {cap}). Raise this search’s cap on its page, then restart it.':
    'Plafond de la recherche atteint ({cost} dépensés sur {cap}). Relève le plafond de cette recherche sur sa page, puis relance-la.',
  '{unclear} uncertain criterion': '{unclear} critère incertain',
  'Test mode · From {address}, first email scheduled for {date}':
    'Mode essai · Depuis {address}, premier envoi prévu le {date}',
  'Company with the same name closed in the register: to confirm':
    'Entreprise homonyme fermée au registre : à confirmer',
  'Website unreachable and no other evidence that it exists':
    'Site injoignable et aucune autre preuve d’existence',
  'Email with no mail server: invalid': 'E-mail sans serveur de messagerie : invalide',
  'server/index.ts doesn’t export a module': 'server/index.ts n’exporte pas de module',
  'its id (“{id}”) isn’t the folder name': 'son identifiant (« {id} ») n’est pas le nom du dossier',
  'Module not found': 'Module introuvable',
  '“{name}” needs this module: turn it off first.':
    '« {name} » a besoin de ce module : éteins-le d’abord.',
  'These modules depend on each other in a loop.':
    'Ces modules dépendent l’un de l’autre en boucle.',
  'Invalid module id: {id}': 'Identifiant de module invalide : {id}',
  'It needs the “{id}” module, which isn’t installed.':
    'Il a besoin du module « {id} », qui n’est pas installé.',
  'This module is off.': 'Ce module est éteint.',
  'This address isn’t valid.': 'Cette adresse n’est pas valable.',
  'Give the address without “?” or “#”.': 'Donne l’adresse sans « ? » ni « # ».',
  'The address must start with https://': 'L’adresse doit commencer par https://',
  'The “{name}” module isn’t answering.': 'Le module « {name} » ne répond pas.',
  'The “{name}” module answered with an error (HTTP {status}).':
    'Le module « {name} » a répondu une erreur (HTTP {status}).',
  'Unexpected answer from the “{name}” module: {field} {message}':
    'Réponse inattendue du module « {name} » : {field} {message}',
  'A “{id}” module is already installed.': 'Un module « {id} » est déjà installé.',
  'This module now asks for other permissions: read them again.':
    'Ce module demande maintenant d’autres droits : relis-les.',
  'This address now answers for another module ({id}).':
    'Cette adresse répond maintenant pour un autre module ({id}).',
  'The kind {id} is reserved.': 'Le type {id} est réservé.',
  'Field {id}: letters, digits and _, 23 at most.':
    'Champ {id} : lettres, chiffres et _, 23 au plus.',
  'Field {id}: no choices.': 'Champ {id} : aucun choix.',
  'Is the kind of company you’re looking for': 'Correspond au type d’entreprise cherché',
  'Their business is the one you asked for.': 'Son activité est bien celle de ta demande.',
  'The right kind of company': 'Le bon type d’entreprise',
  'Not the kind of company you’re looking for': 'Pas le type d’entreprise cherché',
  'Not sure it’s the right kind of company': 'Pas sûr que ce soit le bon type d’entreprise',
  'Check on their website what they really do.': 'Regarde sur son site ce qu’elle fait vraiment.',
  'Off target: not the kind of company you’re looking for':
    'Hors cible : ce n’est pas le type d’entreprise cherché',
  Company: 'Entreprise',
  Companies: 'Entreprises',
  'I no longer know what to put for {token}: remove it from the email, or turn its module back on.':
    'Je ne sais plus remplacer {token} : retire-le de l’e-mail, ou rallume son module.',
  'A message from {from} couldn’t be read: open it in the mailbox.':
    'Un message de {from} n’a pas pu être lu : ouvre-le dans la boîte.',
  'Restaurants around Melbourne that do catering, with at least 40 seats':
    'Des restaurants autour de Lyon qui font traiteur, avec au moins 40 couverts',
  'Independent garages in Newcastle': 'Des garages indépendants à Nantes',
  'Architecture firms in Sydney': 'Des cabinets d’architectes à Paris',
  'An item is listed twice.': 'Un élément est cité deux fois.',
  'This module has no settings.': 'Ce module n’a pas de réglage.',
  '“{label}”: this value isn’t valid.': '« {label} » : cette valeur ne convient pas.',
  'Sign in with an account.': 'Connecte-toi avec un compte.',
  'This mailbox is no longer active: pick another one.':
    'Cette boîte d’envoi n’est plus en service : choisis-en une autre.',
  'This message is already linked to a client.': 'Ce message est déjà rattaché à un client.',
  'This message is no longer linked to this client.': 'Ce message n’est plus rattaché à ce client.',
  'This client already has {MAX_EMAILS} addresses: remove one first.':
    'Sa fiche a déjà {MAX_EMAILS} adresses : retires-en une d’abord.',
  'An email is already going out.': 'Un e-mail est déjà en train de partir.',
  'Connection lost while sending: it may have gone out. Check whether it arrived before trying again.':
    'Connexion coupée pendant l’envoi : il est peut-être parti. Regarde s’il est arrivé avant de recommencer.',
  'The email didn’t go out: {reason}': 'L’e-mail n’est pas parti : {reason}',
  'The email went out, but I couldn’t add it to the conversation: don’t send it again.':
    'L’e-mail est parti, mais je n’ai pas pu le noter dans la conversation : ne le renvoie pas.',
  'Invalid sign-in address.': 'Adresse de connexion invalide.',
  'The server refuses to send from this address: check that it is an alias of the sign-in mailbox.':
    'Le serveur refuse d’envoyer depuis cette adresse : vérifie que c’est bien un alias de la boîte de connexion.',
  'Signature too large: use lighter images': 'Signature trop lourde : allège ses images',
  'They replied: answer them before following up.':
    'Il t’a répondu : réponds-lui avant de le relancer.',
  'There is no follow-up to send to this client.': 'Il n’y a pas de relance à envoyer à ce client.',
  'Can’t read the mailbox right now: {reason}': 'Boîte illisible pour l’instant : {reason}',
  '{host} redirects to an address that can’t be read.':
    '{host} renvoie vers une adresse illisible.',
  '{host} redirects to another site ({next}): your key isn’t sent there. Write the right address directly.':
    '{host} renvoie vers un autre site ({next}) : ta clé n’y est pas envoyée. Écris directement la bonne adresse.',
  '{host} redirects to another address. Write the right one directly.':
    '{host} renvoie vers une autre adresse. Écris directement la bonne.',
  '{host} redirects elsewhere, without saying where.': '{host} renvoie ailleurs, sans dire où.',
  '{host} answered with an error (HTTP {status}).': '{host} a répondu une erreur (HTTP {status}).',
  '{host} didn’t answer in JSON.': '{host} n’a pas répondu en JSON.',
  '{host} takes too long to answer.': '{host} met trop de temps à répondre.',
  '{host} doesn’t answer.': '{host} ne répond pas.',
  'Too many redirects.': 'Trop de redirections.',
  'This message is no longer in your mailbox.': 'Ce message n’est plus dans ta boîte.',
  'Attachment not found': 'Pièce jointe introuvable',
  'Someone else already follows this client.': 'Quelqu’un d’autre suit déjà ce client.',
  'This message has no address to reply to.': 'Ce message n’a pas d’adresse à qui répondre.',
  'Choose one of your active addresses to write from.':
    'Choisis une de tes adresses en service pour écrire.',
  'I need the address to write to.': 'Il me faut l’adresse à qui écrire.',
  'Your email needs a subject.': 'Il manque l’objet de ton e-mail.',
  'This sender’s images are hidden.': 'Les images de cet expéditeur sont masquées.',
  'Add “clients:write” to permissions to link an email.':
    'Ajoute « clients:write » à permissions pour rattacher un e-mail.',
  'Add “mail:read” to permissions to open an attachment.':
    'Ajoute « mail:read » à permissions pour ouvrir une pièce jointe.',
  Price: 'Tarif',
  Bar: 'Bar',
  Features: 'Caractéristiques',
  Toilets: 'Toilettes',
  Kitchen: 'Cuisine',
  'Step-free access': 'Accès de plain-pied',
  Lift: 'Ascenseur',
  Soundproofed: 'Insonorisé',
  'Natural light': 'Lumière naturelle',
  'Outdoor space or terrace': 'Extérieur ou terrasse',
  Parking: 'Parking',
  'Air conditioning': 'Climatisation',
  Heating: 'Chauffage',
  Cloakroom: 'Vestiaire',
  'Wheelchair accessible': 'Accessible en fauteuil roulant',
  Amenities: 'Équipements',
  Chairs: 'Chaises',
  'Speakers or sound system': 'Enceintes ou sonorisation',
  'Projector and screen': 'Vidéoprojecteur et écran',
  Lighting: 'Éclairage',
  Stage: 'Scène',
  'Dance floor': 'Piste de danse',
  'On-site catering': 'Restauration sur place',
  'Outside caterers allowed': 'Traiteur extérieur autorisé',
  'No smoking': 'Non-fumeur',
  'Outdoor smoking area': 'Espace fumeur extérieur',
  'Dedicated smoking area': 'Espace fumeur dédié',
  'Smoking allowed': 'Fumeur',
  'Meeting not found': 'Rendez-vous introuvable',
  'Signed PDF not found': 'PDF signé introuvable',
  'Event “{name}”: add it to `events` in the module’s manifest.':
    'Événement « {name} » : ajoute-le à `events` dans le manifeste du module.',
  'This module is part of the application: it can’t be turned off.':
    'Ce module fait partie de l’application : il ne s’éteint pas.',
  'Module “{name}”, step {round}: {error}': 'Module « {name} », étape {round} : {error}',
  'It needs the “{name}” module, which doesn’t load.':
    'Il a besoin du module « {name} », qui ne se charge pas.',
  'lowercase letters, digits and hyphens': 'minuscules, chiffres et tirets',
  'two-letter country code expected': 'code pays à deux lettres attendu',
  'At most {max} characters': '{max} caractères au plus',
  'Unknown prompt': 'Prompt inconnu',
  'Select a valid PDF file.': 'Sélectionne un fichier PDF valide.',
  'Enter a discount, a label or a detail.': 'Indique une remise, un libellé ou une précision.',
  'A discount is larger than the amount it applies to.':
    'Une remise dépasse le montant auquel elle s’applique.',
  'Choose a quote from this sale that is still on offer.':
    'Choisis un devis de cette vente encore proposée.',
  'Unknown AI step: {step}': 'Étape de l’IA inconnue : {step}',
  'Chromium isn’t installed. Run “{command}” once at the root of the repository (about 100 MB), or point CHROMIUM_PATH (.env) to an existing Chrome, then restart the server.':
    'Chromium n’est pas installé. Lance une fois « {command} » à la racine du dépôt (environ 100 Mo), ou indique un Chrome existant dans CHROMIUM_PATH (.env), puis redémarre le serveur.',
  'This month’s AI budget is used up, Claude and OpenAI included ({spent} spent out of {budget}). Raise it in Settings, “Models and budget”, or wait until next month.':
    'Budget IA du mois atteint, Claude et OpenAI compris ({spent} dépensés sur {budget}). Augmente-le dans Réglages, « Modèles et budget », ou attends le mois prochain.',
  'Company register ({service})': 'Registre des entreprises ({service})',
  '“Sent” folder not found': 'dossier « Messages envoyés » introuvable',
  'I can’t find the sent messages folder.': 'Je ne trouve pas le dossier des messages envoyés.',
  'Window start': 'Début de la fenêtre',
  'Window end': 'Fin de la fenêtre',
  'Content type refused ({type}): {url}': 'Type de contenu refusé ({type}) : {url}',
  'Host refused: {host}': 'Hôte refusé : {host}',
  'This address is no longer on their record: choose another one.':
    'Cette adresse n’est plus sur sa fiche : choisis-en une autre.',
  'API Recherche d’entreprises: HTTP {status}': 'API Recherche d’entreprises : HTTP {status}',
  'any company': 'toute entreprise',
  'a day, YYYY-MM-DD': 'un jour, AAAA-MM-JJ',
  'this day doesn’t exist': 'ce jour n’existe pas',
  'invalid email address': 'adresse e-mail invalide',
  'this address isn’t valid': 'cette adresse n’est pas valable',
  'The client search is turned off.': 'La recherche de clients est éteinte.',
  'core.{method}: this JSON schema can’t be used.':
    'core.{method} : ce schéma JSON n’est pas utilisable.',
  'core.{method}: the schema must describe an object (type: "object").':
    'core.{method} : le schéma doit décrire un objet (type: "object").',
  'This image is too large.': 'Cette image est trop lourde.',
  'This image can’t be read.': 'Cette image est illisible.',
  'Too many images at once.': 'Trop d’images à la fois.',
};
