<script setup>
/** Another message of the same thread: a row that opens in place */
import { ref } from 'vue';
import { core, moment, t } from 'decroche';

import { nameOf, openedOf } from '../words.js';
import MailContent from './MailContent.vue';
import Reading from './Reading.vue';

const props = defineProps({
  boxId: { type: Number, required: true },
  line: { type: Object, required: true },
});
const emit = defineEmits(['seen']);

const sent = props.line.folder === 'sent';
const open = ref(false);
const mail = ref(null);
const error = ref('');
async function load() {
  error.value = '';
  const { folder, uid } = props.line;
  try {
    mail.value = await core.mail.get({ boxId: props.boxId, folder, uid });
    if (!sent) emit('seen');
  } catch (failure) {
    error.value = failure.message;
  }
}
function toggle() {
  open.value = !open.value;
  if (open.value && !mail.value) load();
}
// Not read yet: it opens with the rest of the thread
if (!sent && !props.line.seen) toggle();
</script>

<template>
  <li>
    <button type="button" class="line" :aria-expanded="open" @click="toggle">
      <b class="ellipsis">{{ sent ? t('You') : nameOf(line.from) }}</b>
      <span v-if="sent" class="small opens" :class="openedOf(line.opens).sure ? 'sure' : 'muted'"
        ><Icon :name="openedOf(line.opens).icon" :size="15" /><span class="ellipsis">{{
          openedOf(line.opens).text
        }}</span></span
      >
      <time class="muted small" :datetime="line.at">{{ moment(line.at) }}</time>
      <Icon name="chevronDown" class="arrow" />
    </button>
    <div v-if="open" class="inside">
      <Reading v-if="!mail" :error="error" @retry="load" />
      <MailContent v-else :box-id="boxId" :mail="mail" />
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

/* When space is tight, this is what gets cut, not the name */
.opens {
  display: flex;
  flex-shrink: 99;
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
