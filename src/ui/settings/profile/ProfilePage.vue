<script setup lang="ts">
/** Mon compte, ouvert à tous. Seul un administrateur change un nom ; l'e-mail, lui, ne se change nulle part. */
import { ref } from 'vue';

import type { AccountView } from '../../../shared/accounts';
import { tr } from '../../../shared/i18n';
import { api } from '../../api';
import Icon from '../../components/Icon.vue';
import LocaleSwitch from '../../components/LocaleSwitch.vue';
import SectionPage from '../../layout/SectionPage.vue';
import { isAdmin, logout, me } from '../../session';
import InputCell from '../shared/InputCell.vue';
import PasswordDialog from './PasswordDialog.vue';

const changingPassword = ref(false);

async function rename(name: string): Promise<void> {
  if (!me.value) return;
  if (!name) throw new Error(tr('Il faut un nom.'));
  const account = await api.patch<AccountView>(`/accounts/${me.value.id}`, { name });
  me.value = { ...me.value, name: account.name };
}
</script>

<template>
  <SectionPage :title="tr('Mon compte')">
    <div v-if="me" class="cells">
      <InputCell
        v-if="isAdmin"
        :label="tr('Nom')"
        :value="me.name"
        inputmode="text"
        :maxlength="120"
        wide
        :save="rename"
      />
      <div v-else class="cell">
        <div class="label">
          {{ tr('Nom') }}<small>{{ tr('Un administrateur peut le changer.') }}</small>
        </div>
        <span class="value">{{ me.name }}</span>
      </div>
      <div class="cell">
        <div class="label">
          {{ tr('E-mail') }}<small>{{ tr('Tu te connectes avec.') }}</small>
        </div>
        <span class="value">{{ me.email }}</span>
      </div>
      <div class="cell">
        <div class="label">{{ tr('Mot de passe') }}</div>
        <button type="button" class="btn" @click="changingPassword = true">
          {{ tr('Changer') }}
        </button>
      </div>
      <div class="cell">
        <div class="label">
          {{ tr('Langue') }}<small>{{ tr('Sur cet appareil.') }}</small>
        </div>
        <LocaleSwitch />
      </div>
    </div>

    <div class="cells leave">
      <button type="button" class="cell" @click="logout">
        <span class="label">{{ tr('Se déconnecter') }}</span>
        <Icon name="logOut" :size="18" />
      </button>
    </div>

    <PasswordDialog v-if="changingPassword" @close="changingPassword = false" />
  </SectionPage>
</template>

<style scoped>
.value {
  max-width: 60%;
  color: var(--text-2);
  text-align: right;
  overflow-wrap: anywhere;
}

.leave {
  margin-top: var(--s4);
}
</style>
