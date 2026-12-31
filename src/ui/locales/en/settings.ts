/** Réglages : une « consigne » apprise se dit « rule », un « lieu » trouvé « place » */
export const settings: Record<string, string> = {
  'Livrés avec Décroche': 'Shipped with Décroche',
  // La liste à gauche
  'Étapes et statuts': 'Steps and statuses',
  Étiquettes: 'Labels',
  'Ce que tu vends': 'What you sell',
  'Envois automatiques': 'Automatic sending',
  'Intelligence artificielle': 'Artificial intelligence',
  Instructions: 'Instructions',
  'Modèles et budget': 'Models and budget',
  'Ce qu’elle a appris': 'What it has learnt',
  'Sauvegardes et export': 'Backups and export',
  // Mots à taper dans la recherche ⌘K pour trouver une page, jamais affichés
  'mot de passe langue anglais': 'password language french',
  'comptes utilisateurs commerciaux administrateurs': 'accounts users salespeople admins',
  'parcours couleurs colonnes': 'journey pipeline colours columns',
  'produits catalogue prix champs à remplir': 'products catalogue prices fields to fill in',
  'liste noire opposition': 'blocklist opt-out unsubscribe',
  'séquences relances programmés pause délais mode essai':
    'sequences follow-ups scheduled pause delays test mode',
  'smtp imap adresses expéditeur': 'smtp imap addresses sender',
  'prompts ton scripts': 'prompts tone scripts',
  'claude openai dépenses coût monnaie note minimum clés api':
    'claude openai spending cost currency minimum score api keys',

  // Ce qui sert à plusieurs pages
  'Plus de réglages': 'More settings',
  'Tout afficher ({count})': 'Show all ({count})',
  Copié: 'Copied',
  Envoyer: 'Send',
  Langue: 'Language',
  Couleurs: 'Colours',
  'Couleur d’origine': 'Original colour',
  Bleu: 'Blue',
  Canard: 'Teal',
  'Vert foncé': 'Dark green',
  Ocre: 'Ochre',
  Orange: 'Orange',
  Rouge: 'Red',
  Rose: 'Pink',
  Violet: 'Purple',
  Ardoise: 'Slate',
  Gris: 'Grey',
  Noir: 'Black',
  'Écris un nombre entre {min} et {max}.': 'Enter a number between {min} and {max}.',
  '{max} au plus : enlèves-en un pour en ajouter.': '{max} at most: remove one to add another.',
  '{setting} n’a pas changé. {reason}': '{setting} didn’t change. {reason}',
  'Quitter sans enregistrer ?': 'Leave without saving?',
  'Ce que tu viens d’écrire sera perdu.': 'What you’ve just written will be lost.',
  Quitter: 'Leave',
  'À coller dans les variables du serveur, ou dans {file} sur ton ordinateur. Redémarre ensuite l’application.':
    'Paste it into the server’s environment, or into {file} on your computer. Then restart the app.',

  // Mon compte
  'Un administrateur peut le changer.': 'An administrator can change it.',
  'Tu te connectes avec.': 'This is what you log in with.',
  'Sur cet appareil.': 'On this device.',
  'Changer ton mot de passe': 'Change your password',
  'Cet appareil reste connecté. Sur les autres, il faudra te reconnecter.':
    'This device stays logged in. On the others, you’ll have to log in again.',
  'Celui d’aujourd’hui': 'Current password',
  'Le nouveau': 'New password',
  'Le nouveau, encore une fois': 'New password, once more',
  'Tu n’as pas tapé deux fois le même mot de passe.': 'The two new passwords don’t match.',

  // Équipe
  'Un administrateur voit tout. Un commercial voit ses clients et ses recherches.':
    'An administrator sees everything. A salesperson sees their own clients and searches.',
  toi: 'you',
  '{clients}, dernière connexion {when}': '{clients}, last logged in {when}',
  '{clients}, aucune connexion': '{clients}, never logged in',
  'Ajouter quelqu’un': 'Add someone',
  'Ses clients, ses recherches, ses ventes': 'Their own clients, searches and sales',
  'Tout, y compris les réglages': 'Everything, including the settings',
  'Pour se connecter': 'To log in',
  'Laisse vide, on en crée un. Sinon, 12 caractères au moins.':
    'Leave it empty and we’ll create one. Otherwise, at least 12 characters.',
  'Il faut 12 caractères au moins.': 'It needs at least 12 characters.',
  '{name} peut se connecter': '{name} can now log in',
  'Le mot de passe de {name}': '{name}’s password',
  'À donner avec son adresse, {email}. Note-le maintenant, il ne s’affichera plus.':
    'Give it to them with their address, {email}. Write it down now, it won’t be shown again.',
  'Je l’ai noté': 'I’ve written it down',
  'Lui donner un nouveau mot de passe': 'Give them a new password',
  'L’ancien ne marche plus, et il faudra se reconnecter partout.':
    'The old one stops working, and they’ll have to log in again everywhere.',
  'Ne plus être administrateur ?': 'Stop being an administrator?',
  'Tu perds les réglages tout de suite. Un autre administrateur pourra te les rendre.':
    'You’ll lose access to the settings straight away. Another administrator can give it back to you.',
  'Devenir commercial': 'Become a salesperson',
  'Il faut toujours un administrateur actif.': 'There must always be one active administrator.',
  'Désactiver son compte': 'Deactivate their account',
  'Désactiver ton compte': 'Deactivate your account',
  'Désactiver ton propre compte ?': 'Deactivate your own account?',
  'Ta session se ferme tout de suite. Un autre administrateur pourra le réactiver.':
    'You’ll be logged out straight away. Another administrator can reactivate your account.',
  'Désactiver mon compte': 'Deactivate my account',
  'Compte de {name} désactivé': '{name}’s account deactivated',
  'Compte de {name} réactivé': '{name}’s account reactivated',
  'Comptes désactivés': 'Deactivated accounts',
  'Ils ne se connectent plus. Leurs clients restent à leur nom et reçoivent encore leurs e-mails automatiques.':
    'They can’t log in any more. Their clients stay in their name and still get their automatic emails.',
  '{clients} encore à son nom': '{clients} still in their name',

  // Étapes et statuts
  'Où en est un client, et ce que ça change. Chaque statut a sa liste dans Clients.':
    'Where a client is up to, and what that changes. Each status has its own list in Clients.',
  'Glisse une ligne pour changer leur ordre dans les menus.':
    'Drag a row to change their order in the menus.',
  'Étape {step}.': 'Step {step}.',
  'Il est dans les appels à passer.': 'They’re in your calls to make.',
  'Personne n’a répondu : il revient dans les appels deux jours plus tard.':
    'No one picked up: they’re back in your calls two days later.',
  'Il revient dans les appels à la date choisie.':
    'They’re back in your calls on the date you choose.',
  'Il veut en savoir plus : on lui écrit, ou on le rappelle.':
    'They want to know more: write to them, or call them back.',
  'Se met tout seul quand on lui écrit sans connaître encore son avis. On attend sa réponse.':
    'Sets itself when you write to them before knowing what they think. You’re waiting for their reply.',
  'Il a payé. Se met tout seul dès que tu notes un paiement.':
    'They’ve paid. Set by itself as soon as you record a payment.',
  'Il a dit non : plus d’appel ni d’e-mail, et sa raison est gardée.':
    'They said no: no more calls or emails, and their reason is kept.',
  'Plus aucun appel ni e-mail.': 'No more calls or emails at all.',
  'C’est toi qui le suis : aucun appel ni e-mail prévu.':
    'You look after them yourself: no calls or emails planned.',
  'Déplacer {name}': 'Move {name}',
  'Glisse, ou utilise les flèches du clavier': 'Drag, or use the arrow keys',
  '{name}, place {place} sur {total}': '{name}, position {place} of {total}',
  'Couleur de {name}': 'Colour of {name}',
  'Un nouveau client arrive dans': 'New clients start in',
  'Ajouter un statut': 'Add a status',
  'Ajouté, avec sa liste dans Clients': 'Added, with its own list in Clients',
  'Sa couleur': 'Its colour',
  'Supprimer {name}': 'Delete {name}',
  'Les nouveaux clients y arrivent aujourd’hui : ils iront aussi dans celui que tu choisis.':
    'New clients start here for now: they’ll go to the one you choose as well.',
  'Ses {count} clients passent dans': 'Its {count} clients move to',
  'Son client passe dans': 'Its client moves to',
  'Le statut qui le remplace': 'The status that replaces it',
  'Sa liste disparaît de Clients. Les autres listes qui l’utilisent prennent ce statut à la place.':
    'Its list disappears from Clients. Other lists that use it switch to this status instead.',
  'Statut supprimé, {clients} dans {name}': 'Status deleted, {clients} moved to {name}',
  'Statut supprimé': 'Status deleted',

  // Étiquettes
  'Tes mots pour retrouver des clients. Toute l’équipe a les mêmes.':
    'Your own words for finding clients. The whole team shares them.',
  'Chercher ou ajouter une étiquette': 'Find or add a label',
  'Aucune étiquette avec ces mots. Tu peux l’ajouter.':
    'No label with these words yet. You can add it.',
  'Aucune étiquette pour l’instant. Écris la première au-dessus.':
    'No labels yet. Write the first one above.',
  '{count} {count:client ne l’aura plus|clients ne l’auront plus}, et aucune liste ne filtrera plus dessus.':
    '{count} {count:client|clients} will lose it, and no list will filter on it any more.',
  'Aucun client ne l’a.': 'No client has it.',

  // Ce que tu vends
  'Choisis-les dans les infos d’un client : sa vente et son devis se remplissent seuls. Ajoute-leur des champs, comme « Lien du site », pour retrouver les clients à qui il en manque un.':
    'Choose them in a client’s details: their sale and quote fill themselves in. Give them fields, like “Website link”, to find the clients who are missing one.',
  'Chercher un produit': 'Find a product',
  'Aucun produit avec ces mots.': 'No products match these words.',
  'Rien à vendre pour l’instant': 'Nothing to sell yet',
  'Commence par ce que tu vends le plus : un nom et un prix.':
    'Start with what you sell most: a name and a price.',
  'Rien en vente pour l’instant.': 'Nothing on sale right now.',
  'Prévu pour {clients}': 'Planned for {clients}',
  'Prévu pour personne encore': 'Not planned for anyone yet',
  'Tes clients et tes ventes le gardent': 'Your clients and sales keep it',
  Archivés: 'Archived',
  'Plus proposés, mais toujours sur les clients et les ventes qui les ont':
    'No longer offered, but still on the clients and sales that have them',
  'Remettre en vente': 'Put back on sale',
  'Remis en vente': 'Back on sale',
  '{min} à {max}': '{min} to {max}',
  'Son prix': 'Its price',
  'Entre deux prix': 'Between two prices',
  'Par exemple : refonte du site': 'For example: website redesign',
  'Écris le prix en euros, par exemple 490.': 'Enter the price in euros, for example 490.',
  'Le deuxième prix doit être plus grand que le premier.':
    'The second price must be higher than the first.',
  'Les ventes et les devis déjà faits ne changent pas.':
    'Sales and quotes you’ve already made don’t change.',
  'Ce qui est compris': 'What’s included',
  'Repris sur la vente et le devis': 'Copied onto the sale and the quote',
  'Ajouter un champ à remplir': 'Add a field to fill in',
  'Lien du site, date de livraison…': 'Website link, delivery date…',
  'Ce qu’on y met': 'What goes in it',
  'Une date ou un numéro, c’est du texte.': 'A date or a number counts as text.',
  'Il apparaît dans les infos de chaque client à qui tu vends {product}. Tu vois ensuite ici à qui il en manque un.':
    'It shows up in the details of every client you sell {product} to. You can then see here who’s still missing one.',
  '{count} {count:client l’a rempli, sa réponse reste|clients l’ont rempli, leurs réponses restent}. Pour demander autre chose, ajoute plutôt un nouveau champ.':
    '{count} {count:client has it filled in, and the answer stays|clients have it filled in, and the answers stay}. To ask for something else, add a new field instead.',
  'Ce produit a déjà un champ avec ce nom.': 'This product already has a field with this name.',
  'Champ ajouté': 'Field added',
  '{count} {count:rempli|remplis}': '{count} filled in',
  '{count} à remplir': '{count} to fill in',
  'Rempli pour tous': 'Filled in for everyone',
  'Retirer {name} ?': 'Remove {name}?',
  '{count} {count:client l’a rempli : sa réponse est perdue|clients l’ont rempli : leurs réponses sont perdues}, même si tu recrées un champ du même nom.':
    '{count} {count:client has it filled in: the answer is|clients have it filled in: the answers are} lost, even if you create a field with the same name again.',
  'Champ retiré': 'Field removed',

  // Ne plus contacter
  'Ils ont dit non : aucun e-mail ne part vers eux, et ils ne reviennent ni dans tes recherches ni dans tes imports.':
    'They said no: no emails go out to them, and they won’t come back in your searches or imports.',
  'Chercher, ou coller un e-mail, un numéro, un site':
    'Search, or paste an email, a number, a website',
  'C’est': 'It’s',
  'Un e-mail': 'An email address',
  'Un numéro': 'A phone number',
  'Un site et tous ses e-mails': 'A website and all its email addresses',
  'Une entreprise, par son SIRET': 'A company, by its SIRET',
  'Tout le site, et ses e-mails': 'The whole website, and its email addresses',
  'Toute l’entreprise': 'The whole company',
  'Depuis le {date}': 'Since {date}',
  '{reason}, depuis le {date}': '{reason}, since {date}',
  Ajouté: 'Added',
  'Déjà dans la liste': 'Already on the list',
  'Retirer {value} ?': 'Remove {value}?',
  'On pourra de nouveau lui écrire, et le retrouver dans une recherche.':
    'You’ll be able to write to them again, and find them in a search.',
  'Personne pour l’instant. Quand quelqu’un te demande d’arrêter, choisis « Ne plus contacter » dans sa conversation : il arrive ici.':
    'No one yet. When someone asks you to stop, choose “Do not contact” in their conversation: they end up here.',

  // Envois automatiques : est-ce que ça part
  'Rien ne part encore': 'Nothing is going out yet',
  'Un administrateur doit d’abord ajouter une boîte d’envoi.':
    'An administrator needs to add a sending mailbox first.',
  'Il faut une boîte d’envoi.': 'You need a sending mailbox.',
  'Il manque la clé qui protège les mots de passe des boîtes.':
    'The key that protects the mailbox passwords is missing.',
  'C’est en pause': 'Paused',
  'Les e-mails prévus attendent. Les réponses, elles, sont toujours lues.':
    'Scheduled emails are waiting. Replies are still being read.',
  'Rien ne part': 'Nothing is going out',
  '{count:La boîte d’envoi est|Toutes les boîtes d’envoi sont} en pause.':
    '{count:The sending mailbox is|All sending mailboxes are} paused.',
  'Voir les boîtes': 'See the mailboxes',
  'Ce que tu valides ne part pas vraiment, sauf {count} {count:e-mail validé|e-mails validés} avant.':
    'What you approve doesn’t really go out, except for {count} {count:email|emails} you approved before.',
  'Ce que tu valides suit son chemin, mais rien ne part vraiment.':
    'What you approve goes through every step, but nothing really goes out.',
  'Ça part tout seul': 'Emails go out on their own',
  'Prochain départ {when}, pour {name}.': 'The next one goes out {when}, to {name}.',
  'Rien de prévu : {count:l’e-mail ci-dessous attend|les e-mails ci-dessous attendent} ton accord.':
    'Nothing scheduled: the {count:email below is|emails below are} waiting for your approval.',
  'Rien de prévu. Les e-mails que tu prépares pour un client arrivent ici.':
    'Nothing scheduled. The emails you prepare for a client end up here.',
  'dès que possible': 'as soon as possible',
  'C’est reparti': 'Sending again',
  'Reprendre les envois ?': 'Resume sending?',
  '{count} {count:e-mail en retard part dès que possible|e-mails en retard partent dès que possible, l’un après l’autre}.':
    '{count} overdue {count:email goes out as soon as possible|emails go out as soon as possible, one after the other}.',

  // Envois automatiques : à valider, pas partis, bientôt, partis
  'Tu valides, le premier e-mail part, puis les relances suivent toutes seules jusqu’à une réponse.':
    'You approve, the first email goes out, then the follow-ups go out on their own until there’s a reply.',
  Relire: 'Review',
  'Relire {name}': 'Review {name}',
  'Replier {name}': 'Collapse {name}',
  'Valider l’envoi': 'Approve',
  'Tout valider': 'Approve all',
  'Valider {count} {count:client|clients}': 'Approve {count} {count:client|clients}',
  'Cocher {name}': 'Tick {name}',
  'Envoyer à {count} clients ?': 'Send to {count} clients?',
  'Le premier e-mail part dès que possible, puis les relances suivent toutes seules, jusqu’à une réponse.':
    'The first email goes out as soon as possible, then the follow-ups go out on their own until there’s a reply.',
  'Tout envoyer': 'Send all',
  '{count} pas {count:validé|validés} : la raison est écrite sous le nom.':
    '{count} not approved: the reason is under the name.',
  Validé: 'Approved',
  'Validé. Départ {when}.': 'Approved. Going out {when}.',
  '{count} clients validés.': 'Emails approved for {count} clients.',
  'Validé, en essai : rien ne partira vraiment.': 'Approved as a test: nothing will really go out.',
  'Validé. Ça partira à la fin de la pause.': 'Approved. It will go out when the pause ends.',
  'Rien ne partira pour {name}.': 'Nothing will go out to {name}.',
  'Arrêter d’écrire à {name} ?': 'Stop writing to {name}?',
  'Les e-mails qui restent ne partiront pas.': 'The remaining emails won’t go out.',
  'Nouvel essai {when}.': 'Trying again {when}.',
  'Pas partis': 'Not sent',
  Bientôt: 'Coming up',
  'Prévus après la pause': 'Scheduled after the pause',
  'Derniers e-mails': 'Latest emails',
  '{step}, {when}': '{step}, {when}',
  '{step}, en ce moment': '{step}, right now',
  '{step}, un essai : rien n’est parti': '{step}, a test: nothing was sent',
  '{step} ne partira pas': '{step} won’t go out',
  '{step} ne partira pas : {reason}': '{step} won’t go out: {reason}',
  'le client a répondu': 'the client replied',
  'le client a répondu « stop »': 'the client replied “stop”',
  'l’adresse du client n’existe pas': 'the client’s address doesn’t exist',
  'le client ne veut plus être contacté': 'the client doesn’t want to be contacted any more',
  'le client n’est plus à démarcher': 'you’re no longer reaching out to this client',
  'quelqu’un a arrêté les envois': 'someone stopped the emails',
  'un envoi a échoué': 'an email couldn’t be sent',
  'la boîte d’envoi a été supprimée': 'the sending mailbox was deleted',
  'Un essai : rien ne partira vraiment': 'A test: nothing will really go out',
  'Depuis {address}': 'From {address}',
  'À {address}, ajouté {when}': 'To {address}, added {when}',

  // Envois automatiques : quand ça part
  'Quand ça part': 'When emails go out',
  'Du lundi au vendredi, de {start} à {end}, heure de Paris':
    'Monday to Friday, {start} to {end}, Paris time',
  'À partir de': 'From',
  'Du lundi au vendredi, heure de Paris': 'Monday to Friday, Paris time',
  'Jusqu’à': 'Until',
  'Il faut une heure.': 'Enter a time.',
  Relances: 'Follow-ups',
  '{first}, {second} et {last} jours après le premier e-mail':
    '{first}, {second} and {last} days after the first email',
  'Quand relancer': 'When to follow up',
  'En jours, comptés depuis le premier e-mail. Une réponse arrête tout.':
    'In days, counted from the first email. A reply stops everything.',
  'Première relance': 'First follow-up',
  'Deuxième relance': 'Second follow-up',
  'Écris des jours entre 1 et 90, chacun plus grand que celui d’avant : 3, 7 puis 14.':
    'Enter days between 1 and 90, each one higher than the one before: 3, 7 then 14.',
  'Remettre {first}, {second} et {last}': 'Go back to {first}, {second} and {last}',
  'Attendre sa réponse': 'Wait for their reply',
  'Après le dernier message. Ensuite, si tu ne l’as jamais eu au téléphone, il passe dans les appels.':
    'After the last message. Then, if you’ve never spoken on the phone, they move into your calls.',
  jours: 'days',
  'Tout se passe comme pour de vrai, sauf que rien ne part.':
    'Everything happens as if it were real, except that nothing goes out.',
  'Envoyer pour de vrai ?': 'Send for real?',
  'Ce que tu valides ensuite part vraiment chez tes clients. Ce que tu as validé en essai reste un essai.':
    'What you approve from now on really goes out to your clients. What you approved as a test stays a test.',
  'Maintenant, ça part pour de vrai': 'From now on, emails really go out',
  'C’est en mode essai': 'Test mode is on',

  // Boîtes d'envoi
  'Tes e-mails partent de ces adresses, et on y lit les réponses.':
    'Your emails go out from these addresses, and replies are read there.',
  'Pas encore de boîte': 'No mailboxes yet',
  '{count} boîtes d’envoi': '{count} sending mailboxes',
  '{sent} {sent:parti|partis} aujourd’hui sur {cap} au plus':
    '{sent} sent today, out of {cap} at most',
  'En pause : le dernier test a échoué': 'Paused: the last test failed',
  'Le dernier test a échoué': 'The last test failed',
  'On n’arrive pas à lire ses réponses': 'Its replies can’t be read',
  'En pause, et on n’arrive pas à lire ses réponses': 'Paused, and its replies can’t be read',
  'Pas encore testée': 'Not tested yet',
  Réponses: 'Replies',
  'Lues {when}, puis toutes les cinq minutes': 'Read {when}, then every five minutes',
  'Lues toutes les cinq minutes': 'Read every five minutes',
  'Lire maintenant': 'Read now',
  'Lecture…': 'Reading…',
  'Rien de nouveau': 'Nothing new',
  réponse: 'reply',
  réponses: 'replies',
  '{count} « stop »': '{count} “stop”',
  'adresse invalide': 'invalid address',
  'adresses invalides': 'invalid addresses',
  'Une boîte n’a pas répondu : la raison est écrite sous son adresse.':
    'One mailbox didn’t answer: the reason is under its address.',
  'Il manque la clé qui protège les mots de passe':
    'The key that protects the passwords is missing',
  'Crée-la une seule fois, dans un terminal :': 'Create it just once, in a terminal:',
  'Puis donne-la au serveur sous ce nom :': 'Then give it to the server under this name:',
  'Garde-la : si elle change, il faudra retaper le mot de passe de chaque boîte.':
    'Keep it: if it changes, you’ll have to type each mailbox’s password again.',
  'E-mails par jour au plus': 'Maximum emails per day',
  'Pour les prochaines boîtes. Celles déjà ajoutées gardent leur nombre.':
    'For the next mailboxes. The ones you’ve already added keep their own number.',
  'Démarrage en douceur': 'Gentle start',
  'Le plus d’e-mails par jour, pour chacun des premiers jours d’une boîte. Vide : elle envoie tout de suite autant que les autres.':
    'The most emails per day, for each of a mailbox’s first days. Empty: it sends as many as the others straight away.',
  '30 jours au plus.': '30 days at most.',
  'Temps entre deux e-mails': 'Time between two emails',
  'Au moins, depuis la même boîte': 'At least, from the same mailbox',
  minutes: 'minutes',
  'Les départs tombent au hasard dans la journée. Un client garde la même boîte du premier e-mail à la dernière relance.':
    'Emails go out at random times during the day. A client keeps the same mailbox from the first email to the last follow-up.',

  // Ajouter une boîte
  'L’adresse': 'The address',
  'Changer l’adresse': 'Change the address',
  'Adresse e-mail': 'Email address',
  'L’expéditeur que voient tes clients': 'The sender your clients see',
  Continuer: 'Continue',
  '16 lettres, données par Inboxkit ou créées dans le compte Google de la boîte. Ce n’est pas le mot de passe de la messagerie.':
    '16 letters, given by Inboxkit or created in the mailbox’s Google account. It’s not the password you use to open the mailbox.',
  'Ajouter et tester': 'Add and test',
  'Le test': 'The test',
  'On essaie d’envoyer, puis de lire. Quelques secondes…':
    'Trying to send, then to read. A few seconds…',
  'Envoyer (SMTP)': 'Sending (SMTP)',
  'Lire les réponses (IMAP)': 'Reading replies (IMAP)',
  '{name} : ça marche': '{name}: it works',
  '{name} : ça ne marche pas': '{name}: it doesn’t work',
  'La boîte est ajoutée. Elle reste en pause tant que le test n’a pas réussi.':
    'The mailbox is added. It stays paused until the test passes.',
  'Elle est en service.': 'It’s now in use.',
  'Refaire le test': 'Test again',
  'Elle est encore en pause : remets-la en service juste au-dessus.':
    'It’s still paused: put it back in use just above.',
  'M’envoyer un e-mail pour voir': 'Send me an email to see',
  Terminer: 'Finish',

  // Une boîte
  'En service': 'In use',
  'Elle envoie de nouveau': 'It’s sending again',
  'Elle est en pause': 'It’s paused',
  '{count} encore {count:prévu|prévus} aujourd’hui': '{count} more due today',
  'Réponses lues {when}': 'Replies read {when}',
  'Vérifier qu’elle marche': 'Check that it works',
  'Tout marchait {when}': 'Everything worked {when}',
  'Raté {when}': 'Failed {when}',
  Tester: 'Test',
  'Test en cours…': 'Testing…',
  'T’envoyer un e-mail de test': 'Send yourself a test email',
  'Pour voir s’il arrive, sous quel nom, et essayer le suivi':
    'To see if it arrives, under what name, and try the tracking',
  'Attends 10 secondes, ouvre-le dans ta messagerie, puis reviens ici.':
    'Wait 10 seconds, open it in your mail app, then come back here.',
  Envoyé: 'Sent',
  'T’envoyer un e-mail': 'Send yourself an email',
  'Il part vraiment, même en mode essai.': 'It really goes out, even in test mode.',
  'Ton adresse': 'Your address',
  'Envoyé à {address}. Regarde aussi dans les spams.':
    'Sent to {address}. Check your spam folder too.',
  'Réglages de la boîte': 'Mailbox settings',
  '{count} aujourd’hui : une boîte neuve démarre doucement':
    '{count} today: a new mailbox starts gently',
  'Il faut un nom.': 'Enter a name.',
  'Changé le {date}': 'Changed on {date}',
  'Changer et tester': 'Change and test',
  'Supprimer cette boîte': 'Delete this mailbox',
  'Supprimer {address} ?': 'Delete {address}?',
  '{count} {count:client ne recevra pas la suite de ses e-mails|clients ne recevront pas la suite de leurs e-mails}. On ne lira plus non plus les réponses à cette adresse.':
    '{count} {count:client|clients} won’t get the rest of their emails. Replies to this address won’t be read any more either.',
  'On ne pourra plus écrire de cette adresse, ni lire les réponses qui y arrivent.':
    'You won’t be able to write from this address any more, or read the replies that arrive there.',
  'Cette boîte n’existe plus.': 'This mailbox no longer exists.',

  // Instructions
  'Dis à l’IA comment travailler. Ce que tu changes ici compte dès la prochaine fois.':
    'Tell the AI how to work. What you change here counts from next time.',
  'C’est noté pour la prochaine fois': 'Noted for next time',
  Personnalisé: 'Customised',
  'Tes instructions': 'Your instructions',
  'Elles passent avant tout le reste. Deux choses ne bougent pas : elle n’invente rien, et elle répond sous la forme demandée.':
    'They come before everything else. Two things never change: it doesn’t make anything up, and it answers in the format it’s asked for.',
  'Changé le {date}.': 'Changed on {date}.',
  'Corriger ce qu’elle a appris': 'Correct what it has learnt',
  'Tout ce qu’elle lit': 'Everything it reads',
  'Et à la suite, ce qu’elle a appris.': 'Followed by what it has learnt.',
  'Réécrire le texte de départ': 'Rewrite the original text',
  'Texte de départ': 'Original text',
  'Ton texte remplace celui de l’application, qui ne le mettra plus à jour. Garde la forme de réponse demandée et l’interdiction d’inventer.':
    'Your text replaces the app’s own, and the app won’t update it any more. Keep the answer format it asks for, and the ban on making things up.',
  'Remettre le texte de l’application': 'Go back to the app’s text',
  'Quand tu appelles': 'When you call',
  'Le script d’appel': 'The call script',
  'Ce que tu dis au téléphone, du bonjour aux réponses aux objections.':
    'What you say on the phone, from hello to answering objections.',
  'Propose toujours de rappeler le jeudi après-midi.':
    'Always offer to call back on Thursday afternoon.',
  'Quand elle écrit pour toi': 'When it writes for you',
  'Trois versions du premier e-mail, des relances et du dernier message.':
    'Three versions of the first email, of the follow-ups and of the last message.',
  'Huit lignes au plus. Ne parle jamais d’Instagram.':
    'Eight lines at most. Never mention Instagram.',
  'Quand elle cherche des lieux': 'When it looks for places',
  'Quand elle lit': 'When it reads',
  'Lire le site d’un client': 'Reading a client’s website',
  'Note toujours le prix à l’heure.': 'Always write down the hourly price.',
  'Quand elle fait le point': 'When it takes stock',

  // Modèles et budget
  'Combien l’IA peut dépenser, et quel modèle travaille pour toi.':
    'How much the AI can spend, and which model works for you.',
  'Dépensé en {month}': 'Spent in {month}',
  'Il reste {amount}': '{amount} left',
  'Le budget est atteint : l’IA s’arrête jusqu’au mois prochain. Augmente-le pour continuer.':
    'The budget is used up: the AI stops until next month. Raise it to carry on.',
  'Part du budget du mois déjà dépensée': 'Share of the month’s budget already spent',
  'Budget du mois': 'Monthly budget',
  'Une fois dépensé, l’IA s’arrête jusqu’au mois suivant.':
    'Once it’s spent, the AI stops until the next month.',
  'Écris un montant entre {min} et {max}.': 'Enter an amount between {min} and {max}.',
  Monnaie: 'Currency',
  Dollar: 'Dollar',
  Euro: 'Euro',
  'L’IA se paie en dollars.': 'The AI is paid for in dollars.',
  'Un dollar vaut': 'One dollar is worth',
  'Écris un taux, par exemple 0,92.': 'Enter a rate, for example 0.92.',
  'Quel modèle fait quoi': 'Which model does what',
  'Elle y passe souvent : un modèle économique suffit.':
    'It does this a lot: a low-cost model is enough.',
  'Écrire pour toi': 'Writing for you',
  'E-mails, scripts d’appel, résumés': 'Emails, call scripts, summaries',
  'L’IA peut lire cette note': 'AI can read this note',
  'Il manque sa clé': 'Its key is missing',
  'Conseillé ici. {price}': 'Recommended here. {price}',
  '{input} lu, {output} écrit': '{input} read, {output} written',
  'Un autre modèle…': 'Another model…',
  'Un autre modèle': 'Another model',
  'Nom exact du modèle': 'Exact name of the model',
  'Recopie le nom tel que le donne le fournisseur, sans espace ni accent.':
    'Copy the name exactly as the provider gives it, without spaces or accents.',
  'Son prix n’est pas connu ici : il sera compté comme le modèle le plus cher.':
    'Its price isn’t known here: it will be counted as if it were the most expensive model.',
  'Pour choisir aussi un modèle d’OpenAI,': 'To choose an OpenAI model as well,',
  'ajoute sa clé': 'add its key',
  'Mois par mois': 'Month by month',
  '{cost}, {calls}': '{cost}, {calls}',
  'recherche web': 'web search',
  'recherches web': 'web searches',
  'Par rapport au mois le plus cher': 'Compared with the most expensive month',
  'Estimé d’après les prix publics des fournisseurs.':
    'Estimated from the providers’ public prices.',
  'Le prix des modèles': 'What the models cost',
  'Pour un million de jetons, des morceaux de mots : ce que l’IA lit, ce qu’elle relit, ce qu’elle écrit. Une recherche sur le web se paie en plus : {claude} les 1 000 avec Claude, {openai} avec OpenAI.':
    'For a million tokens, which are pieces of words: what the AI reads, reads again and writes. Web searches cost extra: {claude} per 1,000 with Claude, {openai} with OpenAI.',
  Modèle: 'Model',
  Lu: 'Read',
  Relu: 'Read again',
  Écrit: 'Written',
  'Remettre le budget de départ': 'Go back to the original budget',
  'La monnaie et les autres limites aussi': 'The currency and the other limits too',
  'Remettre les modèles de départ': 'Go back to the original models',
  'C’est remis comme au départ': 'Back to how it was at the start',

  // Ce qu'elle a appris

  // Sources
  'En place': 'In place',
  '{done} sur {total} en place': '{done} of {total} in place',
  'Ajouter la clé de {name}': 'Add the {name} key',
  'Claude, d’Anthropic': 'Claude, by Anthropic',
  'Pour chercher, lire et écrire': 'To search, read and write',
  'Pour choisir aussi ses modèles': 'To choose its models as well',

  // Une source
  '{done} sur {total}': '{done} of {total}',

  // Claude ou OpenAI ?

  // Sauvegardes et export
  'Toute la base': 'The whole database',
  'Un seul fichier, à garder en lieu sûr (SQLite)':
    'A single file, to keep somewhere safe (SQLite)',
  'Les clients': 'Clients',
  'Un tableau pour Excel ou Numbers (CSV)': 'A spreadsheet for Excel or Numbers (CSV)',
  'Le même genre de tableau (CSV)': 'The same kind of spreadsheet (CSV)',
  'Une sauvegarde se fait toute seule chaque jour. Les 14 dernières restent ici. Les fichiers déposés dans les modules n’en font pas partie.':
    'A backup is made automatically every day. The last 14 stay here. Files added in modules are not part of it.',
  Sauvegardé: 'Backed up',
  'Sauvegarde…': 'Backing up…',
  'Faite à la main': 'Made by hand',
  'Juste avant une restauration': 'Just before a restore',
  '{origin}, {size}': '{origin}, {size}',
  'Revenir à cette sauvegarde': 'Go back to this backup',
  'Autres actions, sauvegarde {when}': 'More actions, backup from {when}',
  'Revenir à un fichier que tu as gardé': 'Go back to a file you kept',
  'Une base téléchargée ici. Elle remplacera tout.':
    'A database downloaded from here. It will replace everything.',
  'Choisir le fichier': 'Choose the file',
  'Cette sauvegarde ne se lit pas.': 'This backup can’t be read.',
  'Remplacer toute la base ?': 'Replace the whole database?',
  'Clients, appels, e-mails, comptes et réglages reviennent à ce qu’ils étaient {when}.':
    'Clients, calls, emails, accounts and settings go back to this point: {when}.',
  'Clients, appels, e-mails, comptes et réglages sont remplacés par ceux de {file}.':
    'Clients, calls, emails, accounts and settings are replaced with the ones from {file}.',
  'Ce qu’il y a maintenant est sauvegardé juste avant : tu pourras y revenir.':
    'What’s there now is backed up just before: you’ll be able to go back to it.',
  'Des e-mails peuvent partir une deuxième fois.': 'Some emails may go out a second time.',
  'Ceux envoyés depuis cette copie y sont encore à envoyer.':
    'In this copy, the ones sent since it was made are still waiting to go out.',
  'Ils reprennent comme au moment de la copie.':
    'Sending carries on the way it was when the copy was made.',
  restaurer: 'restore',
  'Écris « {word} » pour confirmer': 'Type “{word}” to confirm',
  'Remplacer la base': 'Replace the database',
  'C’est restauré.': 'Restored.',
  'Un compte désactivé depuis a pu se rouvrir.':
    'An account you’ve turned off since may be open again.',
  'Vérifier les comptes': 'Check the accounts',
  'C’est restauré, et les envois automatiques sont en pause.':
    'Restored, and automatic sending is paused.',
  'Avant de les reprendre, arrête ceux qui sont déjà partis : ta boîte d’envoi garde tous les messages envoyés.':
    'Before you resume, stop the ones that have already gone out: your sending mailbox keeps every message it sent.',
  'Des e-mails déjà partis peuvent repartir : arrête-les tout de suite.':
    'Emails that have already gone out may go out again: stop them straight away.',
  'Voir ce qui est prévu': 'See what’s scheduled',
  Équipe: 'Team',
  ' / mois': ' / month',
  ' / an': ' / year',
  'Prix à définir': 'Price to be set',
  Claude: 'Claude',
  'Écris puis appuie sur Entrée': 'Type, then press Enter',
  Changer: 'Change',
  'À compléter': 'To fill in',
  'Envoyer pour de vrai': 'Send for real',
  'Mot de passe changé': 'Password changed',
  'Boîtes d’envoi': 'Sending mailboxes',
  'Mode essai': 'Test mode',
  'En pause': 'Paused',
  Réactiver: 'Reactivate',
  'Ajouter une boîte': 'Add a mailbox',
  'Nom affiché': 'Display name',
  'Mot de passe d’application': 'App password',
  'Boîte d’envoi': 'Sending mailbox',
  'Envoi…': 'Sending…',
  Fournisseur: 'Provider',
  'E-mails': 'Emails',
  'Retirer {name}': 'Remove {name}',
  'Nouveau mot de passe pour {name}': 'New password for {name}',
  Rôle: 'Role',
  'Nom de {name}': '{name}’s name',
  'Rôle de {name}': '{name}’s role',
  Exporter: 'Export',
  'Sauvegarder maintenant': 'Back up now',
  Télécharger: 'Download',
  'Aucune sauvegarde pour l’instant.': 'No backups yet.',
  'Retiré de la liste': 'Removed from the list',
  Facultatif: 'Optional',
  changement: 'change',
  changements: 'changes',
  'À valider': 'To approve',
  'Reprendre les envois': 'Resume sending',
  Archivé: 'Archived',
  Archiver: 'Archive',
  'Chargement…': 'Loading…',
  Pourquoi: 'Why',
  'Mettre les envois automatiques en pause': 'Pause automatic sending',
  'Tu les relanceras après avoir vérifié ce qui est prévu.':
    'Start it again once you’ve checked what’s planned.',
  'Mon activité': 'My business',
  'entreprise offre cible métier signature': 'business company offer target trade signature',
  Application: 'App',
  Modules: 'Modules',
  'extensions brancher ajouter fonction': 'extensions plugins connect add feature',
  'base télécharger restaurer': 'database download restore',
  'Le nom de ton entreprise': 'Your company name',
  'Écris les prix et les faits que l’IA a le droit d’avancer. Elle n’en inventera pas.':
    'Write down the prices and facts the AI is allowed to use. It won’t make any up.',
  'Tes bons clients': 'Your good clients',
  'Ceux à écarter': 'The ones to skip',
  'Ta signature dans les e-mails': 'Your email signature',
  'Ce que tu vends et à qui. L’IA s’en sert pour chercher, écrire et préparer tes appels.':
    'What you sell and to whom. The AI uses it to search, write and prepare your calls.',
  'Pour l’instant, ces textes viennent de tes modules : {names}.':
    'For now, these texts come from your modules: {names}.',
  'Voir les modules': 'See the modules',
  'Elle en tire sa fiche : ce qu’il fait, ses coordonnées, ses photos.':
    'It builds their profile from it: what they do, their contact details, their photos.',
  'Ajouter un module distant': 'Add a remote module',
  'Module distant': 'Remote module',
  'L’adresse du module': 'The module’s address',
  'Un service sur internet, écrit par toi ou par quelqu’un en qui tu as confiance.':
    'A service on the internet, written by you or by someone you trust.',
  'Accepter et installer': 'Accept and install',
  'Voir ce qu’il demande': 'See what it asks for',
  'Il pourra :': 'It will be able to:',
  '{name} est allumé': '{name} is on',
  '{name} est éteint. Ses données restent.': '{name} is off. Its data stays.',
  'Éteins d’abord {names}.': 'Turn off {names} first.',
  'Allume aussi {names}.': 'Also turns on {names}.',
  'Marche aussi avec {names}.': 'Also works with {names}.',
  'Relire sa carte d’identité': 'Read its manifest again',
  'Changer son secret': 'Change its secret',
  '{name} est à jour': '{name} is up to date',
  'Changer le secret de {name} ?': 'Change the secret of {name}?',
  'L’ancien ne marche plus tout de suite : le module attend le nouveau.':
    'The old one stops working right away: the module is waiting for the new one.',
  'Il ne reçoit plus rien et ses blocs disparaissent. Tes clients ne changent pas.':
    'It stops receiving anything and its blocks disappear. Your clients don’t change.',
  '{name} est retiré': '{name} is removed',
  'Ce que l’application sait faire en plus. Éteindre un module n’efface rien.':
    'The extra things the app can do. Turning a module off deletes nothing.',
  'Module distant, {host}': 'Remote module, {host}',
  'Il ne démarre pas : {reason}': 'It doesn’t start: {reason}',
  'Autres actions, {name}': 'More actions, {name}',
  'Allumer {name}': 'Turn on {name}',
  'Il demande maintenant plus de droits :': 'It now asks for more permissions:',
  Accepter: 'Accept',
  'Aucun module installé.': 'No modules installed.',
  'Son secret': 'Its secret',
  'Colle-le dans la configuration du module : il vérifie avec que les appels viennent bien d’ici. Je ne le remontrerai pas.':
    'Paste it into the module’s configuration: it uses it to check that calls really come from here. I won’t show it again.',
  'C’est fait': 'Done',
  'lire le nom, la ville, le site et l’étape de tes clients':
    'read your clients’ name, city, website and stage',
  'lire leurs e-mails, leurs numéros et le nom de ton contact':
    'read their emails, phone numbers and your contact’s name',
  'afficher des blocs dans leurs infos': 'show blocks in their details',
  'être prévenu de ce qui se passe : appels, e-mails, étapes':
    'be told what happens: calls, emails, stages',
  'Chacun finit par une ligne pour répondre « stop ».':
    'Each one ends with a line for replying “stop”.',
  'Le premier contient une image.': 'The first one includes an image.',
  'Clients supprimés': 'Deleted clients',
  'corbeille récupérer restaurer': 'trash bin recover restore',
  Journal: 'Journal',
  'historique qui a fait quoi suppressions ventes contrats':
    'history log who did what deletions sales contracts',
  Récupéré: 'Restored',
  'Sans nom': 'No name',
  'Supprimé par {name} le {date}. Effacé pour de bon le {end}.':
    'Deleted by {name} on {date}. Erased for good on {end}.',
  'Supprimé le {date}. Effacé pour de bon le {end}.':
    'Deleted on {date}. Erased for good on {end}.',
  '{name} est de retour': '{name} is back',
  'Tu as {days} jours pour en récupérer un, avec tout son historique. Ses envois automatiques restent arrêtés.':
    'You have {days} days to restore one, with their whole history. Their automatic emails stay stopped.',
  'Récupérer {name}': 'Restore {name}',
  Récupérer: 'Restore',
  'Aucun client supprimé.': 'No deleted clients.',
  '{name}, {moment}': '{name}, {moment}',
  'Qui a supprimé un client ou touché à une vente. Personne ne peut le modifier.':
    'Who deleted a client or changed a sale. Nobody can edit it.',
  Masquer: 'Hide',
  Retiré: 'Removed',
  'Rien pour l’instant. Les suppressions et les ventes s’inscrivent ici toutes seules.':
    'Nothing yet. Deletions and sales are recorded here by themselves.',
  'Voir la suite': 'See more',
  'Date de vente': 'Sale date',
  'Ce qui est vendu': 'What is sold',
  Paiements: 'Payments',
  Échéancier: 'Payment schedule',
  '{number}, signé le {date}': '{number}, signed on {date}',
  'Client supprimé': 'Client deleted',
  'Client récupéré': 'Client restored',
  'Client effacé pour de bon': 'Client erased for good',
  'Vente ajoutée': 'Sale added',
  'Vente modifiée': 'Sale changed',
  'Devis créé': 'Quote created',
  'Devis signé ajouté': 'Signed quote added',
  'Les quatre e-mails de la suite': 'The four emails of the sequence',
  'Les e-mails que tu demandes': 'The emails you ask for',
  'Un site internet, une relance, une réponse : ce que tu lui dis d’écrire.':
    'A website, a follow-up, a reply: whatever you tell it to write.',
  'Pour un site internet, propose toujours un appel de dix minutes.':
    'For a website, always offer a ten-minute call.',
  'Blocs des modules': 'Module blocks',
  '« {name} » au départ': '“{name}” originally',
  'Toujours montré': 'Always shown',
  'Montrer {name}': 'Show {name}',
  Menu: 'Menu',
  'Onglets d’un client': 'Client tabs',
  'Blocs d’un client': 'Client blocks',
  'Tout est revenu comme au départ': 'Everything is back to how it was',
  'Remettre comme au départ': 'Reset to default',
  Endroit: 'Place',
  'Écris un nombre.': 'Enter a number.',
  'Toute l’équipe': 'Whole team',
  Moi: 'Me',
  'Pour qui': 'For whom',
  'C’est ce que tout le monde voit au départ. Chacun peut ensuite arranger la sienne. Cacher ne bloque l’accès à personne.':
    'This is what everyone sees to begin with. Each person can then arrange their own. Hiding doesn’t block anyone’s access.',
  'Range, renomme ou cache ce que tu veux : ça ne change que ton écran.':
    'Reorder, rename or hide whatever you want: it only changes your screen.',
  'Tu as de nouveau la disposition de l’équipe': 'You’re back to the team’s layout',
  'Reprendre celle de l’équipe': 'Use the team’s layout',
  'Tu as arrangé cet endroit pour toi : ton écran garde tes choix.':
    'You arranged this place for yourself: your screen keeps your choices.',
  'Chez qui est cette boîte': 'Mailbox provider',
  'Son mot de passe': 'Its password',
  'Celui de cette adresse, le même que sur le webmail. Pas celui de ton compte Hostinger.':
    'The one for this address, same as in webmail. Not your Hostinger account password.',
  'Une boîte {provider}': 'A {provider} mailbox',
  'Changer le mot de passe': 'Change the password',
  'Ajoute ton adresse pour envoyer tes e-mails d’ici et savoir qui les ouvre.':
    'Add your address to send your emails from here and see who opens them.',
  'C’est un alias': 'This is an alias',
  'Adresse de connexion': 'Sign-in address',
  'La vraie boîte, celle dont tu tapes le mot de passe':
    'The real mailbox, the one whose password you will type',
  'Celui de {address}': 'The one for {address}',
  'Elle est en service. Envoie-toi un e-mail pour vérifier que l’alias est accepté.':
    'It is active. Send yourself an email to check that the alias is accepted.',
  'Alias : on se connecte avec {address}': 'Alias: signs in with {address}',
  Signature: 'Signature',
  'Une image n’a pas pu suivre : ajoute-la avec « Ajouter une image ».':
    'An image could not be copied: add it with “Add an image”.',
  'Je n’arrive pas à lire cette image.': 'I can’t read this image.',
  'Ajoutée en bas de chaque e-mail envoyé de cette adresse. Pour reprendre celle que tu as déjà : ouvre un de tes e-mails envoyés, copie la signature, colle-la ici. Son code HTML marche aussi.':
    'Added at the bottom of every email sent from this address. To reuse the one you already have: open one of your sent emails, copy the signature, paste it here. Its HTML code works too.',
  'Signature en HTML': 'Signature in HTML',
  'Colle le HTML de ta signature': 'Paste your signature’s HTML',
  'Modifier en HTML': 'Edit as HTML',
  'Voir le rendu': 'See the result',
  'Choisir un fichier HTML': 'Choose an HTML file',
  'Colle ou écris ta signature': 'Paste or write your signature',
  'Enregistrer la signature': 'Save signature',
  'Ajouter une image': 'Add an image',
  'Ajouter ma signature': 'Add my signature',
  'Alias ajouté. Ouvre-le et envoie-toi un e-mail de test.':
    'Alias added. Open it and send yourself a test email.',
  Alias: 'Aliases',
  'Écrire depuis une autre adresse de cette boîte': 'Write from another address of this mailbox',
  'Même mot de passe, les réponses arrivent au même endroit':
    'Same password, replies arrive in the same place',
  'Ajouter un alias': 'Add an alias',
  'Il doit déjà exister chez {provider}.': 'It must already exist at {provider}.',
  'Inboxkit : le service repéré pour les boîtes préchauffées et la chauffe continue.':
    'Inboxkit: the shortlisted provider for pre-warmed mailboxes and ongoing warm-up.',
  'Alias de {address}': 'Alias of {address}',
  'Ton adresse par défaut': 'Your default address',
  'Mon adresse par défaut': 'My default address',
  'Tous tes e-mails partent d’ici, sauf si tu en choisis une autre':
    'All your emails leave from here, unless you choose another one',
  'Tes e-mails partent maintenant de cette adresse': 'Your emails now leave from this address',
  'Tu n’as plus d’adresse par défaut': 'You no longer have a default address',
  'En faire mon adresse par défaut': 'Make it my default address',
  'Tes clés': 'Your keys',
  'Clé enregistrée': 'Key saved',
  'Retirer la clé de {name} ?': 'Remove the {name} key?',
  'Ce qui s’en sert s’arrête tout de suite. Tu pourras en coller une autre.':
    'Whatever uses it stops right away. You can paste another one later.',
  'Donnée par le serveur': 'Set on the server',
  'En place, finit par {hint}': 'In place, ends in {hint}',
  'Changer la clé de {name}': 'Change the {name} key',
  'Clé de {name}': '{name} key',
  'Colle ta clé ici': 'Paste your key here',
  'Vérification…': 'Checking…',
  'Créer une clé': 'Create a key',
  'Retirer cette clé': 'Remove this key',
  'Tu paies directement ton fournisseur, au prix coûtant. Tes clés sont chiffrées et ne s’affichent plus, même à toi.':
    'You pay your provider directly, at cost. Your keys are encrypted and never shown again, even to you.',
  'proposer de nouveaux clients dans tes recherches': 'suggest new clients in your searches',
};
