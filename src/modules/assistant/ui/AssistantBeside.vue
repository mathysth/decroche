<script setup lang="ts">
/** The assistant to the right of the current page (⌘J): you keep the client in sight while talking to it about them */
import { computed, onMounted, onUnmounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { Icon } from '../../../sdk/components';
import { leads, setPane, tr, useMediaQuery } from '../../../sdk/ui';

import { clientName } from './actions';
import ChatPane from './ChatPane.vue';
import { besideId } from './conversations';

const emit = defineEmits<{ close: [] }>();
const route = useRoute();
const router = useRouter();
const client = computed(() => {
  const id = route.path.startsWith('/clients/') ? Number(route.params.id) : 0;
  return leads.value.some((lead) => lead.id === id) ? { id, name: clientName(id) } : null;
});

/** On a phone, it takes the whole screen: the bottom navigation steps aside */
const pane = Symbol('assistant');
onMounted(() => setPane(pane, true));
onUnmounted(() => setPane(pane, false));

/** On top of the page, it would hide what you just opened */
const over = useMediaQuery('(max-width: 1240px)');
watch(
  () => route.fullPath,
  () => over.value && emit('close'),
);

function enlarge(): void {
  void router.push(besideId.value ? `/assistant/${besideId.value}` : '/assistant?new=1');
}
/** Escape closes, unless a dialog or menu on top is waiting for it */
function onEscape(event: KeyboardEvent): void {
  if (!event.defaultPrevented) emit('close');
}
</script>

<template>
  <aside class="beside" :aria-label="tr('Assistant')" @keydown.esc="onEscape">
    <header>
      <div class="grow">
        <h2>{{ tr('Assistant') }}</h2>
        <p v-if="client" class="muted small ellipsis">
          {{ tr('Au sujet de {name}', { name: client.name }) }}
        </p>
      </div>
      <button
        type="button"
        class="btn ghost icon"
        :disabled="!besideId"
        :aria-label="tr('Nouvelle conversation')"
        :title="tr('Nouvelle conversation')"
        @click="besideId = null"
      >
        <Icon name="plus" :size="19" />
      </button>
      <button
        type="button"
        class="btn ghost icon"
        :aria-label="tr('Ouvrir en grand')"
        :title="tr('Ouvrir en grand')"
        @click="enlarge"
      >
        <Icon name="external" :size="18" />
      </button>
      <button
        type="button"
        class="btn ghost icon"
        :aria-label="tr('Fermer l’assistant')"
        :title="tr('Fermer l’assistant')"
        @click="emit('close')"
      >
        <Icon name="x" :size="20" />
      </button>
    </header>
    <ChatPane :conversation="besideId" :client="client" @opened="(id) => (besideId = id)" />
  </aside>
</template>

<style scoped>
.beside {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  border-left: 1px solid var(--line);
  background: var(--surface);
}

header {
  display: flex;
  flex: none;
  align-items: center;
  gap: 2px;
  min-height: var(--head-h);
  padding: 8px 10px 8px 20px;
  border-bottom: 1px solid var(--line);
}

.grow {
  min-width: 0;
}

h2 {
  font-size: var(--fs-18);
}

/* No room to fit beside: it goes on top */
@media (max-width: 1240px) {
  .beside {
    position: fixed;
    z-index: 40;
    inset: 0 0 0 auto;
    width: min(440px, 100vw);
    border-left: 0;
    box-shadow: var(--shadow-panel);
  }
}

@media (max-width: 860px) {
  .beside {
    width: 100vw;
  }
}
</style>
