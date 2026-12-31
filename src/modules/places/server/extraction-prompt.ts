/** Lecture d'un site pour remplir sa fiche : celle du noyau, avec les salles, les tarifs, les horaires et les équipements */
/** `purpose` : à quoi servira la fiche (« pour préparer… ») */
export const extractionPrompt = (
  purpose: string,
) => `Tu extrais la fiche d'un établissement musical ou événementiel à partir du texte de son site web, ${purpose}.

Règles :
- N'invente jamais rien. Une donnée absente ou ambiguë vaut null (ou une liste vide), et tu l'expliques dans notes.
- activity : "studio" pour un studio de répétition, d'enregistrement, de mixage ou une école avec salles ; "venue" pour un lieu loué pour des événements (salle de concert, salle de réception, bar avec privatisation…).
- name : le nom commercial, tel qu'il apparaît (80 caractères au plus).
- description : 2 à 4 phrases factuelles en français, qui disent ce que propose l'établissement (salles, matériel, services), sans superlatifs ni promesses qui ne figurent pas sur le site.
- country : code ISO 3166-1 alpha-2 déduit de l'adresse, de l'indicatif téléphonique ou du domaine ; null si tu ne sais pas.
- siret : le SIRET (14 chiffres) ou le SIREN (9 chiffres) tel qu'écrit, souvent dans les mentions légales ; legalName : la raison sociale (SARL…, SAS…, association…).
- rooms : une entrée par salle ou espace réservable. equipment : liste courte d'éléments concrets (« Batterie Pearl Export », « Console SSL »). capacity : nombre de personnes ; surfaceM2 : surface en m², entier.
- prices : prix tels qu'affichés, TTC, convertis en centimes (25 € → 2500 ; 12,50 € → 1250). durationMin : durée de la prestation en minutes (« l'heure » → 60, « la séance de 3 h » → 180, « la journée » : la durée indiquée, sinon null). Un tarif commun à toutes les salles se répète dans chaque salle. Les tarifs d'abonnement, de cours ou de forfaits non liés à une salle vont dans notes, pas dans prices.
- amenities (lieux) : coche uniquement ce que le site affirme explicitement pour le lieu, dans la liste proposée : wifi, toilets, parking, step-free-access, wheelchair-accessible, outdoor-space (terrasse, jardin), air-conditioning, kitchen (cuisine à disposition), sound-system, stage… ; bar si le lieu a un bar ; on-site-catering si le lieu sert à manger ou propose son propre traiteur ; outside-catering-allowed si un traiteur extérieur est autorisé. Ne déduis rien d'une photo ou d'une habitude (« une salle de réception a forcément des toilettes » : non). Rien d'écrit → liste vide. Pour un studio, liste vide.
- smoking (lieux) : non_smoking (lieu non-fumeur), outdoor_area (espace fumeur extérieur, terrasse fumeurs), designated_area (fumoir ou espace fumeur dédié), smoking (fumer autorisé à l'intérieur) ; unknown si le site n'en dit rien.
- openingHours : weekday 0 = dimanche … 6 = samedi ; minutes depuis minuit ; une fermeture après minuit s'écrit 1440 + minutes (2 h → 1560). « 24 h/24 » → 0 à 1440. Horaires introuvables → liste vide.
- Photos : choisis uniquement des URL de la liste « Photos candidates », jamais d'autre. studioPhotoUrls : jusqu'à 10 photos de l'établissement (façade, salles, matériel), les plus parlantes d'abord, sans logos ni visuels d'événements. rooms[].photoUrls : jusqu'à 5 photos qui montrent clairement cette salle (nom de salle dans l'URL ou le texte alternatif).
- confidence : de 0 à 1, ta confiance dans l'ensemble de la fiche (site pauvre ou contradictoire → bas).
- notes : en français, courtes : ce qui manque (« Aucun tarif affiché »), ce qui est incertain, et les incohérences.`;
