<script setup lang="ts">
/** Une ligne du tableau : un clic ouvre le client, le combiné l'appelle, les champs se remplissent sur place. */
import { computed } from 'vue';

import { contactNameOf } from '../../../shared/contacts';
import { tr } from '../../../shared/i18n';
import { safeUrl } from '../../../shared/safe-url';
import { isBaseStatus, statusesOf } from '../../../shared/statuses';
import type { LeadSummary } from '../../../shared/types';
import Face from '../../brand/Face.vue';
import Handset from '../../brand/Handset.vue';
import UiCheckbox from '../../components/ui/UiCheckbox.vue';
import { copyContact } from '../../feedback';
import { capitalize, displayPhone } from '../../format';
import { hasOwnWebsite } from '../../lead-views';
import { hostOf, leadName } from '../../leads';
import { stepOf } from '../../pipeline';
import { statusLabel } from '../../statuses';
import { tagsOf } from '../../tags';
import { callText, dated } from '../board/dated';
import { aiReasons } from '../list';
import { callable } from '../run';
import { selected } from '../selection';
import { ago, nextUp, shortDay, verbOf } from '../words';
import { textOf, type Column, type Filling } from './columns';
import FieldCell from './FieldCell.vue';
import { editing } from './fill';
import PlanCell from './PlanCell.vue';

const props = defineProps<{ lead: LeadSummary; columns: Column[] }>();
const emit = defineEmits<{
  open: [];
  call: [];
  /** Cocher ; `range` : depuis la dernière coche */
  pick: [range: boolean];
  /** Écrire le même champ pour le client d'après, ou celui d'avant */
  next: [filling: Filling, by: 1 | -1];
}>();

const name = computed(() => leadName(props.lead));
const isSelected = computed(() => selected.value.has(props.lead.id));
/** Un numéro, et jamais « Ne plus contacter » */
const canCall = computed(() => callable([props.lead]).length > 0);
const step = computed(() => stepOf(props.lead.status));
/** Un statut ajouté par l'admin garde son nom ; ceux d'origine sont résumés par leur étape */
const stepText = computed(() =>
  isBaseStatus(props.lead.status) ? step.value.label : statusLabel(props.lead.status),
);

/** À part : ce qu'on écrit pendant un appel ne redessine pas les lignes */
const call = computed(() => callText(props.lead.id));
/** « 2 j de retard : rappeler, puis lui écrire » */
const todo = computed(() => {
  const next = nextUp(props.lead);
  if (call.value || !next) return dated(call.value || waiting());
  const first = verbOf(next.todo, props.lead);
  const text = next.also
    ? tr('{first}, puis {then}', { first, then: verbOf(next.also, props.lead).toLowerCase() })
    : first;
  return dated(text, next.todo);
});
function waiting(): string {
  const { role, autoSequence, followUpStage } = props.lead;
  if (role === 'compte_repris' || step.value.lost) return '';
  if (autoSequence === 'active') return tr('Les e-mails partent tout seuls');
  return followUpStage === 'finished' ? tr('Il a répondu ?') : '';
}

/** Un site à lui : une page Instagram n'en est pas un, comme dans le filtre « Sans site » */
const site = computed(() => (hasOwnWebsite(props.lead) ? props.lead.website : null));
const reading = computed(
  () => props.lead.jobState === 'queued' || props.lead.jobState === 'running',
);

/** On écrivait encore dans une cellule : ce clic la referme, il n'ouvre pas un client en plus */
let wasWriting = false;
function onPress(event: MouseEvent): void {
  wasWriting = !!editing.value;
  // Maj + clic coche plusieurs lignes, sans sélectionner leur texte
  if (event.shiftKey) event.preventDefault();
}
function onClick(event: MouseEvent): void {
  // Un lien, un bouton, une coche : chacun a déjà son geste
  if (wasWriting || (event.target as Element).closest('a, button')) return;
  if (event.shiftKey) emit('pick', true);
  // Un texte qu'on vient de sélectionner pour le copier n'ouvre rien
  else if (!window.getSelection()?.toString()) emit('open');
}
function onName(event: MouseEvent): void {
  // Cmd ou Ctrl : dans un nouvel onglet, comme n'importe quel lien
  if (event.metaKey || event.ctrlKey) return;
  event.preventDefault();
  if (event.shiftKey) emit('pick', true);
  else emit('open');
}
</script>

