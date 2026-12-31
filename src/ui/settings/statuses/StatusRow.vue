<script setup lang="ts">
/** Un statut : sa place, sa couleur, son nom, ce qu'il déclenche. Seuls ceux qu'on a créés se suppriment. */
import { computed } from 'vue';

import { FREE_ROLE, type StatusDef } from '../../../shared/statuses';
import { tr } from '../../../shared/i18n';
import Icon from '../../components/Icon.vue';
import InlineText from '../../components/InlineText.vue';
import { plural } from '../../format';
import { stepOf } from '../../pipeline';
import { originalColor, statusLabel } from '../../statuses';
import { clientsWhere } from '../shared/clients';
import ColorPicker from '../shared/ColorPicker.vue';
import Grip from '../shared/Grip.vue';
import type { Color } from '../shared/palette';
import { BEHAVIOUR } from './behaviour';

const props = defineProps<{ status: StatusDef; count: number; dragging: boolean }>();
const emit = defineEmits<{
  grab: [event: PointerEvent];
  nudge: [event: KeyboardEvent];
  rename: [name: string];
  recolor: [color: Color];
  remove: [];
}>();

const name = computed(() => statusLabel(props.status.key));
/** Deux statuts partagent l'étape « Contacté », deux autres « Perdu » : le nom seul ne le dit pas */
const step = computed(() => {
  const { label } = stepOf(props.status.key);
  return label === name.value ? null : label;
});
</script>

<template>
  <li class="cell status" :class="{ dragging }" :data-key="status.key">
    <Grip
      :name="name"
      :dragging="dragging"
      @grab="emit('grab', $event)"
      @nudge="emit('nudge', $event)"
    />
    <ColorPicker
      :value="status"
      :original="originalColor(status.key)"
      :label="tr('Couleur de {name}', { name })"
      @pick="emit('recolor', $event)"
    />
    <div class="label">
      <InlineText
        :value="name"
        :label="tr('Nom de {name}', { name })"
        :maxlength="40"
        @save="emit('rename', $event)"
      />
      <small>
        {{ BEHAVIOUR[status.role] }}
        <template v-if="step">{{ tr('Étape {step}.', { step }) }}</template>
      </small>
    </div>
    <RouterLink v-if="count" class="link count" :to="clientsWhere({ statuses: [status.key] })">{{
      plural(count, 'client')
    }}</RouterLink>
    <button
      v-if="status.role === FREE_ROLE"
      type="button"
      class="btn ghost icon"
      :aria-label="tr('Supprimer {name}', { name })"
      @click="emit('remove')"
    >
      <Icon name="trash" :size="18" />
    </button>
  </li>
</template>

<style scoped>
.status {
  gap: var(--s2);
  padding-left: var(--s2);
}

.dragging {
  z-index: 1;
  background: var(--raised);
}

.count {
  flex: none;
  padding-right: var(--s1);
}

/* Le nombre de clients passe sous le nom, aligné dessus : il ne reste pas assez de place à côté */
@media (max-width: 860px) {
  .status {
    flex-wrap: wrap;
  }

  .count {
    order: 1;
    display: flex;
    align-items: center;
    width: 100%;
    min-height: 44px;
    margin-block: calc(-1 * var(--s3)) calc(-1 * var(--s2));
    padding-left: calc(32px + var(--control-h) + 2 * var(--s2));
  }
}
</style>
