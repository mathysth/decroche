<script setup lang="ts">
/** A series of e-mails under a heading: the first ones, then all in one click */
import type { OutgoingEmailView } from '../../../shared/outbox';
import { tr } from '../../../shared/i18n';
import { useFirst } from '../shared/first';
import EmailRow from './EmailRow.vue';

const props = defineProps<{
  title: string;
  emails: OutgoingEmailView[];
  from: boolean;
}>();

const { shown, more, all } = useFirst(() => props.emails, 5);
</script>

<template>
  <section>
    <h2 class="section-title">{{ title }}</h2>
    <ul class="cells">
      <EmailRow v-for="email in shown" :key="email.id" :email="email" :from="from">
        <slot :email="email"></slot>
      </EmailRow>
    </ul>
    <button v-if="more" type="button" class="btn more" @click="all = true">
      {{ tr('Tout afficher ({count})', { count: emails.length }) }}
    </button>
  </section>
</template>

<style scoped>
.more {
  margin-top: var(--s3);
}
</style>
