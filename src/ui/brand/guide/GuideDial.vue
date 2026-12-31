<script setup lang="ts">
/**
 * Le sommaire est un clavier de téléphone : une touche par partie, avec sa tonalité. Les chiffres du clavier marchent
 * aussi. À côté, de quoi revenir à l'application : la charte prend tout l'écran.
 */
import { inject, onMounted, onUnmounted, ref } from 'vue';

import { tr } from '../../../shared/i18n';
import Icon from '../../components/Icon.vue';
import { scrollMotion } from '../../scroll';
import { SCROLLER } from './scroller';
import { tone } from './sound';

const props = defineProps<{ parts: { id: string; name: string }[] }>();

const scroller = inject(SCROLLER)!;
const open = ref(false);
const lit = ref('');
let off = 0;

function press(key: string): void {
  const part = document.getElementById(props.parts[Number(key) - 1]?.id ?? '');
  if (!part || !scroller.value) return;
  tone(key);
  lit.value = key;
  window.clearTimeout(off);
  off = window.setTimeout(() => {
    lit.value = '';
    open.value = false;
  }, 260);
  const margin = parseFloat(getComputedStyle(part).scrollMarginTop) || 0;
  scroller.value.scrollTo({ top: part.offsetTop - margin, behavior: scrollMotion() });
  // La lecture et la touche Tab reprennent à cette partie, pas dans le sommaire qui se ferme
  part.tabIndex = -1;
  part.focus({ preventScroll: true });
}

const toggle = ref<HTMLElement>();
function onKey(event: KeyboardEvent): void {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if ((event.target as HTMLElement).closest?.('input, textarea')) return;
  if (event.key === 'Escape' && open.value) {
    open.value = false;
    toggle.value?.focus();
  }
  if (/^[1-9]$/.test(event.key)) press(event.key);
}

const root = ref<HTMLElement>();
function onPointer(event: PointerEvent): void {
  if (!root.value?.contains(event.target as Node)) open.value = false;
}
onMounted(() => {
  window.addEventListener('keydown', onKey);
  window.addEventListener('pointerdown', onPointer);
});
onUnmounted(() => {
  window.clearTimeout(off);
  window.removeEventListener('keydown', onKey);
  window.removeEventListener('pointerdown', onPointer);
});
</script>

<template>
  <nav ref="root" class="dial" :aria-label="tr('Sommaire')">
    <RouterLink to="/clients" class="leave">{{ tr('Retour à l’appli') }}</RouterLink>
    <button
      ref="toggle"
      type="button"
      class="toggle"
      :aria-expanded="open"
      :aria-label="tr('Sommaire')"
      @click="open = !open"
    >
      <Icon v-if="open" name="x" :size="22" />
      <svg v-else width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
        <g fill="currentColor">
          <template v-for="y in 3" :key="y">
            <circle v-for="x in 3" :key="x" :cx="x * 7 - 3" :cy="y * 7 - 3" r="2.3" />
          </template>
        </g>
      </svg>
    </button>
    <Transition name="dial">
      <ol v-if="open">
        <li v-for="(part, i) in parts" :key="part.id">
          <button
            type="button"
            :class="{ lit: lit === String(i + 1) }"
            @click="press(String(i + 1))"
          >
            <b>{{ i + 1 }}</b><span>{{ part.name }}</span>
          </button>
        </li>
      </ol>
    </Transition>
  </nav>
</template>

<style scoped>
.dial {
  --key: min(84px, 24vw);
  position: fixed;
  z-index: 30;
  top: 20px;
  right: 20px;
  display: flex;
  align-items: center;
  gap: 8px;
}

.leave {
  display: inline-flex;
  align-items: center;
  height: 52px;
  padding: 0 22px;
  border-radius: 26px;
  background: var(--surface);
  box-shadow: 0 0 0 1px rgb(18 36 26 / 8%);
  font-size: var(--fs-16);
  font-weight: 550;
  transition: background-color var(--t-fast) var(--ease);
}

.leave:hover {
  background: var(--sunken);
}

.toggle {
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: var(--primary);
  color: var(--on-primary);
  cursor: pointer;
  transition: transform var(--t-mid) var(--ease);
}

.toggle:hover {
  transform: scale(1.06);
}

ol {
  position: absolute;
  top: 64px;
  right: 0;
  display: grid;
  grid-template-columns: repeat(3, var(--key));
  gap: 12px;
  margin: 0;
  padding: 20px;
  border-radius: 38px;
  background: var(--surface);
  box-shadow:
    0 0 0 1px rgb(18 36 26 / 7%),
    0 26px 70px rgb(10 51 20 / 30%);
  list-style: none;
  transform-origin: calc(100% - 26px) -30px;
}

li button {
  display: grid;
  place-content: center;
  justify-items: center;
  width: var(--key);
  height: var(--key);
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: var(--sunken);
  color: var(--text);
  font: inherit;
  cursor: pointer;
  transition: background-color 0.12s;
}

li button:hover {
  background: var(--raised);
}

li .lit,
li .lit:hover {
  background: var(--call);
}

b {
  font-size: var(--fs-title);
  font-weight: 600;
  line-height: 1.05;
}

span {
  color: var(--muted);
  font-size: var(--fs-12);
  font-weight: 500;
  line-height: 1.3;
}

.lit span {
  color: var(--on-call);
}

.dial-enter-active {
  transition:
    transform 0.32s cubic-bezier(0.2, 1.15, 0.35, 1),
    opacity 0.14s;
}

.dial-leave-active {
  transition:
    transform 0.16s ease-in,
    opacity 0.14s;
}

.dial-enter-from,
.dial-leave-to {
  opacity: 0;
  transform: scale(0.7);
}

@media (max-width: 860px) {
  .dial {
    top: calc(14px + env(safe-area-inset-top));
    right: 14px;
  }

  .leave,
  .toggle {
    height: 46px;
  }

  .leave {
    padding: 0 18px;
    font-size: var(--fs-15);
  }

  .toggle {
    width: 46px;
  }

  ol {
    top: 56px;
  }
}
</style>
