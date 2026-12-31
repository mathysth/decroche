/** Ce que les écrans partagent : les brouillons, le choix des images, et une action à la fois */
import { reactive, ref } from 'vue';
import { core, kept } from 'decroche';

/** Réponses commencées, par « boîte:message » */
export const replies = kept('replies', {});
/** Le nouvel e-mail commencé : un seul à la fois */
export const written = kept('written', { to: '', subject: '', body: '' });

/** Changé depuis l'ouverture de la page : vaut aussitôt pour tous les messages affichés de cette personne */
export const imagesChoice = reactive(new Map());

export function useAction() {
  const busy = ref(false);
  /** Ce que rend le travail ; undefined s'il a échoué, et on l'a dit */
  async function run(work) {
    if (busy.value) return undefined;
    busy.value = true;
    try {
      return (await work()) ?? true;
    } catch (error) {
      core.ui.toast({ text: error.message, tone: 'danger' });
      return undefined;
    } finally {
      busy.value = false;
    }
  }
  return { busy, run };
}
