<script setup lang="ts">
/** My account, open to all. Only an administrator changes a name; the e-mail cannot be changed anywhere. */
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
  if (!name) throw new Error(tr('Enter a name.'));
  const account = await api.patch<AccountView>(`/accounts/${me.value.id}`, { name });
  me.value = { ...me.value, name: account.name };
}
</script>

<template>
  <SectionPage :title="tr('My account')">
    <div v-if="me" class="cells">
      <InputCell
        v-if="isAdmin"
        :label="tr('Name')"
        :value="me.name"
        inputmode="text"
        :maxlength="120"
        wide
        :save="rename"
      />
      <div v-else class="cell">
        <div class="label">
          {{ tr('Name') }}<small>{{ tr('An administrator can change it.') }}</small>
        </div>
        <span class="value">{{ me.name }}</span>
      </div>
      <div class="cell">
        <div class="label">
          {{ tr('Email') }}<small>{{ tr('This is what you log in with.') }}</small>
        </div>
        <span class="value">{{ me.email }}</span>
      </div>
      <div class="cell">
        <div class="label">{{ tr('Password') }}</div>
        <button type="button" class="btn" @click="changingPassword = true">
          {{ tr('Change') }}
        </button>
      </div>
      <div class="cell">
        <div class="label">
          {{ tr('Language') }}<small>{{ tr('On this device.') }}</small>
        </div>
        <LocaleSwitch />
      </div>
    </div>

    <div class="cells leave">
      <button type="button" class="cell" @click="logout">
        <span class="label">{{ tr('Log out') }}</span>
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
