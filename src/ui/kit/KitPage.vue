<script setup lang="ts">
import { getCurrentInstance } from 'vue';

import { tr } from '../../shared/i18n';
import Icon from '../components/Icon.vue';
import { context, editModule, go } from './host';

defineProps<{
  title?: string;
  text?: string;
  /** Page du module où revenir : « » pour la première */
  back?: string;
}>();
const emit = defineEmits<{ 'update:title': [title: string] }>();
/** `v-model:title` : le titre se corrige sur place */
const renames = !!getCurrentInstance()?.vnode.props?.['onUpdate:title'];
</script>

<template>
  <div class="scroll" data-scroll>
    <div class="page">
      <button v-if="back !== undefined" type="button" class="back" @click="go(back)">
        <Icon name="chevronLeft" :size="20" />{{ tr('Retour') }}
      </button>
      <header class="page-head">
        <div class="grow">
          <h1 v-if="!renames">{{ title }}</h1>
          <input
            v-else
            class="rename"
            :value="title"
            :aria-label="tr('Titre')"
            @input="emit('update:title', ($event.target as HTMLInputElement).value)"
          />
          <p v-if="text || $slots.text">
            <slot name="text">{{ text }}</slot>
          </p>
        </div>
        <div v-if="$slots.actions || context.editable" class="row">
          <slot name="actions" />
          <button
            v-if="context.editable"
            type="button"
            class="btn ghost icon"
            :aria-label="tr('Modifier ce module')"
            :title="tr('Modifier ce module')"
            @click="editModule"
          >
            <Icon name="edit" :size="18" />
          </button>
        </div>
      </header>
      <div class="body"><slot /></div>
    </div>
  </div>
</template>

<style scoped>
.rename,
.rename:hover,
.rename:focus {
  width: 100%;
  height: auto;
  min-height: 0;
  margin-left: -8px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--r-sm);
  background: none;
  font-size: var(--fs-title);
  font-weight: 650;
  letter-spacing: -0.025em;
  line-height: 1.25;
}

.rename:hover {
  background: var(--sunken);
}

.body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s6);
}

/* Un choix garde sa largeur, il ne s'étire pas sur toute la page */
.body > :deep(.segmented) {
  justify-self: start;
}

.back {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 36px;
  margin: -8px 0 6px -6px;
  padding: 0 8px 0 0;
  border: 0;
  background: none;
  color: var(--muted);
  font: inherit;
  cursor: pointer;
}

.back:hover {
  color: var(--text);
}
</style>
