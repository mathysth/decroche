/** Lectures de sites en cours, en mémoire : un redémarrage du serveur les oublie, on relance à la main */
const running = new Set<number>();

export const isAnalyzing = (id: number): boolean => running.has(id);

/** false si une lecture est déjà en cours pour ce concurrent */
export function startAnalyzing(id: number): boolean {
  if (running.has(id)) return false;
  running.add(id);
  return true;
}

export function stopAnalyzing(id: number): void {
  running.delete(id);
}
