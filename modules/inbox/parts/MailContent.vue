<script setup>
/**
 * The text of a message and its attachments. Its web images only load when asked for, once per person; a file can be
 * seen here, and is only saved if wanted.
 */
import { computed, ref, shallowRef, watch } from 'vue';
import { core, fileSize, t } from 'decroche';

import { imagesChoice, useAction } from '../store.js';
import { subjectOf } from '../words.js';

const props = defineProps({
  boxId: { type: Number, required: true },
  mail: { type: Object, required: true },
});
const place = computed(() => ({
  boxId: props.boxId,
  folder: props.mail.folder,
  uid: props.mail.uid,
}));

const sender = computed(() => props.mail.from.address);
const showImages = computed(() => imagesChoice.get(sender.value) ?? props.mail.showImages);
const { busy, run } = useAction();
async function choose(shown) {
  const address = sender.value;
  if (await run(() => core.mail.showImages({ address, shown }))) imagesChoice.set(address, shown);
}

/** Addresses of the missing images, given by <Html> */
const remote = ref([]);
const images = shallowRef({});
const reading = ref(false);
watch([showImages, () => remote.value.join('\n')], async ([shown]) => {
  if (!shown) return void (images.value = {});
  const urls = remote.value.filter((url) => !(url in images.value)).slice(0, 100);
  if (!urls.length) return;
  reading.value = true;
  // Images that do not come do not prevent reading
  const found = await core.mail.images({ ...place.value, urls }).catch(() => ({}));
  reading.value = false;
  if (showImages.value) images.value = { ...images.value, ...found };
});

const attachment = ({ index, name, size }) => ({ mail: { ...place.value, index }, name, size });
</script>

<template>
  <template v-if="mail.html">
    <p v-if="remote.length && !showImages" class="images">
      <Icon name="image" :size="17" />
      <span class="grow">{{
        t('Images hidden: showing them tells the sender you opened their message.')
      }}</span>
      <button type="button" class="btn sm" :disabled="busy" @click="choose(true)">
        {{ t('Always show them') }}
      </button>
    </p>
    <Html
      :html="mail.html"
      :title="subjectOf(mail.subject)"
      :images="images"
      @remote="remote = $event"
    />
    <p v-if="reading" class="muted small" role="status">{{ t('Images are coming…') }}</p>
    <button
      v-else-if="remote.length && showImages"
      type="button"
      class="link small hide"
      :disabled="busy"
      @click="choose(false)"
    >
      {{ t('Stop showing their images') }}
    </button>
  </template>
  <p v-else class="muted">{{ t('This message is empty.') }}</p>

  <ul v-if="mail.files.length" class="files list-plain" :aria-label="t('Attachments')">
    <li v-for="file in mail.files" :key="file.index">
      <button type="button" class="file" @click="core.ui.viewFile(attachment(file))">
        <Icon :name="/\.(?:png|jpe?g|gif|webp|avif)$/i.test(file.name) ? 'image' : 'file'" />
        <span class="ellipsis">{{ file.name }}</span>
        <span class="muted small">{{ fileSize(file.size) }}</span>
        <b class="small">{{ t('View') }}</b>
      </button>
      <button
        type="button"
        class="btn ghost icon"
        :aria-label="t('Save {name}', { name: file.name })"
        :title="t('Save')"
        @click="core.ui.openFile(attachment(file))"
      >
        <Icon name="download" :size="18" />
      </button>
    </li>
  </ul>
</template>

<style scoped>
.hide {
  justify-self: start;
}

.images {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 8px 8px 14px;
  border-radius: var(--r);
  background: var(--sunken);
  color: var(--text-2);
  font-size: var(--fs-14);
  line-height: 1.4;
}

.images .btn {
  flex: none;
  background: var(--raised);
}

.files {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

li {
  display: flex;
  align-items: center;
  max-width: 100%;
  padding-right: 4px;
  border-radius: var(--r);
  background: var(--sunken);
}

.file {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  min-height: 48px;
  padding: 0 10px 0 14px;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.file:hover b {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.file :is(.muted, b, svg),
.files .btn {
  flex: none;
}
</style>
