<script setup lang="ts">
/**
 * Connexion, montée seule par main.ts tant qu'il n'y a pas de session. En local et sans aucun compte, elle
 * crée le premier administrateur. Le combiné du logo répond : il sonne pendant l'essai et se décroche quand ça passe.
 */
import { onMounted, reactive, ref } from 'vue';

import { api, ApiError } from '../api';
import BrandWord from '../brand/BrandWord.vue';
import cord from '../brand/guide/assets/cord.webp';
import LocaleSwitch from '../components/LocaleSwitch.vue';
import UiField from '../components/UiField.vue';
import { TOUCH_QUERY } from '../viewport';
import { tr } from '../../shared/i18n';

const props = defineProps<{ setupAllowed: boolean }>();

const form = reactive({ name: '', email: '', password: '', confirm: '' });
const call = ref<'rest' | 'ringing' | 'up'>('rest');
const visible = ref(false);
const error = ref<string | null>(null);
const fields = ref<HTMLFormElement | null>(null);

/** Sauf au doigt : le clavier s'ouvrirait par-dessus la page */
function focusField(selector: string): void {
  if (window.matchMedia(TOUCH_QUERY).matches) return;
  fields.value?.querySelector<HTMLInputElement>(selector)?.focus();
}

onMounted(() => focusField('input'));

async function submit(): Promise<void> {
  error.value = null;
  if (props.setupAllowed && form.password !== form.confirm) {
    error.value = tr('Les deux mots de passe ne correspondent pas.');
    focusField('[name=confirm]');
    return;
  }
  call.value = 'ringing';
  try {
    if (props.setupAllowed)
      await api.post('/auth/setup', {
        name: form.name,
        email: form.email,
        password: form.password,
      });
    else await api.post('/auth/login', { email: form.email, password: form.password });
    call.value = 'up';
    // L'application se charge avec la session ; l'adresse demandée est gardée
    window.setTimeout(() => window.location.reload(), 260);
  } catch (e) {
    call.value = 'rest';
    error.value =
      e instanceof ApiError ? e.message : tr('Le serveur ne répond pas. Réessaie dans un instant.');
    // Seul un mot de passe refusé est à retaper : après une coupure ou trop d'essais, il reste là
    if (e instanceof ApiError && e.status === 401) form.password = '';
    focusField('[name=password]');
  }
}
</script>

<template>
  <main class="login">
    <div class="col">
      <div class="word"><BrandWord :up="call === 'up'" :ringing="call === 'ringing'" /></div>

      <form ref="fields" @submit.prevent="submit">
        <header>
          <h1>{{ setupAllowed ? tr('Créer le premier compte') : tr('Qui est à l’appareil ?') }}</h1>
          <p class="text-2">
            {{
              setupAllowed
                ? tr(
                    'Il sera administrateur : il pourra créer ceux des autres. Les clients déjà là lui seront attribués.',
                  )
                : tr('Connecte-toi pour retrouver tes clients.')
            }}
          </p>
        </header>

        <UiField v-if="setupAllowed" :label="tr('Nom')">
          <input v-model="form.name" name="name" autocomplete="name" required maxlength="120" />
        </UiField>
        <UiField :label="tr('E-mail')">
          <input
            v-model="form.email"
            name="email"
            type="email"
            autocomplete="username"
            required
            maxlength="254"
          />
        </UiField>
        <UiField
          :label="tr('Mot de passe')"
          :hint="setupAllowed ? tr('12 caractères au moins') : undefined"
          group
        >
          <div class="secret">
            <input
              v-model="form.password"
              name="password"
              :type="visible ? 'text' : 'password'"
              :autocomplete="setupAllowed ? 'new-password' : 'current-password'"
              :aria-label="tr('Mot de passe')"
              required
              :minlength="setupAllowed ? 12 : undefined"
              maxlength="200"
            />
            <button
              type="button"
              :aria-label="visible ? tr('Cacher le mot de passe') : tr('Voir le mot de passe')"
              @click="visible = !visible"
            >
              {{ visible ? tr('Cacher') : tr('Voir') }}
            </button>
          </div>
        </UiField>
        <UiField v-if="setupAllowed" :label="tr('Confirmer le mot de passe')">
          <input
            v-model="form.confirm"
            name="confirm"
            :type="visible ? 'text' : 'password'"
            autocomplete="new-password"
            required
            maxlength="200"
          />
        </UiField>

        <p v-if="error" class="notice danger" role="alert">{{ error }}</p>

        <button class="btn primary lg" type="submit" :disabled="call !== 'rest'">
          {{
            call !== 'rest'
              ? tr('Un instant…')
              : setupAllowed
                ? tr('Créer le compte')
                : tr('Se connecter')
          }}
        </button>
      </form>

      <LocaleSwitch />
    </div>

    <!-- Le fil part du formulaire : à droite sur ordinateur, au-dessus sur téléphone -->
    <div class="line">
      <p>{{ tr('Au bout du fil, un client.') }}</p>
      <img :src="cord" alt="" width="1536" height="1024" />
    </div>
  </main>
</template>

<style scoped>
.login {
  display: grid;
  grid-template-columns: minmax(420px, 1fr) 1.25fr;
  height: 100%;
}

.col {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  min-height: 0;
  padding: 40px clamp(28px, 5vw, 80px);
  overflow-y: auto;
}

.word {
  flex: none;
  width: 150px;
}

form {
  display: flex;
  flex-direction: column;
  gap: var(--s4);
  width: 100%;
  max-width: 380px;
  margin: auto 0;
  padding: var(--s8) 0;
}

header {
  margin-bottom: var(--s2);
}

h1 {
  margin-bottom: 6px;
}

.secret {
  position: relative;
}

.secret input {
  padding-right: 80px;
}

.secret button {
  position: absolute;
  top: 0;
  right: 0;
  height: 100%;
  padding: 0 14px;
  border: 0;
  border-radius: var(--r);
  background: none;
  color: var(--muted);
  font: inherit;
  font-size: var(--fs-14);
  font-weight: 550;
  cursor: pointer;
}

.secret button:hover {
  color: var(--text);
}

.btn {
  margin-top: var(--s2);
}

.line {
  position: relative;
  overflow: hidden;
  background: var(--call);
  color: var(--on-call);
}

.line p {
  position: absolute;
  z-index: 1;
  top: 34px;
  left: 40px;
  max-width: 11ch;
  font-size: clamp(34px, 4.2vw, 64px);
  font-weight: 600;
  line-height: 1.04;
  letter-spacing: -0.04em;
}

/* Le combiné reste entier, le fil touche toujours le bord gauche */
.line img {
  position: absolute;
  bottom: 0;
  left: 0;
  width: auto;
  max-width: none;
  height: 78%;
  object-fit: cover;
  object-position: 100% 100%;
}

@media (max-width: 860px) {
  .login {
    display: flex;
    flex-direction: column;
    overflow-y: auto;
  }

  .col {
    flex: 1 0 auto;
    padding: 26px 22px calc(26px + env(safe-area-inset-bottom));
    overflow: visible;
  }

  form {
    max-width: none;
    margin: 0;
    padding: 26px 0;
  }

  .btn {
    width: 100%;
  }

  .line {
    flex: none;
    order: -1;
    height: 25vh;
    min-height: 150px;
  }

  .line p {
    display: none;
  }

  .line img {
    right: 0;
    left: auto;
    height: 128%;
  }
}
</style>
