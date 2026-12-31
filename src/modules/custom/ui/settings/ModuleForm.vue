<script setup lang="ts">
/** Le module lui-même : son nom, comment on parle de ce qu'il contient, ses champs, et qui le voit */
import { computed, nextTick, reactive, ref } from 'vue';

import {
  Fold,
  Grip,
  Icon,
  IconPicker,
  UiField,
  UiMenu,
  UiSegmented,
  UiSelect,
  type MenuItem,
} from '../../../../sdk/components';
import {
  capitalize,
  errorMessage,
  SPACE_CATEGORIES,
  tr,
  useReorder,
  useUnsaved,
} from '../../../../sdk/ui';

import {
  activeFields,
  LIMITS,
  TITLE,
  type CustomField,
  type Definition,
} from '../../shared/definition';
import { CATEGORY_NAMES, iconOf, TYPES } from '../modules';
import FieldDialog from './FieldDialog.vue';

const props = defineProps<{
  start: Definition;
  /** Il a déjà des entrées : un champ rempli ne prend pas n'importe quel type */
  existing?: boolean;
  submit: (definition: Definition) => Promise<void>;
  submitLabel: string;
}>();

const pick = ({ name, singular, plural, icon, category, access, fields }: Definition) => ({
  name,
  singular,
  plural,
  icon: iconOf(icon),
  category,
  access,
  fields: structuredClone(JSON.parse(JSON.stringify(fields)) as CustomField[]),
});
const form = reactive(pick(props.start));
const saved = ref(JSON.stringify(form));
const known = new Set(props.start.fields.map(({ id }) => id));

/* ---- Son nom ---- */
/** Tant qu'on n'y a pas touché, « chantier » et « chantiers » suivent le nom */
const follow = ref(!props.start.singular && !props.start.plural);
function onName(): void {
  if (!follow.value) return;
  const lower = form.name.trim().charAt(0).toLowerCase() + form.name.trim().slice(1);
  form.plural = lower;
  // « Visites de contrôle » → visite de contrôle ; « avis », « temps » et « suivi » ne changent pas
  form.singular = lower.replace(/^(\S+[^\siups])s(?=\s|$)/, '$1');
}
const naming = ref(!props.start.name);

/* ---- Ses champs ---- */
const shown = computed(() => activeFields(form));
const removed = computed(() => form.fields.filter((field) => field.removed));
const list = ref<HTMLElement | null>(null);
/** Le nom reste le premier : on range les autres */
const { order, dragging, grab, nudge } = useReorder(
  () => shown.value.slice(1).map(({ id }) => id),
  list,
  async (ids) => {
    const byId = (id: string) => form.fields.find((field) => field.id === id)!;
    form.fields = [form.fields[0]!, ...ids.map(byId), ...removed.value];
    return true;
  },
);
const ordered = computed(() => [
  shown.value[0]!,
  ...order.value.flatMap((id) => shown.value.find((field) => field.id === id) ?? []),
]);

const editing = ref<CustomField | 'new' | null>(null);
function keep(field: CustomField): void {
  const at = form.fields.findIndex(({ id }) => id === field.id);
  if (at < 0) form.fields.splice(shown.value.length, 0, field);
  else form.fields[at] = field;
  editing.value = null;
}
function setRemoved(field: CustomField, gone: boolean): void {
  const { removed: _, ...rest } = field;
  const others = form.fields.filter(({ id }) => id !== field.id);
  // Jamais enregistré : rien à garder
  if (gone && !known.has(field.id)) form.fields = others;
  else if (gone) form.fields = [...others, { ...rest, removed: true }];
  else {
    const active = others.filter((one) => !one.removed);
    form.fields = [...active, rest, ...others.filter((one) => one.removed)];
  }
}
const noteOf = (field: CustomField) =>
  [
    TYPES[field.type].label,
    field.required && field.id !== TITLE && tr('obligatoire'),
    field.listed && field.id !== TITLE && tr('en colonne'),
  ]
    .filter(Boolean)
    .join(', ');
const menuOf = (field: CustomField): MenuItem[] => [
  { key: 'edit', label: tr('Modifier'), icon: 'edit' },
  ...(field.id === TITLE
    ? []
    : [
        {
          key: 'remove',
          label: tr('Retirer'),
          icon: 'trash' as const,
          hint: known.has(field.id) ? tr('Ses valeurs restent, tu peux le remettre') : undefined,
        },
      ]),
];

/* ---- Où, et pour qui ---- */
const ACCESS = [
  { value: 'team' as const, label: tr('Toute l’équipe voit tout') },
  { value: 'own' as const, label: tr('Chacun voit les siennes') },
];
const categories = SPACE_CATEGORIES.map((value) => ({ value, label: CATEGORY_NAMES[value] }));

/* ---- Enregistrer ---- */
const missing = computed(() => !form.name.trim() || !form.singular.trim() || !form.plural.trim());
const saving = ref(false);
const error = ref('');
useUnsaved(() => !saving.value && JSON.stringify(form) !== saved.value);
async function save(): Promise<void> {
  if (saving.value) return;
  if (missing.value) {
    error.value = tr('Donne-lui un nom.');
    return;
  }
  saving.value = true;
  error.value = '';
  try {
    await props.submit(JSON.parse(JSON.stringify(form)) as Definition);
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    saving.value = false;
  }
}
const nameField = ref<HTMLInputElement | null>(null);
if (!props.start.name) void nextTick(() => nameField.value?.focus());
</script>

