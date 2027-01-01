<script setup>
/** A row: a client, where and when, then what we say about them */
defineProps({ client: Object, facts: Array });
</script>

<template>
  <li>
    <div class="grow">
      <p class="who">
        <ClientLink :id="client.id" :name="client.name" class="name" />
        <span class="muted small">{{ facts?.filter(Boolean).join(', ') }}</span>
      </p>
      <slot />
    </div>
    <slot name="action" />
  </li>
</template>

<style scoped>
li {
  display: flex;
  align-items: center;
  gap: var(--s3);
  padding: 11px 0;
}

li + li {
  border-top: 1px solid var(--line-soft);
}

.grow {
  min-width: 0;
  overflow-wrap: anywhere;
}

.who {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 var(--s2);
}

.name {
  color: inherit;
  font-weight: 600;
}
</style>
