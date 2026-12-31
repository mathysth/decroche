<script setup lang="ts">
/**
 * Vignette d'une photo d'un client : clic pour l'ouvrir en grand (PhotoViewer), et sous la photo d'où elle
 * vient (« Leur site, page Accueil »…) avec, si on le sait, la pastille d'un module. Le slot se
 * pose dans le coin de la photo : une case à cocher, par exemple.
 */
import { computed, ref } from 'vue';

import { safeUrl } from '../../shared/safe-url';
import type { ViewerPhoto } from '../photos';
import Icon from './Icon.vue';
import { tr } from '../../shared/i18n';

const props = defineProps<{
  photo: ViewerPhoto;
  /** Remplace la pastille des modules : « Pas envoyée », « Pas passée »… */
  status?: { text: string; tone: 'ok' | 'warn' | 'danger' | 'muted' } | null;
  /** La photo seule, sans légende ni pastille d'office */
  plain?: boolean;
  /** Pas retenue : la photo s'efface */
  off?: boolean;
}>();
const emit = defineEmits<{ open: [] }>();

const src = computed(() => safeUrl(props.photo.url));
const broken = ref(false);
const badge = computed(
  () =>
    props.status ?? (props.plain ? null : (props.photo.marks.find(({ tag }) => tag)?.tag ?? null)),
);
const label = computed(() =>
  [props.photo.caption, props.photo.origin.label].filter(Boolean).join(', '),
);
</script>

<template>
  <figure class="tile" :class="{ off }">
    <button
      type="button"
      class="thumb"
      :aria-label="tr('Agrandir la photo : {label}', { label })"
      :title="label"
      @click="emit('open')"
    >
      <img
        v-if="src && !broken"
        :src="src"
        alt=""
        loading="lazy"
        referrerpolicy="no-referrer"
        @error="broken = true"
      />
      <span v-else class="missing"><Icon name="alert" :size="16" />{{ tr('Indisponible') }}</span>
      <span v-if="badge" class="badge" :class="badge.tone">{{ badge.text }}</span>
    </button>
    <div v-if="$slots.default" class="corner"><slot /></div>
    <figcaption v-if="!plain">
      <span v-if="photo.caption" class="caption">{{ photo.caption }}</span>
      <span class="origin">{{ photo.origin.label }}</span>
    </figcaption>
  </figure>
</template>

<style scoped>
.tile {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  margin: 0;
}

.thumb {
  position: relative;
  display: block;
  width: 100%;
  aspect-ratio: 4 / 3;
  padding: 0;
  overflow: hidden;
  border: 0;
  border-radius: 15px;
  background: var(--raised);
  cursor: zoom-in;
}

.thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: opacity var(--t-mid) var(--ease);
}

.thumb:hover img {
  opacity: 0.88;
}

.off .thumb img {
  opacity: 0.32;
}

.missing {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 100%;
  color: var(--text-2);
  font-size: var(--fs-14);
}

.badge {
  position: absolute;
  bottom: 7px;
  left: 7px;
  max-width: calc(100% - 14px);
  padding: 3px 9px;
  overflow: hidden;
  border-radius: 8px;
  background: var(--surface);
  color: var(--text);
  font-size: var(--fs-12);
  font-weight: 550;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.badge.ok {
  color: var(--ok);
}

.badge.warn {
  color: var(--warn);
}

.badge.danger {
  color: var(--danger);
}

.badge.muted {
  color: var(--text-2);
}

.corner {
  position: absolute;
  top: 7px;
  right: 7px;
}

figcaption {
  display: flex;
  flex-direction: column;
  min-width: 0;
  font-size: var(--fs-13);
  line-height: 1.35;
}

.caption,
.origin {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.origin {
  color: var(--muted);
}
</style>
