/** What the screens share: the drafts, the choice about images, and one action at a time */
import { reactive, ref } from 'vue';
import { core, kept } from 'decroche';

/** Replies that were started, by “mailbox:message” */
export const replies = kept('replies', {});
/** The new email that was started: only one at a time */
export const written = kept('written', { to: '', subject: '', body: '' });

/** Changed since the page opened: applies at once to every message shown from this person */
export const imagesChoice = reactive(new Map());

export function useAction() {
  const busy = ref(false);
  /** What the work returns; undefined if it failed, and we said so */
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
