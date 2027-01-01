<script setup>
/** Your clients who use this competitor: to call one by one, or in a row from Clients */
import { computed, ref } from 'vue';
import { ago, t } from 'decroche';

const props = defineProps({ clients: Array, competitor: Object });
const emit = defineEmits(['add']);

const FIRST = 10;
const all = ref(false);
const shown = computed(() => (all.value ? props.clients : props.clients.slice(0, FIRST)));
const contactText = ({ lastContactAt }) =>
  lastContactAt ? t('contacted {ago}', { ago: ago(lastContactAt) }) : t('never contacted');
</script>

<template>
  <section>
    <div class="head">
      <h2 class="section-title">
        {{ t('Your clients with them') }}
        <span class="muted">{{ clients.length || '' }}</span>
      </h2>
      <button type="button" class="btn sm" @click="emit('add')">{{ t('Add one') }}</button>
    </div>
    <p v-if="!clients.length" class="muted">
      {{ t('No one yet. You can also say so in a client’s details.') }}
    </p>
    <ul v-else class="list-plain">
      <li v-for="client in shown" :key="client.id">
        <div class="grow">
          <ClientLink :id="client.id" :name="client.name" />
          <p class="muted small">
            {{ [client.city, contactText(client)].filter(Boolean).join(', ') }}
          </p>
        </div>
        <Status :client="client" />
      </li>
    </ul>
    <p v-if="clients.length" class="row links">
      <button v-if="shown.length < clients.length" type="button" class="link" @click="all = true">
        {{ t('See all {count} clients', { count: clients.length }) }}
      </button>
      <Link
        :to="`/clients?filter=all&competitor=${encodeURIComponent(competitor.name)}`"
        class="link"
        >{{ t('Open them in Clients') }}</Link
      >
    </p>
  </section>
</template>

<style scoped>
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--s3);
  margin-bottom: var(--s1);
}

.head h2 {
  margin: 0;
}

.head .muted {
  font-weight: 400;
}

li {
  display: flex;
  align-items: center;
  gap: var(--s3);
  min-height: 60px;
  padding: var(--s2) 0;
}

li + li {
  border-top: 1px solid var(--line-soft);
}

.grow {
  overflow-wrap: anywhere;
}

.links {
  gap: var(--s2) var(--s5);
  margin-top: var(--s3);
}
</style>
