<script setup lang="ts">
/**
 * Messages courts, sous la liste : là où rien d'autre ne s'affiche. En haut de l'écran sur téléphone. Dans <body> : ils se
 * lisent et se cliquent même quand une fenêtre est ouverte (voir ui/modal.ts).
 */
import { tr } from '../../shared/i18n';
import { dismissToast, toasts } from '../feedback';
import Icon from './Icon.vue';
</script>

<template>
  <Teleport to="body">
    <div class="toasts" aria-live="polite">
      <TransitionGroup name="toast">
        <div v-for="item in toasts" :key="item.id" class="toast">
          <Icon v-if="item.tone === 'danger'" name="alert" :size="18" class="alert" />
          <span class="grow">{{ item.message }}</span>
          <button
            v-if="item.action && 'run' in item.action"
            type="button"
            class="action"
            @click="
              item.action.run();
              dismissToast(item.id);
            "
          >
            {{ item.action.label }}
          </button>
          <RouterLink
            v-else-if="item.action"
            :to="item.action.to"
            class="action"
            @click="dismissToast(item.id)"
            >{{ item.action.label }}</RouterLink
          >
          <button type="button" class="x" :aria-label="tr('Fermer')" @click="dismissToast(item.id)">
            <Icon name="x" :size="16" />
          </button>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<style scoped>
.toasts {
  position: fixed;
  z-index: 100;
  bottom: 20px;
  left: calc(var(--rail-w) + 16px);
  display: flex;
  flex-direction: column;
  gap: var(--s2);
  width: min(var(--side-w) - 32px, 100vw - 24px);
  pointer-events: none;
}

/* Le menu est ouvert à côté de la page */
body:has(.menu > .panel:not(.over)) .toasts {
  left: calc(var(--rail-w) + var(--panel-w) + 16px);
}

.toast {
  display: flex;
  align-items: center;
  gap: var(--s3);
  min-height: 50px;
  padding: 10px 8px 10px 18px;
  border-radius: 17px;
  background: var(--primary);
  color: var(--on-primary);
  line-height: 1.35;
  overflow-wrap: anywhere;
  box-shadow: var(--shadow-pop);
  pointer-events: auto;
}

.alert {
  flex: none;
  color: var(--danger-bright);
}

.action {
  display: inline-flex;
  flex: none;
  align-items: center;
  min-height: 32px;
  padding: 0 2px;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 3px;
  white-space: nowrap;
  cursor: pointer;
}

.x {
  display: grid;
  flex: none;
  place-items: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: none;
  color: inherit;
  opacity: 0.7;
  cursor: pointer;
}

.x:is(:hover, :focus-visible) {
  opacity: 1;
}

.toast :focus-visible {
  outline-color: var(--on-primary);
}

.toast-enter-active {
  transition:
    opacity 0.2s,
    transform 0.4s var(--ease);
}

.toast-leave-active {
  transition: opacity 0.18s;
}

.toast-enter-from {
  opacity: 0;
  transform: translateY(14px);
}

.toast-leave-to {
  opacity: 0;
}

@media (max-width: 860px) {
  .toasts {
    top: calc(10px + env(safe-area-inset-top));
    bottom: auto;
    left: 12px;
    width: calc(100vw - 24px);
  }

  .action {
    min-height: 44px;
    padding: 0 6px;
  }

  .x {
    width: 44px;
    height: 44px;
  }

  .toast-enter-from {
    transform: translateY(-14px);
  }
}
</style>
