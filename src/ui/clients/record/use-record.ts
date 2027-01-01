/**
 * The open record: what is being changed, what blocks, saving, cancelling, and going to a field. A reread by the server
 * never overwrites what is being typed.
 */
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  watch,
  type Ref,
} from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { tr } from '../../../shared/i18n';
import type { LeadDetail } from '../../../shared/types';
import { api } from '../../api';
import { useLead } from '../../components/panel/context';
import { toast } from '../../feedback';
import { revealInScrollArea } from '../../scroll';
import { useUnsaved } from '../../unsaved';
import { draftOf, merge, newPrice, readDraft, sameReading, type RecordDraft } from './draft';

const FIELDS = 'input, textarea, [contenteditable="true"], button:not([tabindex="-1"])';

export function useRecord(root: Ref<HTMLElement | null>) {
  const route = useRoute();
  const router = useRouter();
  const { lead, busy, act } = useLead();

  const known = shallowRef(lead.value!.record!);
  const draft: Ref<RecordDraft> = ref(draftOf(known.value));
  const typed = computed(() => readDraft(draft.value));
  const before = computed(() => readDraft(draftOf(known.value)));
  const dirty = computed(() => !sameReading(typed.value, before.value));
  useUnsaved(() => dirty.value);

  /** What blocks is said at save time, not while typing; after that, until it is fixed */
  const refused = ref(false);
  const problem = computed(() => (refused.value ? typed.value.problems[0] : undefined));
  watch(
    () => typed.value.problems.length,
    (left) => {
      if (!left) refused.value = false;
    },
  );

  watch(
    () => lead.value?.record,
    (record) => {
      if (!record) return;
      draft.value = merge(draft.value, known.value, record);
      known.value = record;
    },
  );

  /* ---- Go to a field --------------------------------------------------------------------------------------------------- */
  /** The field, otherwise what contains it: “rooms.0.prices.2”, then “rooms.0.prices”, then “rooms.0” */
  function find(field: string): HTMLElement | null {
    const element = root.value?.querySelector<HTMLElement>(`[data-field="${CSS.escape(field)}"]`);
    return element ?? (field.includes('.') ? find(field.replace(/\.[^.]*$/, '')) : null);
  }

  async function show(field: string): Promise<void> {
    const [block, index, part] = field.split('.');
    const room = block === 'rooms' ? draft.value.rooms[Number(index)] : undefined;
    if (room) {
      room.open = true;
      // A rate is missing: the line to fill in is already there
      if (part === 'prices' && !room.prices.length) room.prices.push(newPrice());
    }
    await nextTick();
    const target = find(field);
    if (!target) return;
    const folded = target.closest<HTMLDetailsElement>('details:not([open])');
    if (folded) folded.open = true;
    revealInScrollArea(target, target.offsetHeight > window.innerHeight / 2 ? 'start' : 'center');
    const input = target.matches(FIELDS) ? target : target.querySelector<HTMLElement>(FIELDS);
    input?.focus({ preventScroll: true });
  }

  /** `?field=rooms.0.prices.1`, from a module's page */
  async function follow(): Promise<void> {
    const { field, ...query } = route.query;
    if (typeof field !== 'string') return;
    await show(field);
    await router.replace({ query });
  }
  // On the next tick: the editor of its presentation isn't in the page yet
  onMounted(() => nextTick(follow));
  watch(() => route.query.field, follow);

  /* ---- Save, cancel ------------------------------------------------------------------------------------------------------ */
  const reading = computed(
    () => lead.value?.jobState === 'queued' || lead.value?.jobState === 'running',
  );
  /** True if the record is up to date on the server */
  async function save(): Promise<boolean> {
    // A tag or number still in its field is added when you leave it
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    await nextTick();
    refused.value = typed.value.problems.length > 0;
    if (problem.value) {
      await show(problem.value.field);
      return false;
    }
    if (!dirty.value) return true;
    // A reading that finishes replaces the whole record: what would be saved now would be lost
    if (reading.value)
      toast(tr('Tu pourras enregistrer dès que j’aurai fini de lire son site.'), 'info');
    if (reading.value || busy.value) return false;
    const path = `/leads/${lead.value!.id}/record`;
    const saved = await act(
      'record',
      () => api.put<LeadDetail>(path, typed.value.record),
      tr('Fiche enregistrée'),
    );
    // While the returned record replaces the previous one: you can then leave without a prompt
    await nextTick();
    return saved;
  }

  function cancel(): void {
    const kept = draft.value;
    draft.value = draftOf(known.value);
    refused.value = false;
    toast(tr('C’est annulé'), 'ok', undefined, {
      label: tr('Remettre'),
      run: () => (draft.value = kept),
    });
  }

  async function onKey(event: KeyboardEvent): Promise<void> {
    if (event.key.toLowerCase() !== 's' || !(event.metaKey || event.ctrlKey) || event.altKey)
      return;
    event.preventDefault();
    if (event.repeat) return;
    const field = document.activeElement;
    await save();
    // You keep typing where you were, unless a field to fix has taken over
    if (field instanceof HTMLElement && document.activeElement === document.body)
      field.focus({ preventScroll: true });
  }
  onMounted(() => window.addEventListener('keydown', onKey));
  onBeforeUnmount(() => window.removeEventListener('keydown', onKey));

  return {
    draft,
    typed,
    dirty,
    problem,
    reading,
    saving: computed(() => busy.value !== null),
    show,
    save,
    cancel,
  };
}
