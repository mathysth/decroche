<script setup lang="ts">
/** The editor: the AI or the code on the left, the running module on the right. You publish when it's good. */
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';

import { Icon, LoadState, UiMenu, UiSegmented, type MenuItem } from '../../../../sdk/components';
import {
  api,
  confirmAction,
  errorMessage,
  loadEnabledModules,
  toast,
  tr,
  trServer,
  useLeaveGuard,
  useMediaQuery,
} from '../../../../sdk/ui';

import { isEmptyGrant } from '../../shared/app';
import { aiReady, API, exportApp, iconOf, LIST_PAGE, pageOf, pendingRequest } from '../apps';
import ChatSide from './ChatSide.vue';
import CodeSide from './CodeSide.vue';
import { useEditor } from './editor';
import HistoryDialog from './HistoryDialog.vue';
import PreviewSide from './PreviewSide.vue';
import PublishDialog from './PublishDialog.vue';
import SecretsDialog from './SecretsDialog.vue';

const props = defineProps<{ module: string }>();
const router = useRouter();
const editor = useEditor(props.module);
const { draft, error, load, live, working, ask, original, publish, stop } = editor;

useLeaveGuard(
  () => working.value,
  () => ({
    title: tr('Leave while the AI is working?'),
    message: tr('Leaving this page stops it. What it has already written is kept.'),
    confirmLabel: tr('Stop it and leave'),
    cancelLabel: tr('Stay here'),
  }),
);

type Mode = 'ai' | 'code' | 'preview';
const phone = useMediaQuery('(max-width: 860px)');
const mode = ref<Mode>(aiReady.value ? 'ai' : 'code');
/** On a computer, the preview is always alongside */
const side = computed<Mode>(() => (!phone.value && mode.value === 'preview' ? 'ai' : mode.value));
const modes = computed(() => [
  { value: 'ai' as const, label: tr('With AI') },
  { value: 'code' as const, label: tr('Code') },
  ...(phone.value ? [{ value: 'preview' as const, label: tr('Preview') }] : []),
]);

onMounted(() => {
  if (pendingRequest.id !== props.module) return;
  const { text, images } = pendingRequest;
  Object.assign(pendingRequest, { id: '', text: '', images: [] });
  void ask(text, { images });
});

const state = computed(() => {
  const { version, changed, enabled } = draft.value ?? {};
  if (!version) return tr('Draft, not live yet');
  if (!enabled) return tr('Off');
  if (changed) return tr('Live, with changes to publish');
  if (!draft.value!.shipped) return tr('Live');
  return draft.value!.shipped === 'original'
    ? tr('Comes with Décroche, updated with it')
    : tr('Changed here: your version stays, even when Décroche updates');
});
const ready = computed(
  () =>
    !!draft.value &&
    !draft.value.errors.length &&
    !live.value &&
    (!draft.value.version || draft.value.changed),
);

/* ---- Publish ------------ */
const publishing = ref(false);
const accepting = ref(false);
async function goLive(): Promise<void> {
  if (!isEmptyGrant(draft.value!.missing)) {
    accepting.value = true;
    return;
  }
  publishing.value = true;
  if (await publish(false)) published();
  publishing.value = false;
}
function published(): void {
  accepting.value = false;
  toast(tr('{name} is live', { name: trServer(draft.value!.manifest!.name) }), 'ok', undefined, {
    label: tr('Open'),
    to: pageOf(props.module),
  });
}

