<script setup>
/** Someone spotted at this competitor: they become a client to call, linked to it */
import { reactive } from 'vue';
import { core, t } from 'decroche';

import { list } from '../store.js';

const props = defineProps({ competitor: Object });
const emit = defineEmits(['saved', 'close']);

const form = reactive({ name: '', city: '', website: '', phone: '', listing: '' });

async function submit() {
  const { name, listing, ...contact } = Object.fromEntries(
    Object.entries(form).map(([key, value]) => [key, value.trim() || null]),
  );
  const { id: competitorId, name: competitor } = props.competitor;
  const client = await core.clients.create({
    name,
    ...contact,
    notes: listing && t('Their page on {name}: {url}', { name: competitor, url: listing }),
    ifKnown: 'return',
  });
  const links = await list('clients', { clientId: client.id });
  if (!links.some((link) => link.competitorId === competitorId))
    await core.data.create({ collection: 'clients', data: { clientId: client.id, competitorId } });
  emit('saved', client.name);
}
</script>

<template>
  <Dialog
    :title="t('A client of {name}', { name: competitor.name })"
    :hint="
      t('If you already have them, they are just linked to {name}.', { name: competitor.name })
    "
    :submit-label="t('Add')"
    :disabled="!form.name.trim()"
    :submit="submit"
    @close="emit('close')"
  >
    <Field :label="t('Name')">
      <input v-model="form.name" maxlength="120" autocomplete="off" required />
    </Field>
    <div class="fields">
      <Field :label="t('City (optional)')">
        <input v-model="form.city" maxlength="120" autocomplete="off" />
      </Field>
      <Field :label="t('Phone (optional)')">
        <input v-model="form.phone" type="tel" maxlength="60" autocomplete="off" />
      </Field>
    </div>
    <Field :label="t('Their website (optional)')">
      <input v-model="form.website" inputmode="url" maxlength="300" autocomplete="off" />
    </Field>
    <Field
      :label="t('Their page on {name} (optional)', { name: competitor.name })"
      :hint="t('Kept in their notes.')"
    >
      <input v-model="form.listing" inputmode="url" maxlength="500" autocomplete="off" />
    </Field>
  </Dialog>
</template>

<style scoped>
.fields {
  grid-template-columns: repeat(auto-fit, minmax(min(180px, 100%), 1fr));
}
</style>
