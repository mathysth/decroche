<script setup lang="ts">
/** A person on the team: their name is changed in place, their role on the right, the rest in the menu */
import { computed } from 'vue';

import {
  USER_ROLE_LABELS,
  USER_ROLES,
  type AccountView,
  type UserRole,
} from '../../../shared/accounts';
import { tr } from '../../../shared/i18n';
import Face from '../../brand/Face.vue';
import { ago } from '../../clients/words';
import InlineText from '../../components/InlineText.vue';
import UiMenu from '../../components/ui/UiMenu.vue';
import UiSelect from '../../components/ui/UiSelect.vue';
import { plural } from '../../format';
import { me } from '../../session';

const props = defineProps<{ person: AccountView; lastAdmin: boolean }>();
const emit = defineEmits<{
  rename: [name: string];
  role: [role: UserRole];
  password: [];
  deactivate: [];
}>();

const isMe = computed(() => props.person.id === me.value?.id);
/** Last administrator: what is not allowed is visible, with the reason */
const locked = computed(() =>
  props.lastAdmin
    ? { disabled: true, hint: tr('There must always be one active administrator.') }
    : undefined,
);
const roles = computed(() =>
  USER_ROLES.map((value) => ({
    value,
    label: USER_ROLE_LABELS[value],
    ...(value === 'admin' ? undefined : locked.value),
  })),
);
const actions = computed(() => [
  {
    key: 'password',
    label: isMe.value ? tr('Change your password') : tr('Give them a new password'),
  },
  {
    key: 'deactivate',
    label: isMe.value ? tr('Deactivate your account') : tr('Deactivate their account'),
    danger: true,
    separated: true,
    ...locked.value,
  },
]);
const facts = computed(() => {
  const clients = plural(props.person.leadCount, 'client');
  return props.person.lastLoginAt
    ? tr('{clients}, last logged in {when}', { clients, when: ago(props.person.lastLoginAt) })
    : tr('{clients}, never logged in', { clients });
});

function act(key: string): void {
  if (key === 'password') emit('password');
  else emit('deactivate');
}
</script>

<template>
  <li class="cell person">
    <Face :name="person.name" :size="40" />
    <div class="label">
      <span class="name">
        <InlineText
          :value="person.name"
          :label="tr('{name}’s name', { name: person.name })"
          :maxlength="120"
          @save="emit('rename', $event)"
        />
        <span v-if="isMe" class="muted">{{ tr('you') }}</span>
      </span>
      <small class="email">{{ person.email }}</small>
      <small>{{ facts }}</small>
    </div>
    <span class="role">
      <UiSelect
        :model-value="person.role"
        :options="roles"
        :aria-label="tr('{name}’s role', { name: person.name })"
        @change="emit('role', $event)"
      />
    </span>
    <UiMenu
      :items="actions"
      icon="more"
      button-class="btn ghost icon"
      align="end"
      :aria-label="tr('More actions for {name}', { name: person.name })"
      @select="act"
    />
  </li>
</template>

<style scoped>
.name {
  display: flex;
  align-items: center;
  gap: var(--s3);
  min-width: 0;
}

.name > .muted {
  flex: none;
  font-weight: 400;
}

.email {
  overflow-wrap: anywhere;
}

.role {
  flex: none;
  width: 164px;
}

@media (max-width: 860px) {
  .person {
    flex-wrap: wrap;
    padding-block: var(--s4);
  }

  .role {
    order: 1;
    width: 100%;
  }
}
</style>
