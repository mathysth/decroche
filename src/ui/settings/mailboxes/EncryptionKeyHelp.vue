<script setup lang="ts">
/** Without an encryption key, no mailbox password can be stored: how to create it, once and for all */
import { tr } from '../../../shared/i18n';
import CopyLine from '../shared/CopyLine.vue';
import { WHERE_KEYS_GO } from '../shared/server-keys';
</script>

<template>
  <section class="card stack">
    <h2 class="section-title">{{ tr('Il manque la clé qui protège les mots de passe') }}</h2>
    <p>{{ tr('Crée-la une seule fois, dans un terminal :') }}</p>
    <CopyLine text="openssl rand -hex 32" />
    <p>{{ tr('Puis donne-la au serveur sous ce nom :') }}</p>
    <CopyLine text="MAILBOX_ENCRYPTION_KEY=" />
    <p class="muted">
      {{ WHERE_KEYS_GO }}
      {{ tr('Garde-la : si elle change, il faudra retaper le mot de passe de chaque boîte.') }}
    </p>
  </section>
</template>

<style scoped>
.section-title {
  margin: 0;
}
</style>
