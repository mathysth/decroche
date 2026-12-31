<script setup lang="ts">
/** Une personne de l'équipe : son nom se change sur place, son rôle à droite, le reste dans le menu */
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
/** Dernier administrateur : ce qui n'est pas permis se voit, avec la raison */
const locked = computed(() =>
  props.lastAdmin
    ? { disabled: true, hint: tr('Il faut toujours un administrateur actif.') }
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
    label: isMe.value ? tr('Changer ton mot de passe') : tr('Lui donner un nouveau mot de passe'),
  },
  {
    key: 'deactivate',
    label: isMe.value ? tr('Désactiver ton compte') : tr('Désactiver son compte'),
    danger: true,
    separated: true,
    ...locked.value,
  },
]);
const facts = computed(() => {
  const clients = plural(props.person.leadCount, 'client');
  return props.person.lastLoginAt
    ? tr('{clients}, dernière connexion {when}', { clients, when: ago(props.person.lastLoginAt) })
    : tr('{clients}, aucune connexion', { clients });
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
          :label="tr('Nom de {name}', { name: person.name })"
          :maxlength="120"
          @save="emit('rename', $event)"
        />
        <span v-if="isMe" class="muted">{{ tr('toi') }}</span>
      </span>
      <small class="email">{{ person.email }}</small>
      <small>{{ facts }}</small>
    </div>
    <span class="role">
      <UiSelect
        :model-value="person.role"
        :options="roles"
        :aria-label="tr('Rôle de {name}', { name: person.name })"
        @change="emit('role', $event)"
      />
    </span>
    <UiMenu
      :items="actions"
      icon="more"
      button-class="btn ghost icon"
      align="end"
      :aria-label="tr('Autres actions pour {name}', { name: person.name })"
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
