/**
 * Travail en cours, tous services confondus. Restaurer une sauvegarde pendant qu'un travail tourne mélangerait deux
 * bases : il a lu l'ancienne et écrirait dans la nouvelle, où le même numéro désigne un autre client.
 *
 * Les noms sont affichés à l'admin : en minuscules, à traduire dans ui/locales/en-server.ts.
 */
const running = new Map<string, number>();
const watchers = new Map<string, () => boolean>();

/** Signale un début ; renvoie la fonction à appeler une fois, à la fin */
export function beginActivity(name: string): () => void {
  running.set(name, (running.get(name) ?? 0) + 1);
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    const left = running.get(name)! - 1;
    if (left > 0) running.set(name, left);
    else running.delete(name);
  };
}

/** Signale un travail jusqu'à la fin de sa promesse, réussie ou non */
export async function trackActivity<T>(name: string, promise: Promise<T>): Promise<T> {
  const end = beginActivity(name);
  try {
    return await promise;
  } finally {
    end();
  }
}

/** Pour un service qui sait déjà s'il travaille (file de tâches…) : interrogé à chaque demande */
export function watchActivity(name: string, isActive: () => boolean): void {
  watchers.set(name, isActive);
}

/** Noms des travaux en cours, sans doublon */
export function activeWork(): string[] {
  const watched = [...watchers].filter(([, isActive]) => isActive()).map(([name]) => name);
  return [...new Set([...running.keys(), ...watched])];
}
