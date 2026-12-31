/**
 * Messages du serveur en anglais, traduits à l'affichage par `trServer`. Les repères `{nom}` reconnaissent les
 * valeurs ; un message absent d'ici s'affiche en français.
 */
export const enServer: Readonly<Record<string, string>> = {
  'Hôte refusé : {host}. Ajoute-le à ALLOWED_HOSTS si besoin.':
    'Host refused: {host}. Add it to ALLOWED_HOSTS if needed.',
  'Requête refusée (en-tête X-Decroche manquant)': 'Request refused (X-Decroche header missing)',
  'Requête refusée (origine inconnue)': 'Request refused (unknown origin)',
  'Route inconnue': 'Unknown route',
  'Mot de passe trop court : {minPasswordLength} caractères au moins.':
    'Password too short: at least {minPasswordLength} characters.',
  'Mot de passe trop long : {maxPasswordLength} caractères au plus.':
    'Password too long: at most {maxPasswordLength} characters.',
  'Ce client est dans la liste « Ne plus contacter » : {reasons}':
    'This client is on the “Do not contact” list: {reasons}',
  'Client introuvable': 'Client not found',
  'Proposition introuvable : rédige les propositions d’abord':
    'Suggestion not found: write the suggestions first',
  'Texte introuvable': 'Text not found',
  'Plus attribué à personne': 'No longer assigned to anyone',
  'Produit introuvable': 'Product not found',
  'Note introuvable': 'Note not found',
  'Vente introuvable': 'Sale not found',
  'Paiement introuvable': 'Payment not found',
  'Devis introuvable': 'Quote not found',
  'Statut introuvable': 'Status not found',
  'Choisis un autre statut pour remplacer celui-ci.': 'Choose another status to replace this one.',
  '« {label} » est un statut de base : l’appli s’en sert. Renomme-le ou change sa couleur plutôt.':
    '“{label}” is a built-in status: the app uses it. Rename it or change its colour instead.',
  'Tag introuvable': 'Tag not found',
  'Le tag « {label} » existe déjà.': 'The tag “{label}” already exists.',
  'Vue introuvable': 'View not found',
  'Nom obligatoire': 'Name required',
  'Adresse invalide': 'Invalid address',
  'Mot de passe obligatoire': 'Password required',
  'E-mail obligatoire': 'Email required',
  'Adresse du site invalide': 'Invalid website address',
  'Lien invalide': 'Invalid link',
  'Donne un nom à chaque champ.': 'Give each field a name.',
  'Numéro invalide : un SIRET a 14 chiffres, un SIREN 9.':
    'Invalid number: a SIRET has 14 digits, a SIREN 9.',
  'Ce numéro est introuvable au registre.': 'This number isn’t in the register.',
  'Fiche chez {name} : {listingUrl}': 'Page on {name}: {listingUrl}',
  'Sauvegarde introuvable': 'Backup not found',
  'Aucun fichier reçu': 'No file received',
  'Du travail est en cours ({work}) : attends la fin avant de restaurer.':
    'Something is still running ({work}): wait until it finishes before restoring.',
  'collecte de sites': 'reading websites',
  'envoi d’e-mails': 'sending emails',
  'effacement de clients supprimés': 'erasing deleted clients',
  'lecture des boîtes': 'reading mailboxes',
  'une action dans l’outil': 'an action in the tool',
  'Rien n’a changé : cette sauvegarde n’a aucun compte. {reason}':
    'Nothing changed: this backup has no account. {reason}',
  'Au-dessus de {amount}, demande à un administrateur de relever le plafond.':
    'Above {amount}, ask an administrator to raise the cap.',
  'Déjà suivi par l’équipe': 'Already followed by the team',
  'Page trop lourde à lire : elle a trop d’éléments.':
    'Page too heavy to read: it has too many elements.',
  'Page trop compliquée à lire : ses éléments sont trop imbriqués.':
    'Page too complex to read: its elements are nested too deeply.',
  'L’e-mail est parti, mais je n’ai pas pu préparer la suite : les envois sont arrêtés.':
    'The email went out, but I couldn’t prepare the next ones: sending is stopped.',
  'expéditeur inconnu': 'unknown sender',
  'OpenAI n’est pas branché : ajoute d’abord ta clé.':
    'OpenAI isn’t connected: add your key first.',
  'Candidat introuvable': 'Candidate not found',
  'Valeur illisible pour ce type : {body}': 'Value can’t be read for this type: {body}',
  'Connecte-toi pour continuer.': 'Log in to continue.',
  'Réservé aux administrateurs.': 'Administrators only.',
  'Trop d’essais. Réessaie dans quelques minutes.':
    'Too many attempts. Try again in a few minutes.',
  'Données invalides — {details}': 'Invalid data — {details}',
  'Identifiant invalide': 'Invalid ID',
  'Fichier trop lourd': 'File too large',
  'Requête illisible': 'Unreadable request',
  'Erreur interne du serveur. Réessaie.': 'Internal server error. Try again.',
  'adresse de site illisible : {website}': 'website address can’t be read: {website}',
  'ni nom, ni site, ni e-mail, ni téléphone': 'no name, website, email or phone',
  '{reason}, prospect n° {id}': '{reason}, client no. {id}',
  'Statut inconnu : recharge la page.': 'Unknown status: reload the page.',
  'Date de rappel obligatoire': 'Callback date required',
  'Action invalide': 'Invalid action',
  'Remplis ou extrais la fiche avant de générer les textes.':
    'Fill in or extract the profile before generating the texts.',
  'Type de texte inconnu': 'Unknown type of text',
  "Le script d'appel ne s'envoie pas.": 'The call script can’t be sent.',
  'Ses e-mails attendent ton accord : retire-les d’abord pour lui écrire à la main.':
    'Their emails are waiting for your OK: remove them first to write to them yourself.',
  'Ses e-mails partent tout seuls : arrête d’abord les envois pour lui écrire à la main.':
    'Their emails go out on their own: stop them first to write to them yourself.',
  'Seul le premier message du parcours « Formulaire de contact » passe par le site.':
    'Only the first message of the “Contact form” track goes through the website.',
  'via le formulaire de contact du site': 'through the website’s contact form',
  'Ce client ne veut plus être contacté : les relances restent arrêtées.':
    'This client doesn’t want to be contacted any more: the follow-ups stay stopped.',
  'Demande du client': 'Asked by the client',
  'Consigne : {ruleMaxLength} caractères au plus':
    'Instruction: at most {ruleMaxLength} characters',
  'Nom affiché obligatoire': 'Display name required',
  'Mot de passe trop court': 'Password too short',
  'Boîte introuvable': 'Mailbox not found',
  'Donne un nom au produit.': 'Give the product a name.',
  'Date invalide': 'Invalid date',
  'Décris ce qui est vendu.': 'Describe what is being sold.',
  'Ajoute au moins une ligne.': 'Add at least one line.',
  'Indique ton nom.': 'Enter your name.',
  'Indique ton adresse.': 'Enter your address.',
  'Indique ton SIRET.': 'Enter your SIRET.',
  'Le PDF ne peut pas être créé : Chromium manque sur le serveur.':
    'The PDF can’t be created: Chromium is missing on the server.',
  'Prospect {leadId}': 'Client {leadId}',
  'Client {leadId}': 'Client {leadId}',
  'Indique un montant.': 'Enter an amount.',
  'Indique le nom du client.': 'Enter the client’s name.',
  'Renseigne d’abord ton adresse dans « Mes coordonnées ».':
    'First fill in your address in “My details”.',
  'Donne un nom au statut.': 'Give the status a name.',
  'Couleur invalide': 'Invalid colour',
  'Donne un nom au tag.': 'Give the tag a name.',
  'Connecte-toi avec un compte pour enregistrer des vues.': 'Log in with an account to save views.',
  'Aucun filtre ne correspond. Essaie la recherche dans les fiches.':
    'No filter matches. Try searching the records instead.',
  'Donne un nom à la vue.': 'Give the view a name.',
  'Ce lien est déjà sur la fiche.': 'This link is already on the profile.',
  'Cette adresse est déjà sur la fiche.': 'This address is already on the profile.',
  '{maxEmails} adresses au plus.': 'At most {maxEmails} addresses.',
  '{maxOtherWebsites} liens au plus en dehors du site principal.':
    'At most {maxOtherWebsites} links besides the main website.',
  'E-mail introuvable': 'Email not found',
  'Envois introuvables': 'Emails not found',
  'E-mail ou mot de passe incorrect.': 'Incorrect email or password.',
  'Le premier compte existe déjà.': 'The first account already exists.',
  'Il faut garder au moins un administrateur actif.':
    'At least one active administrator must remain.',
  'Mot de passe actuel incorrect.': 'Current password is incorrect.',
  'Compte inconnu.': 'Unknown account.',
  'Ce compte est désactivé.': 'This account is deactivated.',
  'Compte introuvable': 'Account not found',
  'Un compte existe déjà avec cet e-mail.': 'An account with this email already exists.',
  'GPT-6 Luna (rapide, économique)': 'GPT-6 Luna (fast, low cost)',
  'GPT-6.1 Terra (rédaction)': 'GPT-6.1 Terra (writing)',
  'GPT-6.2 Sol (polyvalent, agents)': 'GPT-6.2 Sol (all-round, agents)',
  'GPT-6.3 Astra (le plus capable)': 'GPT-6.3 Astra (most capable)',
  'Fournisseur inconnu': 'Unknown provider',
  'Modèle : texte attendu': 'Model: text expected',
  'Modèle : identifiant attendu': 'Model: ID expected',
  'Modèle : 100 caractères au plus': 'Model: at most 100 characters',
  'Modèle : lettres, chiffres et . _ - : / seulement': 'Model: letters, digits and . _ - : / only',
  'Il manque ta clé OpenAI : ajoute-la dans Réglages, Modèles et budget.':
    'Your OpenAI key is missing: add it in Settings, Models and budget.',
  'Clé OpenAI refusée : change-la dans Réglages, Modèles et budget.':
    'OpenAI key refused: change it in Settings, Models and budget.',
  'Limite de débit ou crédit OpenAI atteint : réessaie dans une minute ou vérifie ton crédit.':
    'OpenAI rate limit or credit reached: try again in a minute or check your credit.',
  "Erreur de l'API OpenAI ({status}) : {message}": 'OpenAI API error ({status}): {message}',
  'Appel à OpenAI impossible : {message}': 'Couldn’t call OpenAI: {message}',
  'Clé inconnue.': 'Unknown key.',
  'Cette clé est refusée : vérifie que tu l’as copiée en entier.':
    'This key was refused: check that you copied all of it.',
  'OpenAI a refusé de traiter ce contenu.': 'OpenAI refused to process this content.',
  'Réponse d’OpenAI tronquée (max_output_tokens atteint).':
    'OpenAI’s response was cut off (max_output_tokens reached).',
  'Réponse d’OpenAI illisible (JSON invalide).': 'Unreadable response from OpenAI (invalid JSON).',
  'Réponse d’OpenAI illisible (ne respecte pas le schéma attendu).':
    'Unreadable response from OpenAI (doesn’t match the expected format).',
  'OpenAI a refusé de traiter cette demande.': 'OpenAI refused to process this request.',
  "OpenAI n'a pas rendu de résultat ({name}).": 'OpenAI returned no result ({name}).',
  "OpenAI n'a pas terminé en {maxRequests} requêtes ({name}).":
    'OpenAI didn’t finish within {maxRequests} requests ({name}).',
  "Ce fichier n'est pas une base de l'outil de prospection (ou il est abîmé).":
    'This file isn’t a database from the prospecting tool (or it is damaged).',
  'Valable jusqu’au {format}': 'Valid until {format}',
  'Clé Claude refusée : change-la dans Réglages, Modèles et budget.':
    'Claude key refused: change it in Settings, Models and budget.',
  'Limite de débit Claude atteinte : réessaie dans une minute.':
    'Claude rate limit reached: try again in a minute.',
  "Erreur de l'API Claude ({status}) : {message}": 'Claude API error ({status}): {message}',
  'Réponse de Claude coupée avant la fin : réessaie, ou signale-le si ça se répète.':
    'Claude’s response was cut off before the end: try again, or report it if it keeps happening.',
  'Appel à Claude impossible : {message}': 'Couldn’t call Claude: {message}',
  'Il manque ta clé Claude : ajoute-la dans Réglages, Modèles et budget.':
    'Your Claude key is missing: add it in Settings, Models and budget.',
  'Claude a refusé de traiter ce contenu.': 'Claude refused to process this content.',
  'Réponse de Claude tronquée (max_tokens atteint).':
    'Claude’s response was cut off (max_tokens reached).',
  'Réponse de Claude illisible (ne respecte pas le schéma attendu).':
    'Unreadable response from Claude (doesn’t match the expected format).',
  'Site illisible : {message}': 'Website unreadable: {message}',
  'Aucun salarié': 'No employees',
  '1 ou 2 salariés': '1 or 2 employees',
  '3 à 5 salariés': '3 to 5 employees',
  '6 à 9 salariés': '6 to 9 employees',
  '10 à 19 salariés': '10 to 19 employees',
  '20 à 49 salariés': '20 to 49 employees',
  '50 à 99 salariés': '50 to 99 employees',
  '100 à 199 salariés': '100 to 199 employees',
  '200 à 249 salariés': '200 to 249 employees',
  '250 à 499 salariés': '250 to 499 employees',
  '500 à 999 salariés': '500 to 999 employees',
  '1 000 à 1 999 salariés': '1,000 to 1,999 employees',
  '2 000 à 4 999 salariés': '2,000 to 4,999 employees',
  '5 000 à 9 999 salariés': '5,000 to 9,999 employees',
  '10 000 salariés ou plus': '10,000 employees or more',
  Association: 'Non-profit association',
  'Entreprise individuelle': 'Sole trader',
  'Le registre public ne répond pas. Réessaie dans un moment.':
    'The public register isn’t responding. Try again in a moment.',
  '{providerLabel} n’est pas branché : ajoute d’abord ta clé.':
    '{providerLabel} isn’t connected: add your key first.',
  'Déjà dans tes clients (n° {id}{part})': 'Already in your clients (no. {id}{part})',
  'Déjà écarté dans une autre recherche (« {name} »)':
    'Already rejected in another search (“{name}”)',
  'Ne plus contacter : {blocked}': 'Do not contact: {blocked}',
  'Déjà dans tes clients (n° {id}, {reason})': 'Already in your clients (no. {id}, {reason})',
  'Même établissement que « {name} » dans cette recherche':
    'Same business as “{name}” in this search',
  'Téléphone invalide : {detail}.': 'Invalid phone: {detail}.',
  '{label} : vérification {done} / {items}': '{label}: verification {done} / {items}',
  Reprise: 'Resuming',
  'Tour {round} : recherche de candidats ({qualified} / {target} trouvés)':
    'Round {round}: looking for candidates ({qualified} / {target} found)',
  'Tour {round}': 'Round {round}',
  'Objectif non atteint : {qualified} sur {target} (plus de nouveaux candidats). Essaie « En trouver d’autres » ou élargis la zone.':
    'Target not reached: {qualified} of {target} (no new candidates left). Try “Find more” or widen the area.',
  'Revérification terminée : {failed} candidat{s} encore en erreur.':
    'Second check finished: {failed} candidate(s) still with errors.',
  'Trouvé par la recherche « {prompt} »{part}.': 'Found by the search “{prompt}”{part}.',
  'Claude a refusé de traiter cette demande.': 'Claude refused to process this request.',
  "Claude n'a pas rendu de résultat ({name}).": 'Claude returned no result ({name}).',
  "Claude n'a pas terminé en {maxRequests} requêtes ({name}).":
    'Claude didn’t finish within {maxRequests} requests ({name}).',
  'Délai dépassé': 'Timed out',
  'Pas de site web à lire : ajoute-le ou remplis la fiche à la main.':
    'No website to read: add it or fill in the profile by hand.',
  'Le site ne contient presque pas de texte lisible (site en JavaScript ou protégé) : remplis la fiche à la main.':
    'The website has almost no readable text (JavaScript or protected site): fill in the profile by hand.',
  'Extraction de la fiche avec Claude': 'Extracting the profile with Claude',
  'Vérification du SIRET': 'Checking the SIRET',
  'Recherche de son entreprise': 'Looking for its company',
  "En attente d'extraction": 'Waiting for extraction',
  'Trop de consignes : garde-en {maxStoredRules} au plus.':
    'Too many instructions: keep at most {maxStoredRules}.',
  'Déjà {maxStoredRules} consignes : retires-en une avant d’en ajouter.':
    'Already {maxStoredRules} instructions: remove one before adding more.',
  'MAILBOX_ENCRYPTION_KEY manque : génère-la avec `openssl rand -hex 32` et ajoute-la aux variables du serveur.':
    'MAILBOX_ENCRYPTION_KEY is missing: generate it with `openssl rand -hex 32` and add it to the server’s environment.',
  'MAILBOX_ENCRYPTION_KEY invalide : 64 caractères hexadécimaux attendus (`openssl rand -hex 32`).':
    'MAILBOX_ENCRYPTION_KEY is invalid: 64 hexadecimal characters expected (`openssl rand -hex 32`).',
  'Mot de passe enregistré illisible : ressaisis-le.':
    'Saved password can’t be read: enter it again.',
  'Mot de passe enregistré indéchiffrable : MAILBOX_ENCRYPTION_KEY a changé ? Ressaisis le mot de passe de la boîte.':
    'Saved password can’t be decrypted: has MAILBOX_ENCRYPTION_KEY changed? Enter the mailbox password again.',
  'Adresse de la boîte invalide.': 'Invalid mailbox address.',
  'Cette boîte est déjà enregistrée.': 'This mailbox is already saved.',
  'Identifiants refusés : vérifie l’adresse et le mot de passe (chez Google, un mot de passe d’application).':
    'Credentials refused: check the address and the password (an app password with Google).',
  'Délai dépassé : serveur injoignable.': 'Timed out: server unreachable.',
  'Connexion SMTP réussie ({host}:465).': 'SMTP connection successful ({host}:465).',
  'Connexion IMAP réussie ({host}:993), {count} message{s} dans la boîte de réception.':
    'IMAP connection successful ({host}:993), {count} message(s) in the inbox.',
  'Adresse de test invalide.': 'Invalid test address.',
  'Cette adresse est celle d’un client : le test ne part qu’à une adresse à toi.':
    'This address belongs to a client: the test only goes to an address of yours.',
  'E-mail de test introuvable': 'Test email not found',
  'Envoi du test impossible : {connectionError}': 'Couldn’t send the test: {connectionError}',
  'Boîte de réception introuvable': 'Inbox not found',
  'Envoi manuel inattendu': 'Unexpected manual send',
  '{textKind} · {subject} · depuis {address}': '{textKind} · {subject} · from {address}',
  'Connexion coupée pendant l’envoi : vérifie dans « Messages envoyés » de la boîte s’il est parti, sinon « Réessayer ».':
    'Connection lost while sending: check in the mailbox’s “Sent” folder whether it went out, otherwise “Try again”.',
  'Envoi interrompu par un redémarrage : vérifie dans « Messages envoyés » de la boîte s’il est parti, sinon « Réessayer ».':
    'Sending interrupted by a restart: check in the mailbox’s “Sent” folder whether it went out, otherwise “Try again”.',
  'Il est à l’étape « {statusLabel} ».': 'They are at the step “{statusLabel}”.',
  'C’est déjà un client.': 'They’re already a client.',
  'Dans « Ne plus contacter » : {blocked}.': 'On the “Do not contact” list: {blocked}.',
  'Ses e-mails sont déjà prêts ou en train de partir.':
    'Their emails are already queued or going out.',
  'Le premier e-mail est déjà parti à la main. Envoie les suivants toi-même, depuis sa conversation.':
    'The first email was already sent by hand. Send the next ones yourself, from their conversation.',
  'Choisis d’abord une version de : {missing}.': 'First choose a version of: {missing}.',
  'Le premier message se colle dans le formulaire de son site. Les suivants s’envoient à la main, depuis sa conversation.':
    'The first message gets pasted into the form on their website. Send the next ones by hand, from their conversation.',
  'Les e-mails partent après un appel positif. Appelle-le, ou dis où vous en êtes dans le menu des messages : « M’a demandé un e-mail » ou « Jamais eu au téléphone ».':
    'Emails go out after a good call. Call them, or say where you stand in the message menu: “Asked me for an email” or “Never spoken on the phone”.',
  'Quatre e-mails à {to}, en attente de validation': 'Four emails to {to}, waiting for approval',
  'Cet e-mail n’attend plus de validation.': 'This email is no longer waiting for approval.',
  'Ces e-mails n’attendent plus ton accord.': 'These emails no longer need your OK.',
  'Aucune boîte d’envoi allumée : ajoute-en une dans Réglages, « Boîtes d’envoi ».':
    'No sending mailbox is on: add one in Settings, “Sending mailboxes”.',
  'Aucun créneau d’envoi dans les 30 prochains jours : vérifie la fenêtre d’envoi et les plafonds.':
    'No sending slot in the next 30 days: check the sending window and the caps.',
  '{part}Depuis {address}, premier envoi prévu le {p}':
    '{part}From {address}, first email scheduled for {p}',
  'Cet e-mail est déjà parti ou arrêté.': 'This email has already gone out or been stopped.',
  'Cet e-mail n’est pas en échec.': 'This email hasn’t failed.',
  'Les envois se sont arrêtés pour une autre raison : ils ne reprennent pas.':
    'The emails stopped for another reason: they don’t start again.',
  'La boîte qui envoyait ces e-mails a été supprimée.':
    'The mailbox that sent these emails was deleted.',
  'Aucun créneau d’envoi dans les 30 prochains jours.': 'No sending slot in the next 30 days.',
  'Aucun créneau d’envoi pour la relance suivante': 'No sending slot for the next follow-up',
  'Aucune réponse : à appeler': 'No reply: to call',
  'Les quatre e-mails sont partis, sans réponse': 'All four emails have gone out, no reply',
  'A répondu « stop » à un e-mail': 'Replied “stop” to an email',
  'Adresse invalide (e-mail revenu)': 'Invalid address (email returned)',
  '{label} : heure « HH:MM » attendue': '{label}: time in “HH:MM” format expected',
  'Plafond par jour : nombre entier attendu': 'Daily cap: whole number expected',
  'Plafond par jour : 1 au moins': 'Daily cap: at least 1',
  'Plafond par jour : 100 au plus (au-delà, Google suspend la boîte)':
    'Daily cap: at most 100 (beyond that, Google suspends the mailbox)',
  'Montée en charge : 30 jours au plus': 'Warm-up: at most 30 days',
  'Écart minimal : nombre entier de minutes': 'Minimum gap: whole number of minutes',
  'Écart minimal : 1 minute au moins': 'Minimum gap: at least 1 minute',
  'Écart minimal : 120 minutes au plus': 'Minimum gap: at most 120 minutes',
  'Attente après le dernier message : nombre entier de jours':
    'Wait after the last message: whole number of days',
  'Attente après le dernier message : 1 jour au moins':
    'Wait after the last message: at least 1 day',
  'Attente après le dernier message : 30 jours au plus':
    'Wait after the last message: at most 30 days',
  'La fin de la fenêtre d’envoi doit suivre son début.':
    'The sending window must end after it starts.',
  'répond avec HTTP {status} (protection anti-robots probable)':
    'responds with HTTP {status} (probably anti-bot protection)',
  'Numéro national d’un pays non pris en charge ({upper}) : à vérifier':
    'National number from an unsupported country ({upper}): to check',
  'Numéro {nanp}, établissement {upper}': '{nanp} number, business in {upper}',
  'Indicatif {phoneCountry}, établissement {upper}':
    '{phoneCountry} dialling code, business in {upper}',
  'Enregistrement sonore et édition musicale': 'Sound recording and music publishing',
  'Gestion de salles de spectacles': 'Operation of arts venues',
  'Débits de boissons': 'Bars and pubs',
  'Enseignement culturel': 'Cultural education',
  'E-mail valide (serveur {mx} trouvé)': 'Valid email (server {mx} found)',
  'E-mail sans serveur de messagerie ({domain}) : invalide':
    'Email with no mail server ({domain}): invalid',
  'E-mail invalide : {detail}': 'Invalid email: {detail}',
  'Non vérifié : {label}': 'Not verified: {label}',
  '{label} : non ({evidence})': '{label}: no ({evidence})',
  'Critère non rempli : {criterion}': 'Criterion not met: {criterion}',
  'Entreprise fermée au registre{part}': 'Company closed in the register{part}',
  'Entreprise homonyme fermée au registre{part} : à confirmer':
    'Company with the same name closed in the register{part}: to confirm',
  'Entreprise active au registre{part}': 'Company active in the register{part}',
  'Site injoignable ({detail})': 'Website unreachable ({detail})',
  'Site injoignable ({detail}) et aucune autre preuve d’existence':
    'Website unreachable ({detail}) and no other evidence that it exists',
  'Téléphone valide ({e164})': 'Valid phone ({e164})',
  'Téléphone invalide : {detail}': 'Invalid phone: {detail}',
  'Score {score} sous le seuil ({threshold})': 'Score {score} below the threshold ({threshold})',
  'période : {refusalPeriod}': 'period: {refusalPeriod}',
  'Tu as déjà une raison « {label} » : fusionne-les plutôt.':
    'You already have a reason called “{label}”: merge them instead.',
  'Déjà équipé d’un autre outil': 'Already uses another tool',
  'Utilise déjà un logiciel de réservation, un agenda partagé ou une plateforme (y compris un outil maison) et ne veut pas changer.':
    'Already uses booking software, a shared calendar or a platform (including an in-house tool) and doesn’t want to change.',
  'Ne veut pas de réservation en ligne': 'Doesn’t want online booking',
  'Préfère valider chaque réservation lui-même, veut connaître ses clients avant, ou refuse le principe de la réservation en libre-service.':
    'Prefers to approve each booking personally, wants to know customers first, or refuses the idea of self-service booking.',
  'Paiement en ligne ou commission': 'Online payment or commission',
  'Refuse le paiement en ligne, Stripe, les frais bancaires ou le principe d’une commission sur les réservations.':
    'Refuses online payment, Stripe, bank fees or the idea of a commission on bookings.',
  'Prix, budget': 'Price, budget',
  'Trouve l’offre trop chère, n’a pas de budget, ne veut pas d’abonnement.':
    'Finds the offer too expensive, has no budget, doesn’t want a subscription.',
  'Trop petit, peu de volume': 'Too small, low volume',
  'Trop peu de réservations, une seule salle, activité d’appoint : l’outil ne lui semble pas utile.':
    'Too few bookings, a single room, a side activity: the tool doesn’t seem useful to them.',
  'Habitudes : téléphone, bouche-à-oreille': 'Habits: phone, word of mouth',
  'Ses clients réservent par téléphone, SMS, réseaux sociaux ou en passant ; ce sont des habitués et ça marche comme ça.':
    'Their customers book by phone, text, social media or by dropping in; they are regulars and it works that way.',
  'Pas le décideur': 'Not the decision-maker',
  'La personne jointe ne décide pas (salarié, associé absent, mairie, association, propriétaire).':
    'The person reached doesn’t decide (employee, absent partner, town hall, association, owner).',
  'Fermeture ou changement d’activité': 'Closing or changing activity',
  'Ferme, vend, déménage, arrête la location des salles ou change d’activité.':
    'Is closing, selling, moving, no longer rents rooms or is changing activity.',
  'Pas le moment': 'Not the right time',
  'Pas le temps, période chargée, travaux, rappeler plus tard : le refus porte sur le moment, pas sur l’outil.':
    'No time, busy period, building work, call back later: the refusal is about the timing, not the tool.',
  'Raison qui n’entre dans aucun autre thème, ou note trop vague pour la classer.':
    'A reason that fits nowhere else, or a note too vague to file.',
  'Fichier trop lourd ({declared} octets)': 'File too large ({declared} bytes)',
  'Fichier trop lourd (plus de {maxBytes} octets)': 'File too large (over {maxBytes} bytes)',
  'Délai dépassé ({fetchTimeoutMs} s) : {href}': 'Timed out ({fetchTimeoutMs} s): {href}',
  'Connexion impossible : {href}': 'Couldn’t connect: {href}',
  'Redirection sans destination : {href}': 'Redirect with no destination: {href}',
  'HTTP {status} : {href}': 'HTTP {status}: {href}',
  'Type de contenu refusé ({contentType}) : {href}': 'Content type refused ({contentType}): {href}',
  'Trop de redirections : {rawUrl}': 'Too many redirects: {rawUrl}',
  'délai dépassé ({timeoutMs} s)': 'timed out ({timeoutMs} s)',
  'trop de redirections': 'too many redirects',
  "Lecture de la page d'accueil": 'Reading the home page',
  'Lecture des pages ({index}/{links})': 'Reading the pages ({index}/{links})',
  'Adresse invalide : {raw}': 'Invalid address: {raw}',
  'Schéma refusé : {protocol}': 'Scheme refused: {protocol}',
  'Identifiants dans l’URL refusés': 'Credentials in the URL are refused',
  'Port refusé : {port}': 'Port refused: {port}',
  'Adresse privée refusée : {host}': 'Private address refused: {host}',
  'Domaine introuvable : {host}': 'Domain not found: {host}',
  'Le domaine {host} pointe vers une adresse privée':
    'The domain {host} points to a private address',
  'Choisis ou rédige cet e-mail d’abord.': 'Choose or write this email first.',
  'Je n’ai pas son adresse e-mail : ajoute-la à sa fiche.':
    'I don’t have their email address: add it to their profile.',
  'Plafond de la recherche : nombre attendu': 'Search cap: number expected',
  'Plafond de la recherche : 0,10 $ au moins': 'Search cap: at least $0.10',
  'Plafond de la recherche : 1 000 $ au plus': 'Search cap: at most $1,000',
  '{label} : nombre de jours attendu': '{label}: number of days expected',
  '{label} : nombre entier de jours attendu': '{label}: whole number of days expected',
  '{label} : 1 jour au moins': '{label}: at least 1 day',
  '{label} : 90 jours au plus': '{label}: at most 90 days',
  'Budget du mois : nombre attendu': 'Monthly budget: number expected',
  'Budget du mois : 0 $ au moins': 'Monthly budget: at least $0',
  'Budget du mois : 100 000 $ au plus': 'Monthly budget: at most $100,000',
  'Plafond par recherche : nombre attendu': 'Cap per search: number expected',
  'Plafond par recherche : 0,10 $ au moins': 'Cap per search: at least $0.10',
  'Plafond par recherche : 1 000 $ au plus': 'Cap per search: at most $1,000',
  'Taux dollar → euro : nombre attendu': 'Dollar → euro rate: number expected',
  'Taux dollar → euro : 0,1 au moins': 'Dollar → euro rate: at least 0.1',
  'Taux dollar → euro : 10 au plus': 'Dollar → euro rate: at most 10',
  'Seuil de qualification : nombre attendu': 'Qualification threshold: number expected',
  'Seuil de qualification : nombre entier attendu':
    'Qualification threshold: whole number expected',
  'Seuil de qualification : 0 au moins': 'Qualification threshold: at least 0',
  'Seuil de qualification : 100 au plus': 'Qualification threshold: at most 100',
  'Monnaie : USD ou EUR attendu': 'Currency: USD or EUR expected',
  'Établissement fermé ou entreprise cessée au registre':
    'Site closed or company dissolved in the register',
  'Nom officiel différent : « {officialName} »': 'Different official name: “{officialName}”',
  'Ville différente au registre : « {address} »': 'Different city in the register: “{address}”',
  'API Recherche d’entreprises injoignable': 'API Recherche d’entreprises unreachable',
  'Réponse inattendue de l’API Recherche d’entreprises':
    'Unexpected response from API Recherche d’entreprises',
  'Numéro introuvable au registre': 'Number not found in the register',
  'Zone introuvable sur OpenStreetMap : « {query} ».':
    'Area not found on OpenStreetMap: “{query}”.',
  'DuckDB indisponible : {part}': 'DuckDB unavailable: {part}',
  'Requête interrompue après {round} s': 'Query interrupted after {round} s',
  'Déjà dans tes clients (n° {id})': 'Already in your clients (no. {id})',
  'Déjà trouvé par la recherche n° {search_id}': 'Already found by search no. {search_id}',
  'Géocodage impossible : {error}': 'Couldn’t locate the area: {error}',
  'Zone trop large ({areaSpanDegrees}° > {maxAreaDegrees}°) : précise une ville ou un département':
    'Area too large ({areaSpanDegrees}° > {maxAreaDegrees}°): give a city or a department',
  'réponse du {fetchedAt} réutilisée': 'answer from {fetchedAt} reused',
  'Sources gratuites : recherche de candidats ({source})':
    'Free sources: looking for candidates ({source})',
  'Déjà dans cette recherche (« {name} ») : sources ajoutées':
    'Already in this search (“{name}”): sources added',
  'Données ouvertes : {facts}': 'Open data: {facts}',
  'Sans nom': 'No name',
  'Fermé selon {part}': 'Closed according to {part}',
  '{elements} éléments OSM': '{elements} OSM items',
  'publication {release}, aucun fichier': 'release {release}, no files',
  'publication {release}, {files} fichier{s} lu{s2}': 'release {release}, {files} file(s) read',
  'Zone trop large pour Sirene ({departements} départements).':
    'Area too large for Sirene ({departements} departments).',
  '{requests} requête{s}, départements {departements}{part}':
    '{requests} request(s), departments {departements}{part}',
  'Action introuvable': 'Action not found',
  'C’est déjà annulé.': 'Already undone.',
  'Tu as noté autre chose depuis pour ce client : annule-le d’abord.':
    'You’ve logged something else for this client since: undo that first.',
  'Ce client a changé d’étape depuis : change-la à la main.':
    'This client has changed step since: change it by hand.',
  '{unclear} critères incertains': '{unclear} uncertain criteria',
  'Depuis {address}, premier envoi prévu le {date}':
    'From {address}, first email scheduled for {date}',
  'Entreprise active au registre': 'Company active in the register',
  'Téléphone valide': 'Valid phone',
  'E-mail valide': 'Valid email',
  Autre: 'Other',
  Vue: 'View',
  'Wi-Fi': 'Wi-Fi',
  Tables: 'Tables',
  Micro: 'Microphone',
  Restauration: 'Catering',
  'Envois arrêtés': 'Emails stopped',
  'Adresse e-mail invalide': 'Invalid email address',
  'Le prix maximum doit dépasser le prix minimum.':
    'The highest price has to be above the lowest one.',
  'connexion impossible': 'couldn’t connect',
  'En attente de collecte': 'Waiting to be read',
  'même site ({value})': 'same website ({value})',
  'même e-mail ({value})': 'same email ({value})',
  'même téléphone ({value})': 'same phone number ({value})',
  '{address} : Un message de {from} n’a pas pu être lu : ouvre-le dans la boîte.':
    '{address}: A message from {from} couldn’t be read: open it in the mailbox.',
  'Demande du prospect': 'Asked by the client',
  'Déjà dans les prospects (n° {id}{part})': 'Already in your clients (no. {id}{part})',
  'Déjà dans les prospects (n° {id}, {reason})': 'Already in your clients (no. {id}, {reason})',
  'Objectif non atteint : {qualified} sur {target} (plus de nouveaux candidats). Essaie « Trouver d’autres prospects » ou élargis la zone.':
    'Target not reached: {qualified} of {target} (no new candidates left). Try “Find more” or widen the area.',
  'Déjà dans les prospects (n° {id})': 'Already in your clients (no. {id})',
  'Budget IA du mois atteint, Claude et OpenAI compris ({spentUsd} dépensés sur {budgetUsd}). Augmente-le dans Réglages, « Modèles et budget », ou attends le mois prochain.':
    'This month’s AI budget is used up, Claude and OpenAI included ({spentUsd} spent out of {budgetUsd}). Raise it in Settings, “Models and budget”, or wait until next month.',
  'Plafond de la recherche atteint ({cost} dépensés sur {cap}). Relève le plafond de cette recherche sur sa page, puis relance-la.':
    'Search cap reached ({cost} spent out of {cap}). Raise this search’s cap on its page, then restart it.',
  '{unclear} critère incertain': '{unclear} uncertain criterion',
  'Mode essai · Depuis {address}, premier envoi prévu le {date}':
    'Test mode · From {address}, first email scheduled for {date}',
  'Entreprise homonyme fermée au registre : à confirmer':
    'Company with the same name closed in the register: to confirm',
  'Site injoignable et aucune autre preuve d’existence':
    'Website unreachable and no other evidence that it exists',
  'E-mail sans serveur de messagerie : invalide': 'Email with no mail server: invalid',
  'server/index.ts n’exporte pas de module': 'server/index.ts doesn’t export a module',
  'son identifiant (« {id} ») n’est pas le nom du dossier': 'its id (“{id}”) isn’t the folder name',
  'Module introuvable': 'Module not found',
  '« {name} » a besoin de ce module : éteins-le d’abord.':
    '“{name}” needs this module: turn it off first.',
  'Ces modules dépendent l’un de l’autre en boucle.':
    'These modules depend on each other in a loop.',
  'Identifiant de module invalide : {id}': 'Invalid module id: {id}',
  'Il a besoin du module « {id} », qui n’est pas installé.':
    'It needs the “{id}” module, which isn’t installed.',
  'Ce module est éteint.': 'This module is off.',
  'Cette adresse n’est pas valable.': 'This address isn’t valid.',
  'Donne l’adresse sans « ? » ni « # ».': 'Give the address without “?” or “#”.',
  'L’adresse doit commencer par https://': 'The address must start with https://',
  'Le module « {name} » ne répond pas.': 'The “{name}” module isn’t answering.',
  'Le module « {name} » a répondu une erreur (HTTP {status}).':
    'The “{name}” module answered with an error (HTTP {status}).',
  'Réponse inattendue du module « {name} » : {field} {message}':
    'Unexpected answer from the “{name}” module: {field} {message}',
  'Un module « {id} » est déjà installé.': 'A “{id}” module is already installed.',
  'Ce module demande maintenant d’autres droits : relis-les.':
    'This module now asks for other permissions: read them again.',
  'Cette adresse répond maintenant pour un autre module ({id}).':
    'This address now answers for another module ({id}).',
  'Le type {id} est réservé.': 'The kind {id} is reserved.',
  'Champ {id} : lettres, chiffres et _, 23 au plus.':
    'Field {id}: letters, digits and _, 23 at most.',
  'Champ {id} : aucun choix.': 'Field {id}: no choices.',
  'Correspond au type d’entreprise cherché': 'Is the kind of company you’re looking for',
  'Son activité est bien celle de ta demande.': 'Their business is the one you asked for.',
  'Le bon type d’entreprise': 'The right kind of company',
  'Pas le type d’entreprise cherché': 'Not the kind of company you’re looking for',
  'Pas sûr que ce soit le bon type d’entreprise': 'Not sure it’s the right kind of company',
  'Regarde sur son site ce qu’elle fait vraiment.': 'Check on their website what they really do.',
  'Hors cible : ce n’est pas le type d’entreprise cherché':
    'Off target: not the kind of company you’re looking for',
  Entreprise: 'Company',
  Entreprises: 'Companies',
  'Je ne sais plus remplacer {token} : retire-le de l’e-mail, ou rallume son module.':
    'I no longer know what to put for {token}: remove it from the email, or turn its module back on.',
  'Un message de {from} n’a pas pu être lu : ouvre-le dans la boîte.':
    'A message from {from} couldn’t be read: open it in the mailbox.',
  'Des restaurants autour de Lyon qui font traiteur, avec au moins 40 couverts':
    'Restaurants around Melbourne that do catering, with at least 40 seats',
  'Des garages indépendants à Nantes': 'Independent garages in Newcastle',
  'Des cabinets d’architectes à Paris': 'Architecture firms in Sydney',
  'Un élément est cité deux fois.': 'An item is listed twice.',
  'Ce module n’a pas de réglage.': 'This module has no settings.',
  '« {label} » : cette valeur ne convient pas.': '“{label}”: this value isn’t valid.',
  'Connecte-toi avec un compte.': 'Sign in with an account.',
  'Cette boîte d’envoi n’est plus en service : choisis-en une autre.':
    'This mailbox is no longer active: pick another one.',
  'Ce message est déjà rattaché à un client.': 'This message is already linked to a client.',
  'Ce message n’est plus rattaché à ce client.': 'This message is no longer linked to this client.',
  'Sa fiche a déjà {MAX_EMAILS} adresses : retires-en une d’abord.':
    'This client already has {MAX_EMAILS} addresses: remove one first.',
  'Un e-mail est déjà en train de partir.': 'An email is already going out.',
  'Connexion coupée pendant l’envoi : il est peut-être parti. Regarde s’il est arrivé avant de recommencer.':
    'Connection lost while sending: it may have gone out. Check whether it arrived before trying again.',
  'L’e-mail n’est pas parti : {reason}': 'The email didn’t go out: {reason}',
  'L’e-mail est parti, mais je n’ai pas pu le noter dans la conversation : ne le renvoie pas.':
    'The email went out, but I couldn’t add it to the conversation: don’t send it again.',
  'Adresse de connexion invalide.': 'Invalid sign-in address.',
  'Le serveur refuse d’envoyer depuis cette adresse : vérifie que c’est bien un alias de la boîte de connexion.':
    'The server refuses to send from this address: check that it is an alias of the sign-in mailbox.',
  'Signature trop lourde : allège ses images': 'Signature too large: use lighter images',
  'Il t’a répondu : réponds-lui avant de le relancer.':
    'They replied: answer them before following up.',
  'Il n’y a pas de relance à envoyer à ce client.': 'There is no follow-up to send to this client.',
  'Boîte illisible pour l’instant : {reason}': 'Can’t read the mailbox right now: {reason}',
  '{host} renvoie vers une adresse illisible.':
    '{host} redirects to an address that can’t be read.',
  '{host} renvoie vers un autre site ({next}) : ta clé n’y est pas envoyée. Écris directement la bonne adresse.':
    '{host} redirects to another site ({next}): your key isn’t sent there. Write the right address directly.',
  '{host} renvoie vers une autre adresse. Écris directement la bonne.':
    '{host} redirects to another address. Write the right one directly.',
  '{host} renvoie ailleurs, sans dire où.': '{host} redirects elsewhere, without saying where.',
  '{host} a répondu une erreur (HTTP {status}).': '{host} answered with an error (HTTP {status}).',
  '{host} n’a pas répondu en JSON.': '{host} didn’t answer in JSON.',
  '{host} met trop de temps à répondre.': '{host} takes too long to answer.',
  '{host} ne répond pas.': '{host} doesn’t answer.',
  'Trop de redirections.': 'Too many redirects.',
};