/* ---- The rest ---- */
const history = ref<'versions' | 'logs' | null>(null);
const secrets = ref(false);
const menu = computed<MenuItem[]>(() => [
  ...(draft.value?.version && draft.value.enabled && draft.value.manifest?.pages.length
    ? [{ key: 'open', label: tr('Open the module'), icon: 'external' as const }]
    : []),
  { key: 'versions', label: tr('Versions'), icon: 'clock' },
  ...(draft.value?.secrets.length
    ? [{ key: 'secrets', label: tr('Module keys'), icon: 'link' as const }]
    : []),
  { key: 'logs', label: tr('Journal'), icon: 'list' },
  { key: 'export', label: tr('Export the module'), icon: 'download' },
  ...(!draft.value?.shipped
    ? [
        {
          key: 'delete',
          label: tr('Delete'),
          icon: 'trash' as const,
          danger: true,
          separated: true,
        },
      ]
    : draft.value.shipped === 'changed' || draft.value.changed
      ? [{ key: 'original', label: tr('Go back to the original'), icon: 'undo' as const }]
      : []),
]);
async function act(key: string): Promise<void> {
  if (key === 'open') await router.push(pageOf(props.module));
  else if (key === 'versions' || key === 'logs') history.value = key;
  else if (key === 'secrets') secrets.value = true;
  else if (key === 'export') exportApp(props.module);
  else if (key === 'original') {
    if (await original()) toast(tr('The original is in the draft. Put it live to finish.'));
  } else await remove();
}
async function remove(): Promise<void> {
  const name = trServer(draft.value?.manifest?.name ?? props.module);
  const sure = await confirmAction({
    title: tr('Delete {name}?', { name }),
    message: tr('Its code, its versions and all its data are erased. Nothing brings them back.'),
    confirmLabel: tr('Delete'),
    danger: true,
  });
  if (!sure) return;
  try {
    stop();
    await api.delete(`${API}/apps/${props.module}`);
    await loadEnabledModules();
    toast(tr('{name} is deleted', { name }));
    await router.push(LIST_PAGE);
  } catch (failure) {
    toast(errorMessage(failure), 'danger');
  }
}
</script>

<template>
  <section class="editor">
    <header class="bar">
      <RouterLink :to="LIST_PAGE" class="btn ghost icon" :aria-label="tr('Modules')">
        <Icon name="chevronLeft" :size="20" />
      </RouterLink>
      <div class="name">
        <h1 class="ellipsis">
          <Icon :name="iconOf(draft?.manifest?.icon)" :size="19" />{{
            draft?.manifest ? trServer(draft.manifest.name) : tr('Module')
          }}
        </h1>
        <p class="muted small ellipsis">{{ draft ? state : '' }}</p>
      </div>
      <UiSegmented
        class="modes"
        :model-value="mode === 'preview' ? (phone ? mode : 'ai') : mode"
        :options="modes"
        size="sm"
        :label="tr('Way of working')"
        @update:model-value="mode = $event"
      />
      <UiMenu
        :items="menu"
        icon="more"
        align="end"
        button-class="btn ghost icon"
        :aria-label="tr('More actions')"
        @select="act"
      />
      <button type="button" class="btn primary" :disabled="!ready || publishing" @click="goLive">
        {{ tr('Publish') }}
      </button>
    </header>
    <LoadState :ready="!!draft" :error="error || null" @retry="load">
      <div class="desk" :class="side">
        <div v-show="side !== 'preview'" class="left">
          <ChatSide v-show="side === 'ai'" :editor="editor" />
          <CodeSide v-if="side === 'code'" :editor="editor" />
        </div>
        <PreviewSide v-show="!phone || side === 'preview'" :editor="editor" />
      </div>
    </LoadState>
    <HistoryDialog v-if="history" :editor="editor" :show="history" @close="history = null" />
    <SecretsDialog v-if="secrets" :editor="editor" @close="secrets = false" />
    <PublishDialog v-if="accepting" :editor="editor" @done="published" @close="accepting = false" />
  </section>
</template>

<style scoped>
.editor {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

.bar {
  display: flex;
  flex: none;
  align-items: center;
  gap: var(--s2);
  min-height: var(--head-h);
  padding: 8px var(--s4);
  border-bottom: 1px solid var(--line);
}

.name {
  flex: 1;
  min-width: 0;
}

h1 {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--fs-18);
}

h1 svg {
  flex: none;
}

.desk {
  display: grid;
  flex: 1;
  grid-template-columns: minmax(320px, 400px) minmax(0, 1fr);
  min-height: 0;
}

.desk.code {
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
}

.left {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  border-right: 1px solid var(--line);
}

@media (max-width: 860px) {
  .bar {
    flex-wrap: wrap;
  }

  .modes {
    order: 9;
    width: 100%;
  }

  .desk,
  .desk.code {
    grid-template-columns: minmax(0, 1fr);
  }

  .left {
    border-right: 0;
  }
}
</style>
