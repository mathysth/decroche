<script setup lang="ts">
/** L'entreprise derrière un nom ou un site : cherchée au registre, choisie, ou donnée par son SIRET */
import type { CompanyCandidate, CompanyInfo } from '../../shared/company';
import CompanyCard, { type CompanySource } from '../components/CompanyCard.vue';
import { core } from './functions';

const props = defineProps<{
  modelValue: CompanyInfo | null | undefined;
  name: string;
  website?: string | null;
}>();
const emit = defineEmits<{ 'update:modelValue': [company: CompanyInfo | null] }>();

const source: CompanySource = {
  search: async () => {
    const found = (await core.companies!.find!({ name: props.name, website: props.website })) as {
      company: CompanyInfo | null;
      candidates: CompanyCandidate[];
    };
    if (found.company) emit('update:modelValue', found.company);
    return { found: !!found.company, candidates: found.candidates };
  },
  link: async (number) =>
    emit('update:modelValue', (await core.companies!.get!({ number })) as CompanyInfo),
  unlink: async () => emit('update:modelValue', null),
};
</script>

<template>
  <CompanyCard :company="modelValue ?? null" :source="source" />
</template>
