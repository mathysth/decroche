/** Échec SMTP : refusé pour de bon, ou coupé sans qu'on sache si le message est arrivé ? Fonction pure. */

interface SmtpFailure {
  code?: string;
  /** Dernière commande SMTP ; nodemailer note « CONN » pour toute coupure de la connexion, même en plein message */
  command?: string;
  /** Réponse du serveur : il a parlé, donc on sait */
  responseCode?: number;
  /** Appel système en échec : « connect » et « getaddrinfo » précèdent toute transmission */
  syscall?: string;
  timeoutType?: string;
}

/**
 * Vrai si le message a pu être remis malgré l'erreur : ne jamais le renvoyer tout seul. Dans le doute, vrai : un e-mail
 * à vérifier à la main vaut mieux que le même reçu deux fois.
 */
export function deliveryUnknown(error: unknown): boolean {
  if (!error || typeof error !== 'object') return true;
  const { code, command, responseCode, syscall, timeoutType } = error as SmtpFailure;
  if (responseCode !== undefined && responseCode >= 400) return false;
  if (command === 'DATA') return true;
  if (command !== undefined && command !== 'CONN') return false;
  if (code === 'ETLS' || code === 'EDNS') return false;
  if (syscall === 'connect' || syscall === 'getaddrinfo') return false;
  return timeoutType !== 'CONNECT_TIMEOUT' && timeoutType !== 'GREETING_TIMEOUT';
}