<template>
  <tr
    class="clickable"
    :class="{ selected: isSelected }"
    :data-lead="lead.id"
    @mousedown="onPress"
    @click="onClick"
  >
    <template v-for="column in columns" :key="column.key">
      <td v-if="column.key === 'name'">
        <div class="who">
          <!-- La case ne dit pas si Maj est enfoncée : on prend le clic avant elle -->
          <span @click.capture.stop="emit('pick', $event.shiftKey)">
            <UiCheckbox :model-value="isSelected" :aria-label="tr('Choisir {name}', { name })" />
          </span>
          <Face :src="lead.photo" :name="name" :size="32" />
          <a class="name" :href="`/clients/${lead.id}`" :title="name" @click="onName">
            <b class="ellipsis">{{ name }}</b>
            <span
              v-if="aiReasons.has(lead.id)"
              class="contact ellipsis"
              :title="aiReasons.get(lead.id)"
              >{{ aiReasons.get(lead.id) }}</span
            >
            <span v-else-if="lead.contactName" class="contact ellipsis">{{
              lead.contactName
            }}</span>
          </a>
        </div>
      </td>
      <FieldCell
        v-else-if="column.filling"
        :lead="lead"
        :filling="column.filling"
        @next="emit('next', column.filling, $event)"
      />
      <PlanCell v-else-if="column.key === 'plan'" :lead="lead" />
      <td v-else-if="column.key === 'step'" :title="statusesOf(lead).map(statusLabel).join(', ')">
        <span class="dotted">
          <span class="status-dot" :style="{ background: step.color }"></span
          ><span class="ellipsis">{{
            [stepText, ...lead.alsoStatuses.map(statusLabel)].join(', ')
          }}</span>
        </span>
      </td>
      <td v-else-if="column.key === 'link'">
        {{ lead.linkSentAt ? shortDay(lead.linkSentAt) : '' }}
      </td>
      <td v-else-if="column.key === 'next'" class="todo">
        <span v-if="todo.when" class="when" :class="{ late: todo.late }">{{ todo.when }}</span>
        {{ todo.text }}
      </td>
      <td v-else-if="column.key === 'website'">
        <span v-if="reading" class="muted">{{ tr('Lecture en cours…') }}</span>
        <a
          v-else-if="safeUrl(site)"
          class="link ellipsis"
          :href="safeUrl(site)!"
          target="_blank"
          rel="noopener noreferrer"
          >{{ hostOf(site) }}</a
        >
        <template v-else>{{ hostOf(site) }}</template>
      </td>
      <td v-else-if="column.key === 'lastCall'">
        {{ lead.lastCallAt ? capitalize(ago(lead.lastCallAt)) : '' }}
      </td>
      <td v-else-if="column.key === 'phone'">
        <button
          v-if="lead.phone"
          type="button"
          class="copy"
          :title="tr('Copier')"
          @click="copyContact('phone', lead.phone)"
        >
          {{ displayPhone(lead.phone) }}
        </button>
        <small v-if="contactNameOf(lead, lead.phone)" class="muted">{{
          contactNameOf(lead, lead.phone)
        }}</small>
      </td>
      <td v-else-if="column.key === 'email'">
        <button
          v-if="lead.email"
          type="button"
          class="copy ellipsis"
          :title="tr('Copier')"
          @click="copyContact('email', lead.email)"
        >
          {{ lead.email }}
        </button>
      </td>
      <td v-else-if="column.key === 'tags'">
        <span v-for="tag in tagsOf(lead.tagIds)" :key="tag.id" class="dotted">
          <span class="status-dot" :style="{ background: tag.color }"></span
          ><span class="ellipsis">{{ tag.label }}</span>
        </span>
      </td>
      <td v-else :class="{ right: column.key === 'score' }">{{ textOf(column.key, lead) }}</td>
    </template>
    <td class="end">
      <button
        v-if="canCall"
        type="button"
        class="call"
        :aria-label="tr('Appeler {name}', { name })"
        :title="tr('Appeler')"
        @click="emit('call')"
      >
        <Handset :size="19" />
      </button>
    </td>
  </tr>
</template>

<style scoped>
/* La largeur vient de l'en-tête : ce qui dépasse se coupe, dans FieldCell et PlanCell aussi */
td {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

td:first-child {
  padding-left: 28px;
}

/* Le combiné reste à l'écran quand on défile de côté, comme le nom */
.end {
  position: sticky;
  z-index: 1;
  right: 0;
  padding-right: 28px;
  background: var(--surface);
}

.who {
  display: flex;
  align-items: center;
  gap: 12px;
}

.name {
  min-width: 0;
  line-height: 1.35;
}

.name b,
.contact {
  display: block;
}

.name b {
  font-size: var(--fs-15);
  font-weight: 650;
}

.contact {
  color: var(--muted);
  font-size: var(--fs-13);
}

.dotted {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  max-width: 100%;
}

.dotted + .dotted {
  margin-left: 12px;
}

/* Sur deux lignes s'il le faut : c'est ce qu'on vient lire */
.todo {
  color: var(--text-2);
  line-height: 1.35;
  white-space: normal;
}

.when {
  color: var(--text);
  font-weight: 500;
}

.when.late {
  color: var(--danger);
  font-weight: 600;
}

.link {
  display: block;
  width: fit-content;
  max-width: 100%;
}

.copy {
  display: block;
  max-width: 100%;
  padding: 6px 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  cursor: copy;
}

.copy:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

/* Discret : le vert reste au bouton d'une conversation */
.call {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  margin-left: auto;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: none;
  color: var(--muted);
  cursor: pointer;
  transition:
    background-color var(--t-fast) var(--ease),
    color var(--t-fast) var(--ease);
}

.call:hover {
  background: var(--raised);
  color: var(--text);
}

@media (hover: none) {
  .call {
    width: 44px;
    height: 44px;
  }
}
</style>
