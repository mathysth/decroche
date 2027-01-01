/** Settings: a learned “consigne” is said “rule”, a found “lieu” “place” */
export const settings: Record<string, string> = {
  'Shipped with Décroche': 'Livrés avec Décroche',
  // The list on the left
  'Steps and statuses': 'Étapes et statuts',
  Labels: 'Étiquettes',
  'What you sell': 'Ce que tu vends',
  'Automatic sending': 'Envois automatiques',
  'Artificial intelligence': 'Intelligence artificielle',
  Instructions: 'Instructions',
  'Models and budget': 'Modèles et budget',
  'What it has learnt': 'Ce qu’elle a appris',
  'Backups and export': 'Sauvegardes et export',
  // Words to type in the ⌘K search to find a page, never displayed
  'password language french': 'mot de passe langue anglais',
  'accounts users salespeople admins': 'comptes utilisateurs commerciaux administrateurs',
  'journey pipeline colours columns': 'parcours couleurs colonnes',
  'products catalogue prices fields to fill in': 'produits catalogue prix champs à remplir',
  'blocklist opt-out unsubscribe': 'liste noire opposition',
  'sequences follow-ups scheduled pause delays test mode':
    'séquences relances programmés pause délais mode essai',
  'smtp imap addresses sender': 'smtp imap adresses expéditeur',
  'prompts tone scripts': 'prompts ton scripts',
  'claude openai spending cost currency minimum score api keys':
    'claude openai dépenses coût monnaie note minimum clés api',

  // What is used by several pages
  'More settings': 'Plus de réglages',
  'Show all ({count})': 'Tout afficher ({count})',
  Copied: 'Copié',
  Send: 'Envoyer',
  Language: 'Langue',
  Colours: 'Couleurs',
  'Original colour': 'Couleur d’origine',
  Blue: 'Bleu',
  Teal: 'Canard',
  'Dark green': 'Vert foncé',
  Ochre: 'Ocre',
  Orange: 'Orange',
  Red: 'Rouge',
  Pink: 'Rose',
  Purple: 'Violet',
  Slate: 'Ardoise',
  Grey: 'Gris',
  Black: 'Noir',
  'Enter a number between {min} and {max}.': 'Écris un nombre entre {min} et {max}.',
  '{max} at most: remove one to add another.': '{max} au plus : enlèves-en un pour en ajouter.',
  '{setting} didn’t change. {reason}': '{setting} n’a pas changé. {reason}',
  'Leave without saving?': 'Quitter sans enregistrer ?',
  'What you’ve just written will be lost.': 'Ce que tu viens d’écrire sera perdu.',
  Leave: 'Quitter',
  'Paste it into the server’s environment, or into {file} on your computer. Then restart the app.':
    'À coller dans les variables du serveur, ou dans {file} sur ton ordinateur. Redémarre ensuite l’application.',

  // My account
  'An administrator can change it.': 'Un administrateur peut le changer.',
  'This is what you log in with.': 'Tu te connectes avec.',
  'On this device.': 'Sur cet appareil.',
  'Change your password': 'Changer ton mot de passe',
  'This device stays logged in. On the others, you’ll have to log in again.':
    'Cet appareil reste connecté. Sur les autres, il faudra te reconnecter.',
  'Current password': 'Celui d’aujourd’hui',
  'New password': 'Le nouveau',
  'New password, once more': 'Le nouveau, encore une fois',
  'The two new passwords don’t match.': 'Tu n’as pas tapé deux fois le même mot de passe.',

  // Team
  'An administrator sees everything. A salesperson sees their own clients and searches.':
    'Un administrateur voit tout. Un commercial voit ses clients et ses recherches.',
  you: 'toi',
  '{clients}, last logged in {when}': '{clients}, dernière connexion {when}',
  '{clients}, never logged in': '{clients}, aucune connexion',
  'Add someone': 'Ajouter quelqu’un',
  'Their own clients, searches and sales': 'Ses clients, ses recherches, ses ventes',
  'Everything, including the settings': 'Tout, y compris les réglages',
  'To log in': 'Pour se connecter',
  'Leave it empty and we’ll create one. Otherwise, at least 12 characters.':
    'Laisse vide, on en crée un. Sinon, 12 caractères au moins.',
  'It needs at least 12 characters.': 'Il faut 12 caractères au moins.',
  '{name} can now log in': '{name} peut se connecter',
  '{name}’s password': 'Le mot de passe de {name}',
  'Give it to them with their address, {email}. Write it down now, it won’t be shown again.':
    'À donner avec son adresse, {email}. Note-le maintenant, il ne s’affichera plus.',
  'I’ve written it down': 'Je l’ai noté',
  'Give them a new password': 'Lui donner un nouveau mot de passe',
  'The old one stops working, and they’ll have to log in again everywhere.':
    'L’ancien ne marche plus, et il faudra se reconnecter partout.',
  'Stop being an administrator?': 'Ne plus être administrateur ?',
  'You’ll lose access to the settings straight away. Another administrator can give it back to you.':
    'Tu perds les réglages tout de suite. Un autre administrateur pourra te les rendre.',
  'Become a salesperson': 'Devenir commercial',
  'There must always be one active administrator.': 'Il faut toujours un administrateur actif.',
  'Deactivate their account': 'Désactiver son compte',
  'Deactivate your account': 'Désactiver ton compte',
  'Deactivate your own account?': 'Désactiver ton propre compte ?',
  'You’ll be logged out straight away. Another administrator can reactivate your account.':
    'Ta session se ferme tout de suite. Un autre administrateur pourra le réactiver.',
  'Deactivate my account': 'Désactiver mon compte',
  '{name}’s account deactivated': 'Compte de {name} désactivé',
  '{name}’s account reactivated': 'Compte de {name} réactivé',
  'Deactivated accounts': 'Comptes désactivés',
  'They can’t log in any more. Their clients stay in their name and still get their automatic emails.':
    'Ils ne se connectent plus. Leurs clients restent à leur nom et reçoivent encore leurs e-mails automatiques.',
  '{clients} still in their name': '{clients} encore à son nom',

  // Stages and statuses
  'Where a client is up to, and what that changes. Each status has its own list in Clients.':
    'Où en est un client, et ce que ça change. Chaque statut a sa liste dans Clients.',
  'Drag a row to change their order in the menus.':
    'Glisse une ligne pour changer leur ordre dans les menus.',
  'Step {step}.': 'Étape {step}.',
  'They’re in your calls to make.': 'Il est dans les appels à passer.',
  'No one picked up: they’re back in your calls two days later.':
    'Personne n’a répondu : il revient dans les appels deux jours plus tard.',
  'They’re back in your calls on the date you choose.':
    'Il revient dans les appels à la date choisie.',
  'They want to know more: write to them, or call them back.':
    'Il veut en savoir plus : on lui écrit, ou on le rappelle.',
  'Sets itself when you write to them before knowing what they think. You’re waiting for their reply.':
    'Se met tout seul quand on lui écrit sans connaître encore son avis. On attend sa réponse.',
  'They’ve paid. Set by itself as soon as you record a payment.':
    'Il a payé. Se met tout seul dès que tu notes un paiement.',
  'They said no: no more calls or emails, and their reason is kept.':
    'Il a dit non : plus d’appel ni d’e-mail, et sa raison est gardée.',
  'No more calls or emails at all.': 'Plus aucun appel ni e-mail.',
  'You look after them yourself: no calls or emails planned.':
    'C’est toi qui le suis : aucun appel ni e-mail prévu.',
  'Move {name}': 'Déplacer {name}',
  'Drag, or use the arrow keys': 'Glisse, ou utilise les flèches du clavier',
  '{name}, position {place} of {total}': '{name}, place {place} sur {total}',
  'Colour of {name}': 'Couleur de {name}',
  'New clients start in': 'Un nouveau client arrive dans',
  'Add a status': 'Ajouter un statut',
  'Added, with its own list in Clients': 'Ajouté, avec sa liste dans Clients',
  'Its colour': 'Sa couleur',
  'Delete {name}': 'Supprimer {name}',
  'New clients start here for now: they’ll go to the one you choose as well.':
    'Les nouveaux clients y arrivent aujourd’hui : ils iront aussi dans celui que tu choisis.',
  'Its {count} clients move to': 'Ses {count} clients passent dans',
  'Its client moves to': 'Son client passe dans',
  'The status that replaces it': 'Le statut qui le remplace',
  'Its list disappears from Clients. Other lists that use it switch to this status instead.':
    'Sa liste disparaît de Clients. Les autres listes qui l’utilisent prennent ce statut à la place.',
  'Status deleted, {clients} moved to {name}': 'Statut supprimé, {clients} dans {name}',
  'Status deleted': 'Statut supprimé',

  // Tags
  'Your own words for finding clients. The whole team shares them.':
    'Tes mots pour retrouver des clients. Toute l’équipe a les mêmes.',
  'Find or add a label': 'Chercher ou ajouter une étiquette',
  'No label with these words yet. You can add it.':
    'Aucune étiquette avec ces mots. Tu peux l’ajouter.',
  'No labels yet. Write the first one above.':
    'Aucune étiquette pour l’instant. Écris la première au-dessus.',
  '{count} {count:client|clients} will lose it, and no list will filter on it any more.':
    '{count} {count:client ne l’aura plus|clients ne l’auront plus}, et aucune liste ne filtrera plus dessus.',
  'No client has it.': 'Aucun client ne l’a.',

  // What you sell
  'Choose them in a client’s details: their sale and quote fill themselves in. Give them fields, like “Website link”, to find the clients who are missing one.':
    'Choisis-les dans les infos d’un client : sa vente et son devis se remplissent seuls. Ajoute-leur des champs, comme « Lien du site », pour retrouver les clients à qui il en manque un.',
  'Find a product': 'Chercher un produit',
  'No products match these words.': 'Aucun produit avec ces mots.',
  'Nothing to sell yet': 'Rien à vendre pour l’instant',
  'Start with what you sell most: a name and a price.':
    'Commence par ce que tu vends le plus : un nom et un prix.',
  'Nothing on sale right now.': 'Rien en vente pour l’instant.',
  'Planned for {clients}': 'Prévu pour {clients}',
  'Not planned for anyone yet': 'Prévu pour personne encore',
  'Your clients and sales keep it': 'Tes clients et tes ventes le gardent',
  Archived: 'Archivés',
  'No longer offered, but still on the clients and sales that have them':
    'Plus proposés, mais toujours sur les clients et les ventes qui les ont',
  'Put back on sale': 'Remettre en vente',
  'Back on sale': 'Remis en vente',
  '{min} to {max}': '{min} à {max}',
  'Its price': 'Son prix',
  'Between two prices': 'Entre deux prix',
  'For example: website redesign': 'Par exemple : refonte du site',
  'Enter the price in euros, for example 490.': 'Écris le prix en euros, par exemple 490.',
  'The second price must be higher than the first.':
    'Le deuxième prix doit être plus grand que le premier.',
  'Sales and quotes you’ve already made don’t change.':
    'Les ventes et les devis déjà faits ne changent pas.',
  'Copied onto the sale and the quote': 'Repris sur la vente et le devis',
  'Add a field to fill in': 'Ajouter un champ à remplir',
  'Website link, delivery date…': 'Lien du site, date de livraison…',
  'What goes in it': 'Ce qu’on y met',
  'A date or a number counts as text.': 'Une date ou un numéro, c’est du texte.',
  'It shows up in the details of every client you sell {product} to. You can then see here who’s still missing one.':
    'Il apparaît dans les infos de chaque client à qui tu vends {product}. Tu vois ensuite ici à qui il en manque un.',
  '{count} {count:client has it filled in, and the answer stays|clients have it filled in, and the answers stay}. To ask for something else, add a new field instead.':
    '{count} {count:client l’a rempli, sa réponse reste|clients l’ont rempli, leurs réponses restent}. Pour demander autre chose, ajoute plutôt un nouveau champ.',
  'This product already has a field with this name.': 'Ce produit a déjà un champ avec ce nom.',
  'Field added': 'Champ ajouté',
  '{count} filled in': '{count} {count:rempli|remplis}',
  '{count} to fill in': '{count} à remplir',
  'Filled in for everyone': 'Rempli pour tous',
  'Remove {name}?': 'Retirer {name} ?',
  '{count} {count:client has it filled in: the answer is|clients have it filled in: the answers are} lost, even if you create a field with the same name again.':
    '{count} {count:client l’a rempli : sa réponse est perdue|clients l’ont rempli : leurs réponses sont perdues}, même si tu recrées un champ du même nom.',
  'Field removed': 'Champ retiré',

  // Do not contact
  'They said no: no emails go out to them, and they won’t come back in your searches or imports.':
    'Ils ont dit non : aucun e-mail ne part vers eux, et ils ne reviennent ni dans tes recherches ni dans tes imports.',
  'Search, or paste an email, a number, a website':
    'Chercher, ou coller un e-mail, un numéro, un site',
  'It’s': 'C’est',
  'An email address': 'Un e-mail',
  'A phone number': 'Un numéro',
  'A website and all its email addresses': 'Un site et tous ses e-mails',
  'A company, by its SIRET': 'Une entreprise, par son SIRET',
  'The whole website, and its email addresses': 'Tout le site, et ses e-mails',
  'The whole company': 'Toute l’entreprise',
  'Since {date}': 'Depuis le {date}',
  '{reason}, since {date}': '{reason}, depuis le {date}',
  Added: 'Ajouté',
  'Already on the list': 'Déjà dans la liste',
  'Remove {value}?': 'Retirer {value} ?',
  'You’ll be able to write to them again, and find them in a search.':
    'On pourra de nouveau lui écrire, et le retrouver dans une recherche.',
  'No one yet. When someone asks you to stop, choose “Do not contact” in their conversation: they end up here.':
    'Personne pour l’instant. Quand quelqu’un te demande d’arrêter, choisis « Ne plus contacter » dans sa conversation : il arrive ici.',

  // Automatic sendings: is it going out
  'Nothing is going out yet': 'Rien ne part encore',
  'An administrator needs to add a sending mailbox first.':
    'Un administrateur doit d’abord ajouter une boîte d’envoi.',
  'You need a sending mailbox.': 'Il faut une boîte d’envoi.',
  'The key that protects the mailbox passwords is missing.':
    'Il manque la clé qui protège les mots de passe des boîtes.',
  Paused: 'En pause',
  'Scheduled emails are waiting. Replies are still being read.':
    'Les e-mails prévus attendent. Les réponses, elles, sont toujours lues.',
  'Nothing is going out': 'Rien ne part',
  '{count:The sending mailbox is|All sending mailboxes are} paused.':
    '{count:La boîte d’envoi est|Toutes les boîtes d’envoi sont} en pause.',
  'See the mailboxes': 'Voir les boîtes',
  'What you approve doesn’t really go out, except for {count} {count:email|emails} you approved before.':
    'Ce que tu valides ne part pas vraiment, sauf {count} {count:e-mail validé|e-mails validés} avant.',
  'What you approve goes through every step, but nothing really goes out.':
    'Ce que tu valides suit son chemin, mais rien ne part vraiment.',
  'Emails go out on their own': 'Ça part tout seul',
  'The next one goes out {when}, to {name}.': 'Prochain départ {when}, pour {name}.',
  'Nothing scheduled: the {count:email below is|emails below are} waiting for your approval.':
    'Rien de prévu : {count:l’e-mail ci-dessous attend|les e-mails ci-dessous attendent} ton accord.',
  'Nothing scheduled. The emails you prepare for a client end up here.':
    'Rien de prévu. Les e-mails que tu prépares pour un client arrivent ici.',
  'as soon as possible': 'dès que possible',
  'Sending again': 'C’est reparti',
  'Resume sending?': 'Reprendre les envois ?',
  '{count} overdue {count:email goes out as soon as possible|emails go out as soon as possible, one after the other}.':
    '{count} {count:e-mail en retard part dès que possible|e-mails en retard partent dès que possible, l’un après l’autre}.',

  // Automatic sendings: to approve, not sent, soon, sent
  'You approve, the first email goes out, then the follow-ups go out on their own until there’s a reply.':
    'Tu valides, le premier e-mail part, puis les relances suivent toutes seules jusqu’à une réponse.',
  Review: 'Relire',
  'Review {name}': 'Relire {name}',
  'Collapse {name}': 'Replier {name}',
  'Approve the send': 'Valider l’envoi',
  'Approve all': 'Tout valider',
  'Approve {count} {count:client|clients}': 'Valider {count} {count:client|clients}',
  'Tick {name}': 'Cocher {name}',
  'Send to {count} clients?': 'Envoyer à {count} clients ?',
  'The first email goes out as soon as possible, then the follow-ups go out on their own until there’s a reply.':
    'Le premier e-mail part dès que possible, puis les relances suivent toutes seules, jusqu’à une réponse.',
  'Send all': 'Tout envoyer',
  '{count} not approved: the reason is under the name.':
    '{count} pas {count:validé|validés} : la raison est écrite sous le nom.',
  Approved: 'Validé',
  'Approved. Going out {when}.': 'Validé. Départ {when}.',
  'Emails approved for {count} clients.': '{count} clients validés.',
  'Approved as a test: nothing will really go out.': 'Validé, en essai : rien ne partira vraiment.',
  'Approved. It will go out when the pause ends.': 'Validé. Ça partira à la fin de la pause.',
  'Nothing will go out to {name}.': 'Rien ne partira pour {name}.',
  'Stop writing to {name}?': 'Arrêter d’écrire à {name} ?',
  'The remaining emails won’t go out.': 'Les e-mails qui restent ne partiront pas.',
  'Trying again {when}.': 'Nouvel essai {when}.',
  'Not sent': 'Pas partis',
  'Coming up': 'Bientôt',
  'Scheduled after the pause': 'Prévus après la pause',
  'Latest emails': 'Derniers e-mails',
  '{step}, {when}': '{step}, {when}',
  '{step}, right now': '{step}, en ce moment',
  '{step}, a test: nothing was sent': '{step}, un essai : rien n’est parti',
  '{step} won’t go out': '{step} ne partira pas',
  '{step} won’t go out: {reason}': '{step} ne partira pas : {reason}',
  'the client replied': 'le client a répondu',
  'the client replied “stop”': 'le client a répondu « stop »',
  'the client’s address doesn’t exist': 'l’adresse du client n’existe pas',
  'the client doesn’t want to be contacted any more': 'le client ne veut plus être contacté',
  'you’re no longer reaching out to this client': 'le client n’est plus à démarcher',
  'someone stopped the emails': 'quelqu’un a arrêté les envois',
  'an email couldn’t be sent': 'un envoi a échoué',
  'the sending mailbox was deleted': 'la boîte d’envoi a été supprimée',
  'A test: nothing will really go out': 'Un essai : rien ne partira vraiment',
  'From {address}': 'Depuis {address}',
  'To {address}, added {when}': 'À {address}, ajouté {when}',

  // Automatic sendings: when it goes out
  'When emails go out': 'Quand ça part',
  'Monday to Friday, {start} to {end}, Paris time':
    'Du lundi au vendredi, de {start} à {end}, heure de Paris',
  From: 'À partir de',
  'Monday to Friday, Paris time': 'Du lundi au vendredi, heure de Paris',
  Until: 'Jusqu’à',
  'Enter a time.': 'Il faut une heure.',
  'Follow-ups': 'Relances',
  '{first}, {second} and {last} days after the first email':
    '{first}, {second} et {last} jours après le premier e-mail',
  'When to follow up': 'Quand relancer',
  'In days, counted from the first email. A reply stops everything.':
    'En jours, comptés depuis le premier e-mail. Une réponse arrête tout.',
  'First follow-up': 'Première relance',
  'Second follow-up': 'Deuxième relance',
  'Enter days between 1 and 90, each one higher than the one before: 3, 7 then 14.':
    'Écris des jours entre 1 et 90, chacun plus grand que celui d’avant : 3, 7 puis 14.',
  'Go back to {first}, {second} and {last}': 'Remettre {first}, {second} et {last}',
  'Wait for their reply': 'Attendre sa réponse',
  'After the last message. Then, if you’ve never spoken on the phone, they move into your calls.':
    'Après le dernier message. Ensuite, si tu ne l’as jamais eu au téléphone, il passe dans les appels.',
  days: 'jours',
  'Everything happens as if it were real, except that nothing goes out.':
    'Tout se passe comme pour de vrai, sauf que rien ne part.',
  'Send for real?': 'Envoyer pour de vrai ?',
  'What you approve from now on really goes out to your clients. What you approved as a test stays a test.':
    'Ce que tu valides ensuite part vraiment chez tes clients. Ce que tu as validé en essai reste un essai.',
  'From now on, emails really go out': 'Maintenant, ça part pour de vrai',
  'Test mode is on': 'C’est en mode essai',

  // Sending mailboxes
  'Your emails go out from these addresses, and replies are read there.':
    'Tes e-mails partent de ces adresses, et on y lit les réponses.',
  'No mailboxes yet': 'Pas encore de boîte',
  '{count} sending mailboxes': '{count} boîtes d’envoi',
  '{sent} sent today, out of {cap} at most':
    '{sent} {sent:parti|partis} aujourd’hui sur {cap} au plus',
  'Paused: the last test failed': 'En pause : le dernier test a échoué',
  'The last test failed': 'Le dernier test a échoué',
  'Its replies can’t be read': 'On n’arrive pas à lire ses réponses',
  'Paused, and its replies can’t be read': 'En pause, et on n’arrive pas à lire ses réponses',
  'Not tested yet': 'Pas encore testée',
  Replies: 'Réponses',
  'Read {when}, then every five minutes': 'Lues {when}, puis toutes les cinq minutes',
  'Read every five minutes': 'Lues toutes les cinq minutes',
  'Read now': 'Lire maintenant',
  'Nothing new': 'Rien de nouveau',
  '{count} “stop”': '{count} « stop »',
  'One mailbox didn’t answer: the reason is under its address.':
    'Une boîte n’a pas répondu : la raison est écrite sous son adresse.',
  'The key that protects the passwords is missing':
    'Il manque la clé qui protège les mots de passe',
  'Create it just once, in a terminal:': 'Crée-la une seule fois, dans un terminal :',
  'Then give it to the server under this name:': 'Puis donne-la au serveur sous ce nom :',
  'Keep it: if it changes, you’ll have to type each mailbox’s password again.':
    'Garde-la : si elle change, il faudra retaper le mot de passe de chaque boîte.',
  'Maximum emails per day': 'E-mails par jour au plus',
  'For the next mailboxes. The ones you’ve already added keep their own number.':
    'Pour les prochaines boîtes. Celles déjà ajoutées gardent leur nombre.',
  'Gentle start': 'Démarrage en douceur',
  'The most emails per day, for each of a mailbox’s first days. Empty: it sends as many as the others straight away.':
    'Le plus d’e-mails par jour, pour chacun des premiers jours d’une boîte. Vide : elle envoie tout de suite autant que les autres.',
  '30 days at most.': '30 jours au plus.',
  'Time between two emails': 'Temps entre deux e-mails',
  'At least, from the same mailbox': 'Au moins, depuis la même boîte',
  minutes: 'minutes',
  'Emails go out at random times during the day. A client keeps the same mailbox from the first email to the last follow-up.':
    'Les départs tombent au hasard dans la journée. Un client garde la même boîte du premier e-mail à la dernière relance.',

  // Add a mailbox
  'The address': 'L’adresse',
  'Change the address': 'Changer l’adresse',
  'Email address': 'Adresse e-mail',
  'The sender your clients see': 'L’expéditeur que voient tes clients',
  Continue: 'Continuer',
  '16 letters, given by Inboxkit or created in the mailbox’s Google account. It’s not the password you use to open the mailbox.':
    '16 lettres, données par Inboxkit ou créées dans le compte Google de la boîte. Ce n’est pas le mot de passe de la messagerie.',
  'Add and test': 'Ajouter et tester',
  'The test': 'Le test',
  'Trying to send, then to read. A few seconds…':
    'On essaie d’envoyer, puis de lire. Quelques secondes…',
  'Sending (SMTP)': 'Envoyer (SMTP)',
  'Reading replies (IMAP)': 'Lire les réponses (IMAP)',
  '{name}: it works': '{name} : ça marche',
  '{name}: it doesn’t work': '{name} : ça ne marche pas',
  'The mailbox is added. It stays paused until the test passes.':
    'La boîte est ajoutée. Elle reste en pause tant que le test n’a pas réussi.',
  'It’s now in use.': 'Elle est en service.',
  'Test again': 'Refaire le test',
  'It’s still paused: put it back in use just above.':
    'Elle est encore en pause : remets-la en service juste au-dessus.',
  'Send me an email to see': 'M’envoyer un e-mail pour voir',
  Finish: 'Terminer',

  // A mailbox
  'In use': 'En service',
  'It’s sending again': 'Elle envoie de nouveau',
  'It’s paused': 'Elle est en pause',
  '{count} more due today': '{count} encore {count:prévu|prévus} aujourd’hui',
  'Replies read {when}': 'Réponses lues {when}',
  'Check that it works': 'Vérifier qu’elle marche',
  'Everything worked {when}': 'Tout marchait {when}',
  'Failed {when}': 'Raté {when}',
  Test: 'Tester',
  'Testing…': 'Test en cours…',
  'Send yourself a test email': 'T’envoyer un e-mail de test',
  'To see if it arrives, under what name, and try the tracking':
    'Pour voir s’il arrive, sous quel nom, et essayer le suivi',
  'Wait 10 seconds, open it in your mail app, then come back here.':
    'Attends 10 secondes, ouvre-le dans ta messagerie, puis reviens ici.',
  Sent: 'Envoyé',
  'Send yourself an email': 'T’envoyer un e-mail',
  'It really goes out, even in test mode.': 'Il part vraiment, même en mode essai.',
  'Your address': 'Ton adresse',
  'Sent to {address}. Check your spam folder too.':
    'Envoyé à {address}. Regarde aussi dans les spams.',
  'Mailbox settings': 'Réglages de la boîte',
  '{count} today: a new mailbox starts gently':
    '{count} aujourd’hui : une boîte neuve démarre doucement',
  'Enter a name.': 'Il faut un nom.',
  'Changed on {date}': 'Changé le {date}',
  'Change and test': 'Changer et tester',
  'Delete this mailbox': 'Supprimer cette boîte',
  'Delete {address}?': 'Supprimer {address} ?',
  '{count} {count:client|clients} won’t get the rest of their emails. Replies to this address won’t be read any more either.':
    '{count} {count:client ne recevra pas la suite de ses e-mails|clients ne recevront pas la suite de leurs e-mails}. On ne lira plus non plus les réponses à cette adresse.',
  'You won’t be able to write from this address any more, or read the replies that arrive there.':
    'On ne pourra plus écrire de cette adresse, ni lire les réponses qui y arrivent.',
  'This mailbox no longer exists.': 'Cette boîte n’existe plus.',

  // Instructions
  'Tell the AI how to work. What you change here counts from next time.':
    'Dis à l’IA comment travailler. Ce que tu changes ici compte dès la prochaine fois.',
  'Noted for next time': 'C’est noté pour la prochaine fois',
  Customised: 'Personnalisé',
  'Your instructions': 'Tes instructions',
  'They come before everything else. Two things never change: it doesn’t make anything up, and it answers in the format it’s asked for.':
    'Elles passent avant tout le reste. Deux choses ne bougent pas : elle n’invente rien, et elle répond sous la forme demandée.',
  'Changed on {date}.': 'Changé le {date}.',
  'Correct what it has learnt': 'Corriger ce qu’elle a appris',
  'Everything it reads': 'Tout ce qu’elle lit',
  'Followed by what it has learnt.': 'Et à la suite, ce qu’elle a appris.',
  'Rewrite the original text': 'Réécrire le texte de départ',
  'Original text': 'Texte de départ',
  'Your text replaces the app’s own, and the app won’t update it any more. Keep the answer format it asks for, and the ban on making things up.':
    'Ton texte remplace celui de l’application, qui ne le mettra plus à jour. Garde la forme de réponse demandée et l’interdiction d’inventer.',
  'Go back to the app’s text': 'Remettre le texte de l’application',
  'When you call': 'Quand tu appelles',
  'The call script': 'Le script d’appel',
  'What you say on the phone, from hello to answering objections.':
    'Ce que tu dis au téléphone, du bonjour aux réponses aux objections.',
  'Always offer to call back on Thursday afternoon.':
    'Propose toujours de rappeler le jeudi après-midi.',
  'When it writes for you': 'Quand elle écrit pour toi',
  'Three versions of the first email, of the follow-ups and of the last message.':
    'Trois versions du premier e-mail, des relances et du dernier message.',
  'Eight lines at most. Never mention Instagram.':
    'Huit lignes au plus. Ne parle jamais d’Instagram.',
  'When it looks for places': 'Quand elle cherche des lieux',
  'When it reads': 'Quand elle lit',
  'Reading a client’s website': 'Lire le site d’un client',
  'Always write down the hourly price.': 'Note toujours le prix à l’heure.',
  'When it takes stock': 'Quand elle fait le point',

  // Models and budget
  'How much the AI can spend, and which model works for you.':
    'Combien l’IA peut dépenser, et quel modèle travaille pour toi.',
  'Spent in {month}': 'Dépensé en {month}',
  '{amount} left': 'Il reste {amount}',
  'The budget is used up: the AI stops until next month. Raise it to carry on.':
    'Le budget est atteint : l’IA s’arrête jusqu’au mois prochain. Augmente-le pour continuer.',
  'Share of the month’s budget already spent': 'Part du budget du mois déjà dépensée',
  'Monthly budget': 'Budget du mois',
  'Once it’s spent, the AI stops until the next month.':
    'Une fois dépensé, l’IA s’arrête jusqu’au mois suivant.',
  'Enter an amount between {min} and {max}.': 'Écris un montant entre {min} et {max}.',
  Currency: 'Monnaie',
  Dollar: 'Dollar',
  Euro: 'Euro',
  'The AI is paid for in dollars.': 'L’IA se paie en dollars.',
  'One dollar is worth': 'Un dollar vaut',
  'Enter a rate, for example 0.92.': 'Écris un taux, par exemple 0,92.',
  'Which model does what': 'Quel modèle fait quoi',
  'It does this a lot: a low-cost model is enough.':
    'Elle y passe souvent : un modèle économique suffit.',
  'Writing for you': 'Écrire pour toi',
  'Emails, call scripts, summaries': 'E-mails, scripts d’appel, résumés',
  'AI can read this note': 'L’IA peut lire cette note',
  'Its key is missing': 'Il manque sa clé',
  'Recommended here. {price}': 'Conseillé ici. {price}',
  '{input} read, {output} written': '{input} lu, {output} écrit',
  'Another model…': 'Un autre modèle…',
  'Another model': 'Un autre modèle',
  'Exact name of the model': 'Nom exact du modèle',
  'Copy the name exactly as the provider gives it, without spaces or accents.':
    'Recopie le nom tel que le donne le fournisseur, sans espace ni accent.',
  'Its price isn’t known here: it will be counted as if it were the most expensive model.':
    'Son prix n’est pas connu ici : il sera compté comme le modèle le plus cher.',
  'To choose an OpenAI model as well,': 'Pour choisir aussi un modèle d’OpenAI,',
  'add its key': 'ajoute sa clé',
  'Month by month': 'Mois par mois',
  '{cost}, {calls}': '{cost}, {calls}',
  'Compared with the most expensive month': 'Par rapport au mois le plus cher',
  'Estimated from the providers’ public prices.':
    'Estimé d’après les prix publics des fournisseurs.',
  'What the models cost': 'Le prix des modèles',
  'For a million tokens, which are pieces of words: what the AI reads, reads again and writes. Web searches cost extra: {claude} per 1,000 with Claude, {openai} with OpenAI.':
    'Pour un million de jetons, des morceaux de mots : ce que l’IA lit, ce qu’elle relit, ce qu’elle écrit. Une recherche sur le web se paie en plus : {claude} les 1 000 avec Claude, {openai} avec OpenAI.',
  Model: 'Modèle',
  Read: 'Lu',
  'Read again': 'Relu',
  Written: 'Écrit',
  'Go back to the original budget': 'Remettre le budget de départ',
  'The currency and the other limits too': 'La monnaie et les autres limites aussi',
  'Go back to the original models': 'Remettre les modèles de départ',
  'Back to how it was at the start': 'C’est remis comme au départ',

  // What it has learned

  // Sources
  'In place': 'En place',
  '{done} of {total} in place': '{done} sur {total} en place',
  'Add the {name} key': 'Ajouter la clé de {name}',
  'Claude, by Anthropic': 'Claude, d’Anthropic',
  'To search, read and write': 'Pour chercher, lire et écrire',
  'To choose its models as well': 'Pour choisir aussi ses modèles',

  // A source
  '{done} of {total}': '{done} sur {total}',

  // Claude or OpenAI?

  // Backups and export
  'The whole database': 'Toute la base',
  'A single file, to keep somewhere safe (SQLite)':
    'Un seul fichier, à garder en lieu sûr (SQLite)',
  'The clients': 'Les clients',
  'A spreadsheet for Excel or Numbers (CSV)': 'Un tableau pour Excel ou Numbers (CSV)',
  'The same kind of spreadsheet (CSV)': 'Le même genre de tableau (CSV)',
  'A backup is made automatically every day. The last 14 stay here. Files added in modules are not part of it.':
    'Une sauvegarde se fait toute seule chaque jour. Les 14 dernières restent ici. Les fichiers déposés dans les modules n’en font pas partie.',
  'Backed up': 'Sauvegardé',
  'Backing up…': 'Sauvegarde…',
  'Made by hand': 'Faite à la main',
  'Just before a restore': 'Juste avant une restauration',
  '{origin}, {size}': '{origin}, {size}',
  'Go back to this backup': 'Revenir à cette sauvegarde',
  'More actions, backup from {when}': 'Autres actions, sauvegarde {when}',
  'Go back to a file you kept': 'Revenir à un fichier que tu as gardé',
  'A database downloaded from here. It will replace everything.':
    'Une base téléchargée ici. Elle remplacera tout.',
  'Choose the file': 'Choisir le fichier',
  'This backup can’t be read.': 'Cette sauvegarde ne se lit pas.',
  'Replace the whole database?': 'Remplacer toute la base ?',
  'Clients, calls, emails, accounts and settings go back to this point: {when}.':
    'Clients, appels, e-mails, comptes et réglages reviennent à ce qu’ils étaient {when}.',
  'Clients, calls, emails, accounts and settings are replaced with the ones from {file}.':
    'Clients, appels, e-mails, comptes et réglages sont remplacés par ceux de {file}.',
  'What’s there now is backed up just before: you’ll be able to go back to it.':
    'Ce qu’il y a maintenant est sauvegardé juste avant : tu pourras y revenir.',
  'Some emails may go out a second time.': 'Des e-mails peuvent partir une deuxième fois.',
  'In this copy, the ones sent since it was made are still waiting to go out.':
    'Ceux envoyés depuis cette copie y sont encore à envoyer.',
  'Sending carries on the way it was when the copy was made.':
    'Ils reprennent comme au moment de la copie.',
  restore: 'restaurer',
  'Type “{word}” to confirm': 'Écris « {word} » pour confirmer',
  'Replace the database': 'Remplacer la base',
  'Restored.': 'C’est restauré.',
  'An account you’ve turned off since may be open again.':
    'Un compte désactivé depuis a pu se rouvrir.',
  'Check the accounts': 'Vérifier les comptes',
  'Restored, and automatic sending is paused.':
    'C’est restauré, et les envois automatiques sont en pause.',
  'Before you resume, stop the ones that have already gone out: your sending mailbox keeps every message it sent.':
    'Avant de les reprendre, arrête ceux qui sont déjà partis : ta boîte d’envoi garde tous les messages envoyés.',
  'Emails that have already gone out may go out again: stop them straight away.':
    'Des e-mails déjà partis peuvent repartir : arrête-les tout de suite.',
  'See what’s scheduled': 'Voir ce qui est prévu',
  Team: 'Équipe',
  ' / month': ' / mois',
  ' / year': ' / an',
  'Price to be set': 'Prix à définir',
  Claude: 'Claude',
  'Type, then press Enter': 'Écris puis appuie sur Entrée',
  Change: 'Changer',
  'Send for real': 'Envoyer pour de vrai',
  'Password changed': 'Mot de passe changé',
  'Sending mailboxes': 'Boîtes d’envoi',
  'Test mode': 'Mode essai',
  Reactivate: 'Réactiver',
  'Add a mailbox': 'Ajouter une boîte',
  'Display name': 'Nom affiché',
  'App password': 'Mot de passe d’application',
  'Sending mailbox': 'Boîte d’envoi',
  'Sending…': 'Envoi…',
  Provider: 'Fournisseur',
  Emails: 'E-mails',
  'Remove {name}': 'Retirer {name}',
  'New password for {name}': 'Nouveau mot de passe pour {name}',
  Role: 'Rôle',
  '{name}’s name': 'Nom de {name}',
  '{name}’s role': 'Rôle de {name}',
  Export: 'Exporter',
  'Back up now': 'Sauvegarder maintenant',
  Download: 'Télécharger',
  'No backups yet.': 'Aucune sauvegarde pour l’instant.',
  'Removed from the list': 'Retiré de la liste',
  Optional: 'Facultatif',
  'To approve': 'À valider',
  'Resume sending': 'Reprendre les envois',
  'Now archived': 'Archivé',
  Archive: 'Archiver',
  'Loading…': 'Chargement…',
  Why: 'Pourquoi',
  'Pause automatic sending': 'Mettre les envois automatiques en pause',
  'Start it again once you’ve checked what’s planned.':
    'Tu les relanceras après avoir vérifié ce qui est prévu.',
  'My business': 'Mon activité',
  'business company offer target trade signature': 'entreprise offre cible métier signature',
  App: 'Application',
  Modules: 'Modules',
  'extensions plugins connect add feature': 'extensions brancher ajouter fonction',
  'database download restore': 'base télécharger restaurer',
  'Your company name': 'Le nom de ton entreprise',
  'Write down the prices and facts the AI is allowed to use. It won’t make any up.':
    'Écris les prix et les faits que l’IA a le droit d’avancer. Elle n’en inventera pas.',
  'Your good clients': 'Tes bons clients',
  'The ones to skip': 'Ceux à écarter',
  'Your email signature': 'Ta signature dans les e-mails',
  'What you sell and to whom. The AI uses it to search, write and prepare your calls.':
    'Ce que tu vends et à qui. L’IA s’en sert pour chercher, écrire et préparer tes appels.',
  'For now, these texts come from your modules: {names}.':
    'Pour l’instant, ces textes viennent de tes modules : {names}.',
  'See the modules': 'Voir les modules',
  'It builds their profile from it: what they do, their contact details, their photos.':
    'Elle en tire sa fiche : ce qu’il fait, ses coordonnées, ses photos.',
  'Add a remote module': 'Ajouter un module distant',
  'Remote module': 'Module distant',
  'The module’s address': 'L’adresse du module',
  'A service on the internet, written by you or by someone you trust.':
    'Un service sur internet, écrit par toi ou par quelqu’un en qui tu as confiance.',
  'Accept and install': 'Accepter et installer',
  'See what it asks for': 'Voir ce qu’il demande',
  'It will be able to:': 'Il pourra :',
  '{name} is on': '{name} est allumé',
  '{name} is off. Its data stays.': '{name} est éteint. Ses données restent.',
  'Turn off {names} first.': 'Éteins d’abord {names}.',
  'Also turns on {names}.': 'Allume aussi {names}.',
  'Also works with {names}.': 'Marche aussi avec {names}.',
  'Read its manifest again': 'Relire sa carte d’identité',
  'Change its secret': 'Changer son secret',
  '{name} is up to date': '{name} est à jour',
  'Change the secret of {name}?': 'Changer le secret de {name} ?',
  'The old one stops working right away: the module is waiting for the new one.':
    'L’ancien ne marche plus tout de suite : le module attend le nouveau.',
  'It stops receiving anything and its blocks disappear. Your clients don’t change.':
    'Il ne reçoit plus rien et ses blocs disparaissent. Tes clients ne changent pas.',
  '{name} is removed': '{name} est retiré',
  'The extra things the app can do. Turning a module off deletes nothing.':
    'Ce que l’application sait faire en plus. Éteindre un module n’efface rien.',
  'Remote module, {host}': 'Module distant, {host}',
  'It doesn’t start: {reason}': 'Il ne démarre pas : {reason}',
  'More actions, {name}': 'Autres actions, {name}',
  'Turn on {name}': 'Allumer {name}',
  'It now asks for more permissions:': 'Il demande maintenant plus de droits :',
  Accept: 'Accepter',
  'No modules installed.': 'Aucun module installé.',
  'Its secret': 'Son secret',
  'Paste it into the module’s configuration: it uses it to check that calls really come from here. I won’t show it again.':
    'Colle-le dans la configuration du module : il vérifie avec que les appels viennent bien d’ici. Je ne le remontrerai pas.',
  'It’s done': 'C’est fait',
  'read your clients’ name, city, website and stage':
    'lire le nom, la ville, le site et l’étape de tes clients',
  'read their emails, phone numbers and your contact’s name':
    'lire leurs e-mails, leurs numéros et le nom de ton contact',
  'show blocks in their details': 'afficher des blocs dans leurs infos',
  'be told what happens: calls, emails, stages':
    'être prévenu de ce qui se passe : appels, e-mails, étapes',
  'Each one ends with a line for replying “stop”.':
    'Chacun finit par une ligne pour répondre « stop ».',
  'The first one includes an image.': 'Le premier contient une image.',
  'Deleted clients': 'Clients supprimés',
  'trash bin recover restore': 'corbeille récupérer restaurer',
  Journal: 'Journal',
  'history log who did what deletions sales contracts':
    'historique qui a fait quoi suppressions ventes contrats',
  Restored: 'Récupéré',
  'No name': 'Sans nom',
  'Deleted by {name} on {date}. Erased for good on {end}.':
    'Supprimé par {name} le {date}. Effacé pour de bon le {end}.',
  'Deleted on {date}. Erased for good on {end}.':
    'Supprimé le {date}. Effacé pour de bon le {end}.',
  '{name} is back': '{name} est de retour',
  'You have {days} days to restore one, with their whole history. Their automatic emails stay stopped.':
    'Tu as {days} jours pour en récupérer un, avec tout son historique. Ses envois automatiques restent arrêtés.',
  'Restore {name}': 'Récupérer {name}',
  Restore: 'Récupérer',
  'No deleted clients.': 'Aucun client supprimé.',
  '{name}, {moment}': '{name}, {moment}',
  'Who deleted a client or changed a sale. Nobody can edit it.':
    'Qui a supprimé un client ou touché à une vente. Personne ne peut le modifier.',
  Hide: 'Masquer',
  Removed: 'Retiré',
  'Nothing yet. Deletions and sales are recorded here by themselves.':
    'Rien pour l’instant. Les suppressions et les ventes s’inscrivent ici toutes seules.',
  'See more': 'Voir la suite',
  'Sale date': 'Date de vente',
  'What is sold': 'Ce qui est vendu',
  Payments: 'Paiements',
  'Payment schedule': 'Échéancier',
  '{number}, signed on {date}': '{number}, signé le {date}',
  'Client deleted': 'Client supprimé',
  'Client restored': 'Client récupéré',
  'Client erased for good': 'Client effacé pour de bon',
  'Sale added': 'Vente ajoutée',
  'Sale changed': 'Vente modifiée',
  'Quote created': 'Devis créé',
  'Signed quote added': 'Devis signé ajouté',
  'The four emails of the sequence': 'Les quatre e-mails de la suite',
  'The emails you ask for': 'Les e-mails que tu demandes',
  'A website, a follow-up, a reply: whatever you tell it to write.':
    'Un site internet, une relance, une réponse : ce que tu lui dis d’écrire.',
  'For a website, always offer a ten-minute call.':
    'Pour un site internet, propose toujours un appel de dix minutes.',
  'Module blocks': 'Blocs des modules',
  '“{name}” originally': '« {name} » au départ',
  'Always shown': 'Toujours montré',
  'Show {name}': 'Montrer {name}',
  Menu: 'Menu',
  'Client tabs': 'Onglets d’un client',
  'Client blocks': 'Blocs d’un client',
  'Everything is back to how it was': 'Tout est revenu comme au départ',
  'Reset to default': 'Remettre comme au départ',
  Where: 'Où',
  'Enter a number.': 'Écris un nombre.',
  'Whole team': 'Toute l’équipe',
  Me: 'Moi',
  'For whom': 'Pour qui',
  'This is what everyone sees to begin with. Each person can then arrange their own. Hiding doesn’t block anyone’s access.':
    'C’est ce que tout le monde voit au départ. Chacun peut ensuite arranger la sienne. Cacher ne bloque l’accès à personne.',
  'Reorder, rename or hide whatever you want: it only changes your screen.':
    'Range, renomme ou cache ce que tu veux : ça ne change que ton écran.',
  'You’re back to the team’s layout': 'Tu as de nouveau la disposition de l’équipe',
  'Use the team’s layout': 'Reprendre celle de l’équipe',
  'You arranged this place for yourself: your screen keeps your choices.':
    'Tu as arrangé cet endroit pour toi : ton écran garde tes choix.',
  'Mailbox provider': 'Chez qui est cette boîte',
  'Its password': 'Son mot de passe',
  'The one for this address, same as in webmail. Not your Hostinger account password.':
    'Celui de cette adresse, le même que sur le webmail. Pas celui de ton compte Hostinger.',
  'A {provider} mailbox': 'Une boîte {provider}',
  'Change the password': 'Changer le mot de passe',
  'Add your address to send your emails from here and see who opens them.':
    'Ajoute ton adresse pour envoyer tes e-mails d’ici et savoir qui les ouvre.',
  'This is an alias': 'C’est un alias',
  'Sign-in address': 'Adresse de connexion',
  'The real mailbox, the one whose password you will type':
    'La vraie boîte, celle dont tu tapes le mot de passe',
  'The one for {address}': 'Celui de {address}',
  'It is active. Send yourself an email to check that the alias is accepted.':
    'Elle est en service. Envoie-toi un e-mail pour vérifier que l’alias est accepté.',
  'Alias: signs in with {address}': 'Alias : on se connecte avec {address}',
  Signature: 'Signature',
  'An image could not be copied: add it with “Add an image”.':
    'Une image n’a pas pu suivre : ajoute-la avec « Ajouter une image ».',
  'I can’t read this image.': 'Je n’arrive pas à lire cette image.',
  'Added at the bottom of every email sent from this address. To reuse the one you already have: open one of your sent emails, copy the signature, paste it here. Its HTML code works too.':
    'Ajoutée en bas de chaque e-mail envoyé de cette adresse. Pour reprendre celle que tu as déjà : ouvre un de tes e-mails envoyés, copie la signature, colle-la ici. Son code HTML marche aussi.',
  'Signature in HTML': 'Signature en HTML',
  'Paste your signature’s HTML': 'Colle le HTML de ta signature',
  'Edit as HTML': 'Modifier en HTML',
  'See the result': 'Voir le rendu',
  'Choose an HTML file': 'Choisir un fichier HTML',
  'Paste or write your signature': 'Colle ou écris ta signature',
  'Save signature': 'Enregistrer la signature',
  'Add an image': 'Ajouter une image',
  'Add my signature': 'Ajouter ma signature',
  'Alias added. Open it and send yourself a test email.':
    'Alias ajouté. Ouvre-le et envoie-toi un e-mail de test.',
  Aliases: 'Alias',
  'Write from another address of this mailbox': 'Écrire depuis une autre adresse de cette boîte',
  'Same password, replies arrive in the same place':
    'Même mot de passe, les réponses arrivent au même endroit',
  'Add an alias': 'Ajouter un alias',
  'It must already exist at {provider}.': 'Il doit déjà exister chez {provider}.',
  'Inboxkit: the shortlisted provider for pre-warmed mailboxes and ongoing warm-up.':
    'Inboxkit : le service repéré pour les boîtes préchauffées et la chauffe continue.',
  'Alias of {address}': 'Alias de {address}',
  'Your default address': 'Ton adresse par défaut',
  'My default address': 'Mon adresse par défaut',
  'All your emails leave from here, unless you choose another one':
    'Tous tes e-mails partent d’ici, sauf si tu en choisis une autre',
  'Your emails now leave from this address': 'Tes e-mails partent maintenant de cette adresse',
  'You no longer have a default address': 'Tu n’as plus d’adresse par défaut',
  'Make it my default address': 'En faire mon adresse par défaut',
  'Your keys': 'Tes clés',
  'Key saved': 'Clé enregistrée',
  'Remove the {name} key?': 'Retirer la clé de {name} ?',
  'Whatever uses it stops right away. You can paste another one later.':
    'Ce qui s’en sert s’arrête tout de suite. Tu pourras en coller une autre.',
  'Set on the server': 'Donnée par le serveur',
  'In place, ends in {hint}': 'En place, finit par {hint}',
  'Change the {name} key': 'Changer la clé de {name}',
  '{name} key': 'Clé de {name}',
  'Paste your key here': 'Colle ta clé ici',
  'Checking…': 'Vérification…',
  'Create a key': 'Créer une clé',
  'Remove this key': 'Retirer cette clé',
  'You pay your provider directly, at cost. Your keys are encrypted and never shown again, even to you.':
    'Tu paies directement ton fournisseur, au prix coûtant. Tes clés sont chiffrées et ne s’affichent plus, même à toi.',
  'suggest new clients in your searches': 'proposer de nouveaux clients dans tes recherches',
};
