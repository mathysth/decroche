/** SMTP failure: refused for good, or cut off without knowing whether the message arrived? Pure function. */

interface SmtpFailure {
  code?: string;
  /** Last SMTP command; nodemailer records “CONN” for any connection drop, even in the middle of a message */
  command?: string;
  /** Server response: it spoke, so we know */
  responseCode?: number;
  /** Failed system call: “connect” and “getaddrinfo” precede any transmission */
  syscall?: string;
  timeoutType?: string;
}

/**
 * True if the message may have been delivered despite the error: never resend it automatically. When in doubt, true: an
 * e-mail to check by hand is better than the same one received twice.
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
