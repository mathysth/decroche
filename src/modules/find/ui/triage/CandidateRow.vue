<script setup lang="ts">
/** Une ligne du tableau. Elle ouvre la même carte que le tri ; une case de critère montre la phrase trouvée. */
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { UiCheckbox } from '../../../../sdk/components';
import { copyContact, displayPhone, tr } from '../../../../sdk/ui';

import type { DiscoveryItem, DiscoveryPlan } from '../../shared/types';
import SiteMark from './SiteMark.vue';
import { criteriaRows, emailOf, phoneOf, type CriterionRow } from './candidate';
import { VERDICTS } from './checks';
import { isDecidable } from './table';
import ToneMark from './ToneMark.vue';
import { standingOf } from './verdict';

const props = defineProps<{
  item: DiscoveryItem;
  plan: DiscoveryPlan;
  active: boolean;
  picked: boolean;
}>();
const emit = defineEmits<{ pick: []; prove: [cell: HTMLElement, answers: CriterionRow[]] }>();

const route = useRoute();
const router = useRouter();
const card = computed(() => ({ query: { ...route.query, item: String(props.item.id) } }));
function onRow(event: MouseEvent): void {
  if (!(event.target as HTMLElement).closest('a, button')) void router.push(card.value);
}

const standing = computed(() => standingOf(props.item, props.active));
const phone = computed(() => displayPhone(phoneOf(props.item)));
const email = computed(() => emailOf(props.item));
const answers = computed(() => criteriaRows(props.item));
/** Une case par critère demandé, puis une seule pour ce qu'on vérifie toujours : la moins bonne réponse d'abord */
const cells = computed(() => [
  ...props.plan.criteria.map((criterion) =>
    answers.value.filter(({ label, usual }) => !usual && label === criterion),
  ),
  answers.value.filter(({ usual }) => usual),
]);
const met = computed(() => answers.value.filter(({ verdict }) => verdict === 'yes').length);
</script>

<template>
  <tr class="clickable" :class="{ selected: picked }" @click="onRow">
    <td class="cell-main">
      <span class="name">
        <UiCheckbox
          :model-value="picked"
          :disabled="!isDecidable(item)"
          :aria-label="tr('Sélectionner {name}', { name: item.name })"
          @update:model-value="emit('pick')"
        />
        <SiteMark :name="item.name" :website="item.website" :size="30" />
        <span class="who">
          <RouterLink :to="card" class="ellipsis">{{ item.name }}</RouterLink>
          <small v-if="item.city" class="ellipsis">{{ item.city }}</small>
        </span>
      </span>
    </td>
    <td :data-label="tr('Où il en est')">
      <span class="standing">
        <span class="status-dot" :class="standing.tone"></span>{{ standing.text }}
      </span>
      <small v-if="standing.why" class="why" :title="standing.why">{{ standing.why }}</small>
    </td>
    <td class="right" :data-label="item.fitScore === null ? undefined : tr('Note sur 100')">
      {{ item.fitScore }}
    </td>
    <td v-for="(found, index) in cells" :key="index" class="answer cell-hide-sm">
      <button
        v-if="found[0]"
        type="button"
        :aria-label="
          tr('{criterion}, {answer}. Voir ce que j’ai trouvé', {
            criterion: found[0].label,
            answer: VERDICTS[found[0].verdict].label,
          })
        "
        @click="emit('prove', $event.currentTarget as HTMLElement, found)"
      >
        <ToneMark :tone="VERDICTS[found[0].verdict].tone" />
      </button>
    </td>
    <td
      v-for="{ key } in plan.enrichments"
      :key="key"
      class="cell-hide-sm"
      :title="item.enrichments[key]?.value ?? undefined"
    >
      <span class="found">{{ item.enrichments[key]?.value }}</span>
    </td>
    <td :data-label="tr('Le joindre')">
      <button
        v-if="phone"
        type="button"
        class="contact"
        :title="tr('Cliquer pour copier')"
        @click="copyContact('phone', phone)"
      >
        {{ phone }}
      </button>
      <button
        v-if="email"
        type="button"
        class="contact ellipsis"
        :title="tr('Cliquer pour copier')"
        @click="copyContact('email', email)"
      >
        {{ email }}
      </button>
      <span v-if="!phone && !email" class="muted">{{ tr('Aucun contact valable') }}</span>
    </td>
    <td v-if="answers.length" class="met" :data-label="tr('Critères')">
      {{ tr('{done} sur {total}', { done: met, total: answers.length }) }}
    </td>
  </tr>
</template>

<style scoped>
/* Une ligne se lit sur deux niveaux : la réponse, puis pourquoi */
td {
  height: 62px;
}

small {
  color: var(--muted);
  font-size: var(--fs-13);
}

.name {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 250px;
}

.who {
  display: grid;
  min-width: 0;
}

.who a {
  font-size: var(--fs-15);
  font-weight: 600;
}

.standing {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 500;
  white-space: nowrap;
}

.status-dot.none {
  color: var(--line-strong);
}

.status-dot.ok {
  color: var(--ok);
}

.status-dot.warn {
  color: var(--warn);
}

.status-dot.danger {
  color: var(--danger);
}

.why,
.found {
  display: -webkit-box;
  overflow: hidden;
  width: max-content;
  max-width: 210px;
  line-height: 1.3;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.answer button {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  margin-left: -9px;
  padding: 0;
  border: 0;
  border-radius: var(--r-sm);
  background: none;
  cursor: pointer;
}

.contact {
  display: block;
  max-width: 210px;
  margin-left: -6px;
  padding: 1px 6px;
  border: 0;
  border-radius: var(--r-xs);
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  white-space: nowrap;
  cursor: copy;
}

:is(.answer button, .contact):hover {
  background: var(--raised);
}

/* Sur téléphone, les cases des critères laissent place à leur compte */
.met {
  display: none;
}

@media (max-width: 860px) {
  .name,
  .why {
    width: auto;
  }

  td.met {
    display: block;
  }
}
</style>
