<script setup lang="ts">
/**
 * The assistant full size: earlier conversations on the left, the current one on the right. On a phone, one then the
 * other.
 */
import { computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { Icon, PaneHead, Spinner, SplitView } from '../../../sdk/components';
import {
  ago,
  confirmAction,
  errorMessage,
  PHONE_QUERY,
  toast,
  tr,
  useMediaQuery,
} from '../../../sdk/ui';

import ChatPane from './ChatPane.vue';
import {
  answering,
  conversations,
  conversationsError,
  conversationsLoaded,
  loadConversations,
  removeConversation,
} from './conversations';

const route = useRoute();
const router = useRouter();
const phone = useMediaQuery(PHONE_QUERY);
const id = computed(() => Number(route.params.id) || null);
const open = computed(() => !!id.value || 'new' in route.query);
const title = computed(
  () =>
    conversations.value.find((item) => item.id === id.value)?.title ?? tr('Nouvelle conversation'),
);
onMounted(loadConversations);

async function remove(): Promise<void> {
  if (!id.value) return;
  const ok = await confirmAction({
    title: tr('Supprimer cette conversation ?'),
    message: tr('Ce qui a été fait depuis cette conversation reste fait.'),
    confirmLabel: tr('Supprimer'),
    danger: true,
  });
  if (!ok) return;
  try {
    await removeConversation(id.value);
    await router.replace('/assistant');
  } catch (error) {
    toast(errorMessage(error), 'danger');
  }
}
</script>

<template>
  <SplitView :open="open" :label="tr('Conversations')">
    <template #side>
      <header>
        <component :is="phone ? 'h1' : 'h2'" class="title">{{ tr('Assistant') }}</component>
        <RouterLink class="btn sm" to="/assistant?new=1"
          ><Icon name="plus" :size="16" />{{ tr('Nouvelle') }}</RouterLink
        >
      </header>
      <nav class="scroll" :aria-label="tr('Conversations')">
        <div v-if="conversationsError && !conversations.length" class="notice danger" role="alert">
          <span class="grow">{{ conversationsError }}</span>
          <button type="button" class="link" @click="loadConversations">
            {{ tr('Réessayer') }}
          </button>
        </div>
        <p v-else-if="conversationsLoaded && !conversations.length" class="none muted">
          {{ tr('Tes conversations se rangent ici. Toi seul les vois.') }}
        </p>
        <ul class="list-plain">
          <li v-for="item in conversations" :key="item.id">
            <RouterLink
              :to="`/assistant/${item.id}`"
              class="conversation"
              :aria-current="item.id === id ? 'page' : undefined"
            >
              <span class="name">{{ item.title }}</span>
              <span class="muted small when"
                ><Spinner v-if="answering === item.id" :size="13" />{{ ago(item.updatedAt) }}</span
              >
            </RouterLink>
          </li>
        </ul>
      </nav>
    </template>

    <PaneHead back="/assistant" :back-label="tr('Retour aux conversations')" :title="title">
      <template v-if="id" #actions>
        <button
          type="button"
          class="btn ghost icon"
          :disabled="answering === id"
          :aria-label="tr('Supprimer la conversation')"
          :title="tr('Supprimer la conversation')"
          @click="remove"
        >
          <Icon name="trash" :size="19" />
        </button>
      </template>
    </PaneHead>
    <ChatPane :conversation="id" @opened="(opened) => router.push(`/assistant/${opened}`)" />
  </SplitView>
</template>

<style scoped>
header:not(.pane-head) {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--s3);
  padding: 20px 16px 10px 20px;
}

.title {
  font-size: var(--fs-24);
  letter-spacing: -0.025em;
}

nav {
  padding: 0 8px 16px;
}

.none {
  padding: var(--s3);
}

.conversation {
  display: grid;
  gap: 3px;
  padding: 11px 12px 12px;
  border-radius: var(--r);
  transition: background-color var(--t-fast) var(--ease);
}

.conversation:hover {
  background: var(--hover);
}

.conversation[aria-current] {
  background: var(--sunken);
}

.name {
  display: -webkit-box;
  overflow: hidden;
  font-weight: 500;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.when {
  display: flex;
  align-items: center;
  gap: 6px;
}
</style>
