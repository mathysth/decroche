<script setup lang="ts">
/**
 * Étapes et statuts. Les huit statuts d'origine portent la logique de l'application, on les renomme sans les supprimer ;
 * ceux qu'on ajoute ne déclenchent rien. L'ordre choisi ici est celui des menus : le parcours, lui, est fixe
 * (`pipeline.ts`).
 */
import { computed, ref } from 'vue';

import type { StatusDef } from '../../../shared/statuses';
import { tr } from '../../../shared/i18n';
import { api } from '../../api';
import UiSelect from '../../components/ui/UiSelect.vue';
import { toast } from '../../feedback';
import { plural } from '../../format';
import SectionPage from '../../layout/SectionPage.vue';
import { loadViews } from '../../lead-views';
import { loadLeads } from '../../leads';
import {
  loadStatuses,
  setStatuses,
  statusCounts,
  statusDef,
  statusDot,
  statuses,
  statusLabel,
} from '../../statuses';
import { useAction } from '../shared/action';
import AddCell from '../shared/AddCell.vue';
import ColorPicker from '../shared/ColorPicker.vue';
import { useLoad } from '../shared/load';
import LoadState from '../shared/LoadState.vue';
import { PALETTE, type Color } from '../shared/palette';
import { useReorder } from '../shared/reorder';
import DeleteStatusDialog from './DeleteStatusDialog.vue';
import StatusRow from './StatusRow.vue';

interface Payload {
  statuses: StatusDef[];
  counts: Record<string, number>;
}

const { data: ready, error, load } = useLoad(() => loadStatuses().then(() => true));
const { run } = useAction();

function keep<T extends Payload>(payload: T): T {
  setStatuses(payload);
  // Chaque statut a sa liste dans Clients : une de plus, une renommée, une retirée
  void loadViews().catch(() => undefined);
  return payload;
}
const change = async (action: () => Promise<Payload>): Promise<boolean> =>
  !!(await run('change', async () => keep(await action())));

/* ---- Modifier ---- */
async function patch(key: string, fields: Partial<Color> & { label?: string; isDefault?: true }) {
  if (await change(() => api.patch<Payload>(`/statuses/${key}`, fields))) toast(tr('C’est noté'));
}
async function rename(key: string, label: string): Promise<void> {
  if (label) await patch(key, { label });
  else toast(tr('Il faut un nom.'), 'danger');
}
const options = computed(() =>
  statuses.value.map(({ key }) => ({ value: key, label: statusLabel(key) })),
);
const arrival = computed(() => statuses.value.find(({ isDefault }) => isDefault)?.key ?? null);

/* ---- Ordre ---- */
const list = ref<{ $el: HTMLElement } | null>(null);
const { order, dragging, grab, nudge } = useReorder(
  () => statuses.value.map(({ key }) => key),
  computed(() => list.value?.$el ?? null),
  (keys) => change(() => api.post<Payload>('/statuses/reorder', { keys })),
);
const rows = computed(() => order.value.flatMap((key) => statusDef(key) ?? []));
const announced = ref('');
async function onNudge(event: KeyboardEvent, key: string): Promise<void> {
  await nudge(event, key);
  if (event.defaultPrevented)
    announced.value = tr('{name}, place {place} sur {total}', {
      name: statusLabel(key),
      place: order.value.indexOf(key) + 1,
      total: order.value.length,
    });
}

/* ---- Ajouter ---- */
const nextColor = () => PALETTE[statuses.value.length % PALETTE.length]!;
const picked = ref<Color | null>(null);
async function add(label: string): Promise<boolean> {
  const { color, background } = picked.value ?? nextColor();
  if (!(await change(() => api.post<Payload>('/statuses', { label, color, background }))))
    return false;
  picked.value = null;
  toast(tr('Ajouté, avec sa liste dans Clients'));
  return true;
}

/* ---- Supprimer ---- */
const removing = ref<StatusDef | null>(null);
async function remove(replacement: string): Promise<void> {
  const { key } = removing.value!;
  const { moved } = keep(
    await api.post<Payload & { moved: number }>(`/statuses/${key}/delete`, { replacement }),
  );
  removing.value = null;
  if (moved) void loadLeads();
  toast(
    moved
      ? tr('Statut supprimé, {clients} dans {name}', {
          clients: plural(moved, 'client'),
          name: statusLabel(replacement),
        })
      : tr('Statut supprimé'),
  );
}
</script>

<template>
  <SectionPage
    :title="tr('Étapes et statuts')"
    :text="tr('Où en est un client, et ce que ça change. Chaque statut a sa liste dans Clients.')"
  >
    <LoadState :ready="!!ready" :error="error" @retry="load">
      <div class="cells arrival">
        <div class="cell">
          <div class="label">{{ tr('Un nouveau client arrive dans') }}</div>
          <span class="choice">
            <UiSelect
              :model-value="arrival"
              :options="options"
              :aria-label="tr('Un nouveau client arrive dans')"
              @change="patch($event, { isDefault: true })"
            >
              <template #value="{ option }">
                <span
                  v-if="option"
                  class="status-dot"
                  :style="{ color: statusDot(option.value) }"
                ></span>
                {{ option?.label }}
              </template>
            </UiSelect>
          </span>
        </div>
      </div>

      <TransitionGroup ref="list" tag="ul" name="swap" class="cells" :class="{ sorting: dragging }">
        <StatusRow
          v-for="status in rows"
          :key="status.key"
          :status="status"
          :count="statusCounts[status.key] ?? 0"
          :dragging="dragging === status.key"
          @grab="grab($event, status.key)"
          @nudge="onNudge($event, status.key)"
          @rename="rename(status.key, $event)"
          @recolor="patch(status.key, $event)"
          @remove="removing = status"
        />
        <AddCell key="+" class="add" :label="tr('Ajouter un statut')" :maxlength="40" :add="add">
          <ColorPicker
            :value="picked ?? nextColor()"
            :label="tr('Sa couleur')"
            @pick="picked = $event"
          />
        </AddCell>
      </TransitionGroup>
      <p class="muted order">
        {{ tr('Glisse une ligne pour changer leur ordre dans les menus.') }}
      </p>
      <p class="sr-only" aria-live="polite">{{ announced }}</p>
    </LoadState>

    <DeleteStatusDialog
      v-if="removing"
      :status="removing"
      :count="statusCounts[removing.key] ?? 0"
      :remove="remove"
      @close="removing = null"
    />
  </SectionPage>
</template>

<style scoped>
.arrival {
  margin-bottom: var(--s4);
}

.choice {
  flex: 0 1 240px;
  min-width: 0;
}

.choice .status-dot {
  margin-right: var(--s1);
}

@media (max-width: 860px) {
  .arrival .cell {
    flex-direction: column;
    align-items: stretch;
    gap: var(--s2);
  }

  .choice {
    flex: none;
  }
}

/* Le point de couleur s'aligne sur ceux du dessus, après la poignée */
.add {
  padding-left: calc(32px + 2 * var(--s2));
}

.sorting {
  user-select: none;
}

.order {
  margin-top: var(--s4);
}

.swap-move {
  transition: transform var(--t-mid) var(--ease);
}
</style>
