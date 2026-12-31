<script setup>
/** Quelqu'un repéré chez ce concurrent : il devient un client à appeler, rattaché à lui */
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
    notes: listing && t('Sa page chez {name} : {url}', { name: competitor, url: listing }),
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
    :title="t('Un client de {name}', { name: competitor.name })"
    :hint="t('Si tu l’as déjà, il est seulement rattaché à {name}.', { name: competitor.name })"
    :submit-label="t('Ajouter')"
    :disabled="!form.name.trim()"
    :submit="submit"
    @close="emit('close')"
  >
    <Field :label="t('Nom')">
      <input v-model="form.name" maxlength="120" autocomplete="off" required />
    </Field>
    <div class="fields">
      <Field :label="t('Ville (facultatif)')">
        <input v-model="form.city" maxlength="120" autocomplete="off" />
      </Field>
      <Field :label="t('Téléphone (facultatif)')">
        <input v-model="form.phone" type="tel" maxlength="60" autocomplete="off" />
      </Field>
    </div>
    <Field :label="t('Son site (facultatif)')">
      <input v-model="form.website" inputmode="url" maxlength="300" autocomplete="off" />
    </Field>
    <Field
      :label="t('Sa page chez {name} (facultatif)', { name: competitor.name })"
      :hint="t('Gardée dans ses notes.')"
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
