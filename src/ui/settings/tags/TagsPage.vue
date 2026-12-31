<script setup lang="ts">
/** Étiquettes : communes à toute l'équipe, on les crée aussi depuis les infos d'un client */
import { computed, ref } from 'vue';

import type { LeadTag } from '../../../shared/tags';
import { tr } from '../../../shared/i18n';
import { api } from '../../api';
import Icon from '../../components/Icon.vue';
import InlineText from '../../components/InlineText.vue';
import { fold } from '../../components/ui/popover';
import { confirmAction, toast } from '../../feedback';
import { plural } from '../../format';
import SectionPage from '../../layout/SectionPage.vue';
import { loadViews } from '../../lead-views';
import { loadLeads } from '../../leads';
import { createTag, loadTags, setTags, tags } from '../../tags';
import { useAction } from '../shared/action';
import { clientsWhere } from '../shared/clients';
import ColorPicker from '../shared/ColorPicker.vue';
import FindOrAdd from '../shared/FindOrAdd.vue';
import { useLoad } from '../shared/load';
import LoadState from '../shared/LoadState.vue';
import type { Color } from '../shared/palette';

const { data: ready, error, load } = useLoad(() => loadTags().then(() => true));
const { busy, run } = useAction();

const text = ref('');
const query = computed(() => fold(text.value.trim()));
const found = computed(() => tags.value.filter(({ label }) => fold(label).includes(query.value)));
const canAdd = computed(
  () =>
    !!query.value && !busy.value && !tags.value.some(({ label }) => fold(label) === query.value),
);

async function add(): Promise<void> {
  if ((await run('add', () => createTag(text.value.trim()))) === null) return;
  text.value = '';
  toast(tr('Ajouté'));
}

async function patch(tag: LeadTag, fields: Partial<Color> & { label?: string }): Promise<void> {
  const result = await run('patch', () =>
    api.patch<{ tags: LeadTag[] }>(`/tags/${tag.id}`, fields),
  );
  if (!result) return;
  setTags(result.tags);
  toast(tr('C’est noté'));
}

async function rename(tag: LeadTag, label: string): Promise<void> {
  if (label) await patch(tag, { label });
  else toast(tr('Il faut un nom.'), 'danger');
}

async function remove(tag: LeadTag): Promise<void> {
  const ok = await confirmAction({
    title: tr('Supprimer {name} ?', { name: tag.label }),
    message: tag.count
      ? tr(
          '{count} {count:client ne l’aura plus|clients ne l’auront plus}, et aucune liste ne filtrera plus dessus.',
          { count: tag.count },
        )
      : tr('Aucun client ne l’a.'),
    confirmLabel: tr('Supprimer'),
    danger: true,
  });
  if (!ok) return;
  const result = await run('remove', () => api.delete<{ tags: LeadTag[] }>(`/tags/${tag.id}`));
  if (!result) return;
  setTags(result.tags);
  void loadLeads();
  void loadViews().catch(() => undefined);
  toast(tr('Supprimé'));
}
</script>

<template>
  <SectionPage
    :title="tr('Étiquettes')"
    :text="tr('Tes mots pour retrouver des clients. Toute l’équipe a les mêmes.')"
  >
    <LoadState :ready="!!ready" :error="error" @retry="load">
      <FindOrAdd
        v-model="text"
        :label="tr('Chercher ou ajouter une étiquette')"
        :maxlength="40"
        :can-add="canAdd"
        @add="add"
      />

      <ul v-if="found.length" class="cells">
        <li v-for="tag in found" :key="tag.id" class="cell tag-row">
          <ColorPicker
            :value="tag"
            :label="tr('Couleur de {name}', { name: tag.label })"
            @pick="patch(tag, $event)"
          />
          <div class="label">
            <InlineText
              :value="tag.label"
              :label="tr('Nom de {name}', { name: tag.label })"
              :maxlength="40"
              @save="rename(tag, $event)"
            />
          </div>
          <RouterLink v-if="tag.count" :to="clientsWhere({ tags: [tag.id] })" class="link count">{{
            plural(tag.count, 'client')
          }}</RouterLink>
          <button
            type="button"
            class="btn ghost icon"
            :aria-label="tr('Supprimer {name}', { name: tag.label })"
            @click="remove(tag)"
          >
            <Icon name="trash" :size="18" />
          </button>
        </li>
      </ul>
      <p v-else class="muted">
        {{
          query
            ? tr('Aucune étiquette avec ces mots. Tu peux l’ajouter.')
            : tr('Aucune étiquette pour l’instant. Écris la première au-dessus.')
        }}
      </p>
    </LoadState>
  </SectionPage>
</template>

<style scoped>
.tag-row {
  gap: var(--s2);
  padding-inline: var(--s3) var(--s2);
}

.count {
  flex: none;
}

@media (max-width: 860px) {
  .count {
    display: flex;
    align-items: center;
    min-height: 44px;
  }
}
</style>
