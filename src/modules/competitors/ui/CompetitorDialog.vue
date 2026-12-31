<script setup lang="ts">
/**
 * Un concurrent sans quitter la page : son nom, son site, pour qui il est. Avec un site, le serveur lance tout
 * de suite sa lecture par l'IA. `competitor` : on modifie celui-là au lieu d'en ajouter un.
 */
import { reactive } from 'vue';

import { FormDialog, UiField } from '../../../sdk/components';
import { api, kindsLabel, toast, tr } from '../../../sdk/ui';

import { competitorKinds, type CompetitorDetail, type CompetitorKind } from '../shared/competitors';
import { loadCompetitors } from './competitors';

const props = defineProps<{ competitor?: CompetitorDetail }>();
const emit = defineEmits<{ created: [id: number]; saved: [detail: CompetitorDetail]; close: [] }>();

const form = reactive({
  name: props.competitor?.name ?? '',
  website: props.competitor?.website ?? '',
  kind: props.competitor?.kind ?? (null as CompetitorKind | null),
});

async function submit(): Promise<void> {
  const { competitor } = props;
  const website = form.website.trim() || null;
  const body = { name: form.name.trim(), kind: form.kind };
  if (competitor) {
    // Le serveur relit un site qui change : on ne l'envoie que dans ce cas
    const changed = website !== competitor.website;
    const saved = await api.patch<CompetitorDetail>(
      `/modules/competitors/${competitor.id}`,
      changed ? { ...body, website } : body,
    );
    toast(tr('C’est noté'));
    emit('saved', saved);
    return;
  }
  const { id, name } = await api.post<CompetitorDetail>('/modules/competitors', {
    ...body,
    website,
  });
  void loadCompetitors().catch(() => undefined);
  toast(
    website
      ? tr('{name} est ajouté, je lis son site', { name })
      : tr('{name} est ajouté', { name }),
  );
  emit('created', id);
}
</script>

<template>
  <FormDialog
    :title="
      competitor ? tr('Modifier {name}', { name: competitor.name }) : tr('Nouveau concurrent')
    "
    :hint="
      competitor ? undefined : tr('Avec son site, je remplis sa fiche pendant que tu continues.')
    "
    :submit-label="competitor ? tr('Enregistrer') : tr('Ajouter')"
    :disabled="!form.name.trim()"
    :submit="submit"
    @close="emit('close')"
  >
    <UiField :label="tr('Nom')">
      <input
        v-model="form.name"
        maxlength="80"
        autocomplete="off"
        :placeholder="tr('Par exemple : Privateaser')"
        required
      />
    </UiField>
    <UiField :label="tr('Son site (facultatif)')">
      <input
        v-model="form.website"
        maxlength="500"
        inputmode="url"
        autocapitalize="off"
        autocomplete="off"
        placeholder="privateaser.com"
      />
    </UiField>
    <UiField v-if="competitorKinds().length" :label="tr('Pour qui ? (facultatif)')" group>
      <div class="chips" role="group" :aria-label="tr('Pour qui ? (facultatif)')">
        <button
          v-for="kind in competitorKinds()"
          :key="kind"
          type="button"
          class="chip sm"
          :aria-pressed="form.kind === kind"
          @click="form.kind = form.kind === kind ? null : kind"
        >
          {{ kindsLabel(kind) }}
        </button>
      </div>
    </UiField>
  </FormDialog>
</template>
