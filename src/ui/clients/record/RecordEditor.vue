<script setup lang="ts">
/** La fiche, dans l'ordre où on en parle au téléphone. Tout ce qu'on change s'enregistre d'un coup, en bas. */
import { ref } from 'vue';
import { useRouter } from 'vue-router';

import { tr, trServer } from '../../../shared/i18n';
import Icon from '../../components/Icon.vue';
import { useLead } from '../../components/panel/context';
import RichTextEditor from '../../components/ui/RichTextEditor.vue';
import ModuleSlot from '../../modules/ModuleSlot.vue';
import CheckNotes from './CheckNotes.vue';
import ContactBlock from './ContactBlock.vue';
import { MAX_DESCRIPTION } from './draft';
import ModuleFields from './ModuleFields.vue';
import PhotosBlock from './PhotosBlock.vue';
import RareFields from './RareFields.vue';
import SaveBar from './SaveBar.vue';
import { useRecord } from './use-record';

const router = useRouter();
const { lead } = useLead();
const root = ref<HTMLElement | null>(null);
const { draft, typed, dirty, problem, reading, saving, show, save, cancel } = useRecord(root);

/** La barre s'en va avec ses boutons : au clavier, on reste sur la fiche */
const stay = (): void => root.value?.focus({ preventScroll: true });
async function onSave(): Promise<void> {
  if (await save()) stay();
}
function onCancel(): void {
  cancel();
  stay();
}
/** Un module a besoin de la fiche à jour : on enregistre, puis on y va */
async function leave(to: string): Promise<void> {
  if (await save()) await router.push(to);
}
</script>

<template>
  <p v-if="reading" class="reading" role="status">
    <Icon name="globe" :size="16" />
    <span>
      {{
        lead?.jobStep
          ? tr('Je lis son site : {step}', { step: trServer(lead.jobStep) })
          : tr('Je lis son site…')
      }}
    </span>
    <span v-if="dirty">{{ tr('Ce que tu as changé restera.') }}</span>
  </p>

  <div ref="root" class="scroll" tabindex="-1">
    <div class="flow">
      <section data-field="description">
        <h2 class="section-title">{{ tr('Sa présentation') }}</h2>
        <RichTextEditor
          v-model="draft.description"
          mode="plain"
          :label="tr('Sa présentation')"
          :placeholder="tr('Ce qu’il propose, en quelques phrases')"
          :rows="4"
          :maxlength="MAX_DESCRIPTION"
        />
      </section>
      <ContactBlock v-model="draft" />
      <ModuleSlot
        name="record-top"
        :record="typed.record"
        :dirty="dirty"
        @show="show"
        @leave="leave"
      />
      <CheckNotes v-model="draft.notes" :confidence="draft.confidence" />
      <ModuleSlot
        name="record-body"
        :model-value="draft"
        @update:model-value="draft = $event"
        @show="show"
      />
      <ModuleFields v-model="draft" />
      <PhotosBlock v-model="draft" />
      <RareFields v-model="draft" />
    </div>
  </div>

  <SaveBar
    v-if="dirty || problem"
    :problem="problem"
    :reading="reading"
    :saving="saving"
    @show="show"
    @save="onSave"
    @cancel="onCancel"
  />
</template>

<style scoped>
.reading {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 10px;
  padding: 10px 28px;
  border-bottom: 1px solid var(--line);
  color: var(--text-2);
}

.reading svg {
  color: var(--muted);
}

.scroll {
  outline: none;
  scroll-padding-block: var(--s4);
}

.flow {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s8);
}

@media (max-width: 860px) {
  .reading {
    padding-right: 16px;
    padding-left: 16px;
  }
}
</style>
