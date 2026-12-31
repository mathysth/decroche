/** Ce qu'un statut déclenche, dit comme on l'expliquerait à quelqu'un qui arrive */
import type { StatusRole } from '../../../shared/statuses';
import { tr } from '../../../shared/i18n';

export const BEHAVIOUR: Record<StatusRole, string> = {
  a_appeler: tr('Il est dans les appels à passer.'),
  pas_de_reponse: tr('Personne n’a répondu : il revient dans les appels deux jours plus tard.'),
  rappeler: tr('Il revient dans les appels à la date choisie.'),
  interesse: tr('Il veut en savoir plus : on lui écrit, ou on le rappelle.'),
  lien_envoye: tr(
    'Se met tout seul quand on lui écrit sans connaître encore son avis. On attend sa réponse.',
  ),
  converti: tr('Il a payé. Se met tout seul dès que tu notes un paiement.'),
  pas_interesse: tr('Il a dit non : plus d’appel ni d’e-mail, et sa raison est gardée.'),
  ne_plus_contacter: tr('Plus aucun appel ni e-mail.'),
  libre: tr('C’est toi qui le suis : aucun appel ni e-mail prévu.'),
};