<template>
  <form class="form" @submit.prevent="save">
    <UiField :label="tr('Son nom')">
      <input
        ref="nameField"
        v-model="form.name"
        :maxlength="LIMITS.name"
        autocomplete="off"
        :placeholder="tr('Chantiers, visites, contrats d’entretien…')"
        @input="onName"
      />
    </UiField>
    <p v-if="!naming && form.singular" class="muted small words">
      {{ tr('On dira « 1 {singular} », « 12 {plural} ».', form) }}
      <button type="button" class="link" @click="naming = true">{{ tr('Changer') }}</button>
    </p>
    <div v-else class="fields">
      <UiField :label="tr('Pour en dire un')">
        <input
          v-model="form.singular"
          :maxlength="LIMITS.name"
          autocomplete="off"
          :placeholder="tr('chantier')"
          @input="follow = false"
        />
      </UiField>
      <UiField :label="tr('Pour en dire plusieurs')">
        <input
          v-model="form.plural"
          :maxlength="LIMITS.name"
          autocomplete="off"
          :placeholder="tr('chantiers')"
          @input="follow = false"
        />
      </UiField>
    </div>

    <h2 class="section-title">{{ tr('Ses champs') }}</h2>
    <ul ref="list" class="cells">
      <li
        v-for="field in ordered"
        :key="field.id"
        class="cell"
        :class="{ dragging: dragging === field.id }"
        :data-key="field.id"
      >
        <Grip
          v-if="field.id !== TITLE"
          :name="field.label"
          :dragging="dragging === field.id"
          @grab="grab($event, field.id)"
          @nudge="nudge($event, field.id)"
        />
        <span v-else class="first"></span>
        <Icon :name="TYPES[field.type].icon" :size="19" />
        <button type="button" class="label" @click="editing = field">
          {{ field.label }}
          <small>{{ noteOf(field) }}</small>
        </button>
        <UiMenu
          :items="menuOf(field)"
          icon="more"
          align="end"
          button-class="btn ghost icon"
          :aria-label="tr('Autres actions, {name}', { name: field.label })"
          @select="$event === 'edit' ? (editing = field) : setRemoved(field, true)"
        />
      </li>
    </ul>
    <div>
      <button
        type="button"
        class="btn"
        :disabled="shown.length >= LIMITS.fields"
        @click="editing = 'new'"
      >
        <Icon name="plus" :size="17" />{{ tr('Ajouter un champ') }}
      </button>
    </div>

    <Fold v-if="removed.length" :title="tr('Champs retirés')" :count="removed.length" small>
      <p class="muted small">
        {{ tr('Leurs valeurs sont gardées. Remets un champ, elles reviennent.') }}
      </p>
      <ul class="list-plain gone">
        <li v-for="field in removed" :key="field.id">
          <span class="grow">{{ field.label }}</span>
          <button
            type="button"
            class="btn sm"
            :aria-label="tr('Remettre {name}', { name: field.label })"
            @click="setRemoved(field, false)"
          >
            {{ tr('Remettre') }}
          </button>
        </li>
      </ul>
    </Fold>

    <h2 class="section-title">{{ tr('Qui voit quoi') }}</h2>
    <UiSegmented v-model="form.access" :options="ACCESS" :label="tr('Qui voit quoi')" />
    <p class="muted small">
      {{
        form.access === 'own'
          ? tr(
              'Un commercial voit ce qu’il a ajouté et ce qui lui est confié. Un administrateur voit tout.',
            )
          : tr('Un commercial ne voit jamais ce qui concerne le client d’un autre.')
      }}
    </p>

    <Fold :title="tr('Sa place dans le menu')" :hint="CATEGORY_NAMES[form.category]" small>
      <UiField :label="tr('Espace')" group>
        <UiSelect v-model="form.category" :options="categories" :aria-label="tr('Espace')" />
      </UiField>
      <IconPicker v-model="form.icon" :label="tr('Icône')" />
    </Fold>

    <div class="sticky-bar">
      <button type="submit" class="btn primary" :disabled="saving">
        {{ saving ? tr('Enregistrement…') : submitLabel }}
      </button>
      <p v-if="error" class="danger-text small" role="alert">{{ error }}</p>
    </div>

    <FieldDialog
      v-if="editing"
      :field="editing === 'new' ? null : editing"
      :taken="shown.filter((field) => field !== editing).map(({ label }) => label)"
      :filled="existing && editing !== 'new' && known.has(editing.id)"
      :from="
        editing === 'new'
          ? null
          : (props.start.fields.find(({ id }) => id === (editing as CustomField).id) ?? null)
      "
      @save="keep"
      @close="editing = null"
    />
  </form>
</template>

<style scoped>
.form {
  display: flex;
  flex-direction: column;
  gap: var(--s3);
}

.words {
  margin-top: -4px;
}

.section-title {
  margin: var(--s5) 0 0;
}

.cell {
  gap: var(--s2) var(--s3);
  padding-left: 8px;
}

.cell::before {
  left: 48px !important;
}

.cell > svg {
  flex: none;
  color: var(--muted);
}

.first {
  flex: none;
  width: 32px;
}

.dragging {
  background: var(--raised);
}

button.label {
  justify-items: start;
  padding: 6px 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  font-weight: 500;
  text-align: left;
  cursor: pointer;
}

.gone li {
  display: flex;
  align-items: center;
  gap: var(--s3);
  min-height: 48px;
}

.gone li + li {
  border-top: 1px solid var(--line-soft);
}

.form :deep(.segmented) {
  align-self: start;
}
</style>
