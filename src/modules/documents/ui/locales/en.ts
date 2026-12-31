/** Interface texts of this module */
export const en: Record<string, string> = {
  Documents: 'Documents',
  'Ses documents': 'Their documents',
  'fichiers flyers propositions pdf excel': 'files flyers proposals pdf excel',
  'Ajouter un document': 'Add a document',
  'Ajout de {name}…': 'Adding {name}…',
  '{name} dépasse 25 Mo.': '{name} is over 25 MB.',
  '{count} {count:document ajouté|documents ajoutés}': '{count} {count:document|documents} added',
  'Aucun document pour l’instant': 'No documents yet',
  'Dépose ici les flyers, propositions ou plans que tu lui envoies, pour les retrouver sans chercher dans tes e-mails.':
    'Drop the flyers, proposals or plans you send them here, to find them without digging through your emails.',
  Renommer: 'Rename',
  'Renommer le document': 'Rename document',
  'Document renommé': 'Document renamed',
  'Le fichier est effacé pour de bon.': 'The file is deleted for good.',
  'Document supprimé': 'Document deleted',
  Dossiers: 'Folders',
  Fichiers: 'Files',
  Vide: 'Empty',
  '{count} {count:fichier|fichiers}': '{count} {count:file|files}',
  Nouveau: 'New',
  'Ajouter des fichiers': 'Add files',
  'À la racine, pour toute l’équipe': 'At the top level, for the whole team',
  'Dossier d’un client': 'A client’s folder',
  'Choisis le client, puis ajoute ses fichiers': 'Pick the client, then add their files',
  'Ouvrir le dossier': 'Open folder',
  'Voir le client': 'View client',
  'Chercher un fichier ou un client': 'Search files or clients',
  'Aucun client avec ces mots.': 'No client with these words.',
  'Rien avec ces mots.': 'Nothing with these words.',
  'Ce dossier est vide': 'This folder is empty',
  'Ajoute ici ce que tu lui envoies : flyer, proposition, plan. Tu le retrouveras aussi sur sa page.':
    'Add what you send them here: flyer, proposal, plan. You will also find it on their page.',
  'Ajoute ici tes flyers et tes tableaux. Pour ranger un fichier chez un client, ouvre son dossier avec « Nouveau ».':
    'Add your flyers and spreadsheets here. To file something under a client, open their folder with “New”.',
  'Ce dossier n’existe pas': 'This folder doesn’t exist',
  'Le client a été effacé, ou il est suivi par quelqu’un d’autre.':
    'The client was deleted, or someone else follows them.',
  'Revenir aux documents': 'Back to documents',
  'Déplacer le document': 'Move document',
  'Déplacer dans {name}': 'Move to {name}',
  'Déplacé dans {name}': 'Moved to {name}',
  'Ajouter dans {name}': 'Add to {name}',
  'Dans {name}': 'In {name}',
  'Ajouté {when}': 'Added {when}',
  'En liste': 'As a list',
  'En vignettes': 'As thumbnails',
};

/** Manifest texts and server messages */
export const enServer: Record<string, string> = {
  Documents: 'Documents',
  'Tes flyers, propositions et tableaux au même endroit, et ceux de chaque client sur sa page.':
    'Your flyers, proposals and spreadsheets in one place, and each client’s on their page.',
  'Document introuvable': 'Document not found',
  'Bucket privé où vont les documents.': 'Private bucket where documents go.',
  'Identifiant de la clé du stockage S3.': 'S3 storage key ID.',
  'Clé secrète du stockage S3.': 'S3 storage secret key.',
  'Adresse du stockage S3 ; vide pour AWS.': 'S3 storage address; empty for AWS.',
  'Région du stockage S3, « auto » sinon.': 'S3 storage region, “auto” otherwise.',
  '« true » pour MinIO : le bucket est dans l’adresse.':
    '“true” for MinIO: the bucket is part of the address.',
  'Le stockage des documents n’est pas branché. Voir Réglages, Modules.':
    'Document storage isn’t connected. See Settings, Modules.',
  'Le stockage des documents ne répond pas. Réessaie dans un instant.':
    'Document storage isn’t responding. Try again in a moment.',
  'Ce fichier n’est plus dans le stockage.': 'This file is no longer in storage.',
  'Ce fichier est vide.': 'This file is empty.',
};
