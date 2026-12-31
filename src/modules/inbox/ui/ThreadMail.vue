<script setup lang="ts">
/** Un autre message du même fil : une ligne, qui s'ouvre sur place */
import { computed, onMounted, ref } from 'vue';

import { Icon, LoadState } from '../../../sdk/components';
import { api, errorMessage, momentInText, tr } from '../../../sdk/ui';

import type { Mail, NearbyMail } from '../shared/inbox';
import { API, nameOf, subjectOf } from './mail';
import MailBody from './MailBody.vue';
import MailFiles from './MailFiles.vue';
import { openedOf } from './opened';

const props = defineProps<{ boxId: number; line: NearbyMail }>();
const emit = defineEmits<{ seen: [] }>();

const path = computed(() => `${API}/${props.boxId}/messages/${props.line.uid}`);
const opened = computed(() => (props.line.folder === 'sent' ? openedOf(props.line.opens) : null));
const open = ref(false);
const mail = ref<Mail | null>(null);
const error = ref<string | null>(null);
async function load(): Promise<void> {
  error.value = null;
  try {
    mail.value = await api.get<Mail>(`${path.value}?folder=${props.line.folder}`);
    if (props.line.folder === 'inbox') emit('seen');
  } catch (e) {
    error.value = errorMessage(e);
  }
}
function toggle(): void {
  open.value = !open.value;
  if (open.value && !mail.value) void load();
}
// Pas encore lu : il s'ouvre avec le reste du fil
onMounted(() => {
  if (props.line.folder === 'inbox' && !props.line.seen) toggle();
});
</script>

<template>
  <li>
    <button type="button" class="line" :aria-expanded="open" @click="toggle">
      <b class="ellipsis">{{ line.folder === 'sent' ? tr('Toi') : nameOf(line.from) }}</b>
      <span v-if="opened" class="small opens" :class="opened.sure ? 'sure' : 'muted'"
        ><Icon :name="opened.icon" :size="15" /><span class="ellipsis">{{
          opened.text
        }}</span></span
      >
      <time class="muted small" :datetime="line.at">{{ momentInText(line.at) }}</time>
      <Icon name="chevronDown" :size="17" class="arrow" />
    </button>
    <div v-if="open" class="inside">
      <LoadState v-if="!mail" :ready="false" :error="error" @retry="load" />
      <template v-else>
        <MailBody
          v-if="mail.html"
          :html="mail.html"
          :title="subjectOf(mail.subject)"
          :sender="mail.from.address"
          :images="mail.showImages"
        />
        <p v-else class="muted">{{ tr('Ce message est vide.') }}</p>
        <MailFiles :files="mail.files" :path="path" :folder="line.folder" />
      </template>
    </div>
  </li>
</template>

<style scoped>
li + li {
  border-top: 1px solid var(--line);
}

.line {
  display: flex;
  align-items: center;
  gap: 4px 12px;
  width: 100%;
  min-height: 52px;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
  text-align: left;
}

.line b {
  font-weight: 550;
}

.opens {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.opens svg {
  flex: none;
}

.opens.sure {
  font-weight: 600;
}

time {
  flex: none;
  margin-left: auto;
}

.arrow {
  flex: none;
  color: var(--muted);
}

.line[aria-expanded='true'] .arrow {
  rotate: 180deg;
}

.inside {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
  padding: 4px 0 20px;
}
</style>
