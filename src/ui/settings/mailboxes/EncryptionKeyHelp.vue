<script setup lang="ts">
/** Without an encryption key, no mailbox password can be stored: how to create it, once and for all */
import { tr } from '../../../shared/i18n';
import CopyLine from '../shared/CopyLine.vue';
import { WHERE_KEYS_GO } from '../shared/server-keys';
</script>

<template>
  <section class="card stack">
    <h2 class="section-title">{{ tr('The key that protects the passwords is missing') }}</h2>
    <p>{{ tr('Create it just once, in a terminal:') }}</p>
    <CopyLine text="openssl rand -hex 32" />
    <p>{{ tr('Then give it to the server under this name:') }}</p>
    <CopyLine text="MAILBOX_ENCRYPTION_KEY=" />
    <p class="muted">
      {{ WHERE_KEYS_GO }}
      {{ tr('Keep it: if it changes, you’ll have to type each mailbox’s password again.') }}
    </p>
  </section>
</template>

<style scoped>
.section-title {
  margin: 0;
}
</style>
