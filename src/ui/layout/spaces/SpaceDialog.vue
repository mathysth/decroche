<script setup lang="ts">
/** A space: its name, its icon, the page that opens it and, for the team, who it is for */
import { computed, onMounted, ref } from 'vue';

import { USER_ROLES, type UserRole } from '../../../shared/accounts';
import { tr } from '../../../shared/i18n';
import { LAYOUT_LABEL_MAX, type LayoutOwner } from '../../../shared/layout';
import FormDialog from '../../components/FormDialog.vue';
import type { IconName } from '../../components/Icon.vue';
import UiCheckbox from '../../components/ui/UiCheckbox.vue';
import UiSegmented from '../../components/ui/UiSegmented.vue';
import UiSelect from '../../components/ui/UiSelect.vue';
import UiField from '../../components/UiField.vue';
import { accountOptions, loadAccountOptions } from '../../session';
import type { MenuSpace } from '../menu';
import { addSpace, changeSpace } from './edit';
import IconPicker from './IconPicker.vue';

const props = defineProps<{
  owner: LayoutOwner;
  /** Without it, we create one */
  space?: MenuSpace;
  /** Page to put in the new space */
  first?: string;
}>();
const emit = defineEmits<{ close: [] }>();

const label = ref(props.space?.name ?? '');
const icon = ref<IconName>(props.space?.glyph ?? 'briefcase');

const LAST = '';
const home = ref(props.space?.home ?? LAST);
const doors = computed(() => [
  { value: LAST, label: tr('The last one opened') },
  ...(props.space?.pages ?? []).map((page) => ({ value: page.key, label: page.label })),
]);

const ROLES: Record<UserRole, string> = {
  admin: tr('Admins'),
  sales: tr('Salespeople'),
};
const audience = props.space?.audience;
const kept = ref<'all' | 'some'>(audience ? 'some' : 'all');
const roles = ref<UserRole[]>([...(audience?.roles ?? [])]);
const users = ref<number[]>([...(audience?.users ?? [])]);
const someone = computed(() => roles.value.length + users.value.length > 0);
const people = computed(() => accountOptions.value.filter(({ active }) => active));
onMounted(() => {
  if (props.owner === 'team') void loadAccountOptions().catch(() => undefined);
});
const toggled = <T,>(list: T[], item: T, on: boolean): T[] =>
  on ? [...list, item] : list.filter((other) => other !== item);

async function submit(): Promise<void> {
  const { space } = props;
  const name = label.value.trim();
  const fields = {
    // The original one follows each person's language: it is saved only if it changes
    ...(name !== space?.name && { label: name }),
    ...(icon.value !== space?.glyph && { icon: icon.value }),
    ...(home.value !== (space?.home ?? LAST) && { home: home.value || null }),
    ...(props.owner === 'team' && {
      audience: kept.value === 'some' ? { roles: roles.value, users: users.value } : undefined,
    }),
  };
  if (space) changeSpace(props.owner, space.id, fields);
  else addSpace(props.owner, { ...fields, keys: props.first ? [props.first] : [] });
  emit('close');
}
</script>

<template>
  <FormDialog
    :title="space ? space.name : tr('New space')"
    :submit-label="space ? tr('Save') : tr('Create this space')"
    :disabled="!label.trim() || (kept === 'some' && !someone)"
    :submit="submit"
    @close="emit('close')"
  >
    <UiField :label="tr('Name')">
      <input
        v-model="label"
        type="text"
        :maxlength="LAYOUT_LABEL_MAX"
        :placeholder="tr('Meetings, job sites, till…')"
      />
    </UiField>
    <IconPicker v-model="icon" :label="tr('Icon')" />
    <UiField v-if="doors.length > 2" :label="tr('Page that opens')" group>
      <UiSelect v-model="home" :options="doors" :aria-label="tr('Page that opens')" />
    </UiField>
    <UiField v-if="owner === 'team'" :label="tr('Who sees it')" group>
      <UiSegmented
        v-model="kept"
        :label="tr('Who sees it')"
        :options="[
          { value: 'all', label: tr('Whole team') },
          { value: 'some', label: tr('Some people') },
        ]"
      />
      <template v-if="kept === 'some'">
        <div class="who">
          <UiCheckbox
            v-for="role in USER_ROLES"
            :key="role"
            :model-value="roles.includes(role)"
            :label="ROLES[role]"
            @update:model-value="roles = toggled(roles, role, $event)"
          />
          <UiCheckbox
            v-for="{ id, name } in people"
            :key="id"
            :model-value="users.includes(id)"
            :label="name"
            @update:model-value="users = toggled(users, id, $event)"
          />
        </div>
        <span class="hint">{{
          tr(
            'This tidies the menu, it doesn’t block any access: everyone else still has its pages in All.',
          )
        }}</span>
      </template>
    </UiField>
  </FormDialog>
</template>

<style scoped>
.field > .segmented {
  align-self: flex-start;
}

.who {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: var(--s3) var(--s4);
  max-height: 190px;
  padding: var(--s2) 0;
  overflow-y: auto;
}
</style>
