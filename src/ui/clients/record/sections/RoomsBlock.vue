<script setup lang="ts">
/** Ses salles et leurs tarifs : ce qu'on relit le plus au téléphone */
import { computed, ref } from 'vue';

import { tr } from '../../../../shared/i18n';
import { moduleHint } from '../../../modules/registry';
import { copyRoom, newRoom, OPEN_ROOMS, type RecordDraft, type RoomDraft } from '../draft';
import { focusAt, removeWithUndo } from '../lines';
import Icon from '../../../components/Icon.vue';
import RoomCard from './RoomCard.vue';

/** Limite du serveur (LeadRecordSchema) */
const MAX_ROOMS = 20;

const draft = defineModel<RecordDraft>({ required: true });
const emit = defineEmits<{ show: [field: string] }>();

const full = computed(() => draft.value.rooms.length >= MAX_ROOMS);
/** Elle attend son nom : on y va */
function insert(room: RoomDraft, index: number): void {
  draft.value.rooms.splice(index, 0, room);
  emit('show', `rooms.${index}.name`);
}

const root = ref<HTMLElement | null>(null);
function remove(index: number): void {
  removeWithUndo(() => draft.value.rooms, index, tr('Salle retirée'));
  void focusAt(root.value, '.line, [aria-haspopup="menu"], :scope > .add', index);
}
</script>

<template>
  <section ref="root" data-field="rooms">
    <h2 class="section-title">{{ tr('Ses salles et ses tarifs') }}</h2>
    <p class="muted">
      {{ tr('Mets ses prix TTC, comme sur son site.') }} {{ moduleHint('room-prices') }}
    </p>
    <ul v-if="draft.rooms.length" class="list-plain">
      <RoomCard
        v-for="(room, index) in draft.rooms"
        :key="room.key"
        v-model="draft.rooms[index]!"
        :index="index"
        :country="draft.country"
        :foldable="draft.rooms.length > OPEN_ROOMS"
        :full="full"
        @copy="insert(copyRoom(room), index + 1)"
        @remove="remove(index)"
      />
    </ul>
    <button
      type="button"
      class="btn add"
      :disabled="full"
      @click="insert(newRoom(), draft.rooms.length)"
    >
      <Icon name="plus" :size="17" />{{ tr('Ajouter une salle') }}
    </button>
    <p v-if="full" class="muted small">
      {{ tr('{max} salles au plus.', { max: MAX_ROOMS }) }}
    </p>
  </section>
</template>

<style scoped>
ul {
  display: grid;
  gap: var(--s3);
}

ul,
.add {
  margin-top: var(--s4);
}

.small {
  margin-top: var(--s2);
}
</style>
