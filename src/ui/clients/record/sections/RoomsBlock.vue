<script setup lang="ts">
/** Their rooms and rates: what gets reread most on the phone */
import { computed, ref } from 'vue';

import { tr } from '../../../../shared/i18n';
import { moduleHint } from '../../../modules/registry';
import { copyRoom, newRoom, OPEN_ROOMS, type RecordDraft, type RoomDraft } from '../draft';
import { focusAt, removeWithUndo } from '../lines';
import Icon from '../../../components/Icon.vue';
import RoomCard from './RoomCard.vue';

/** Server limit (LeadRecordSchema) */
const MAX_ROOMS = 20;

const draft = defineModel<RecordDraft>({ required: true });
const emit = defineEmits<{ show: [field: string] }>();

const full = computed(() => draft.value.rooms.length >= MAX_ROOMS);
/** It's waiting for its name: we go there */
function insert(room: RoomDraft, index: number): void {
  draft.value.rooms.splice(index, 0, room);
  emit('show', `rooms.${index}.name`);
}

const root = ref<HTMLElement | null>(null);
function remove(index: number): void {
  removeWithUndo(() => draft.value.rooms, index, tr('Room removed'));
  void focusAt(root.value, '.line, [aria-haspopup="menu"], :scope > .add', index);
}
</script>

<template>
  <section ref="root" data-field="rooms">
    <h2 class="section-title">{{ tr('Their rooms and prices') }}</h2>
    <p class="muted">
      {{ tr('Enter their prices including tax, as on their website.') }}
      {{ moduleHint('room-prices') }}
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
      <Icon name="plus" :size="17" />{{ tr('Add a room') }}
    </button>
    <p v-if="full" class="muted small">
      {{ tr('{max} rooms at most.', { max: MAX_ROOMS }) }}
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
