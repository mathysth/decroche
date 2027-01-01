<script setup lang="ts">
/** Team: who works here, with which rights. Deactivating an account keeps its clients and can be undone. */
import { computed, ref } from 'vue';

import type { AccountPasswordResult, AccountView, UserRole } from '../../../shared/accounts';
import { tr } from '../../../shared/i18n';
import { api } from '../../api';
import Icon from '../../components/Icon.vue';
import { confirmAction, toast } from '../../feedback';
import { plural } from '../../format';
import SectionPage from '../../layout/SectionPage.vue';
import { loadAccountOptions, me } from '../../session';
import PasswordDialog from '../profile/PasswordDialog.vue';
import { useAction } from '../shared/action';
import { clientsWhere } from '../shared/clients';
import { useLoad } from '../shared/load';
import LoadState from '../shared/LoadState.vue';
import AddPersonDialog from './AddPersonDialog.vue';
import PasswordOnceDialog from './PasswordOnceDialog.vue';
import PersonRow from './PersonRow.vue';
import ResetPasswordDialog from './ResetPasswordDialog.vue';

const { data: people, error, load } = useLoad(() => api.get<AccountView[]>('/accounts'));
const { run } = useAction();

const active = computed(() => people.value?.filter((person) => person.active) ?? []);
const inactive = computed(() => people.value?.filter((person) => !person.active) ?? []);
const isMe = (person: AccountView) => person.id === me.value?.id;
/** The server refuses to demote or deactivate them: better to say so beforehand */
const isLastAdmin = (person: AccountView) =>
  person.role === 'admin' && active.value.filter(({ role }) => role === 'admin').length === 1;

const adding = ref(false);
/** Your own: your session is kept, whereas a password given by an administrator closes them all */
const changingMine = ref(false);
const resetting = ref<AccountView | null>(null);
/** Password created by the server, to give to the person */
const created = ref<{ person: AccountView; password: string } | null>(null);

function keep(person: AccountView): void {
  const others = people.value ?? [];
  people.value = others.some(({ id }) => id === person.id)
    ? others.map((other) => (other.id === person.id ? person : other))
    : [...others, person];
  // “Assigned to”, in Clients, offers the same people
  void loadAccountOptions().catch(() => undefined);
}

async function change(
  person: AccountView,
  fields: Partial<Pick<AccountView, 'name' | 'role' | 'active'>>,
): Promise<boolean> {
  const updated = await run('change', () =>
    api.patch<AccountView>(`/accounts/${person.id}`, fields),
  );
  if (updated) keep(updated);
  return !!updated;
}

async function rename(person: AccountView, name: string): Promise<void> {
  if (!name) return toast(tr('Enter a name.'), 'danger');
  if (!(await change(person, { name }))) return;
  if (isMe(person)) me.value = { ...me.value!, name };
  toast(tr('Noted'));
}

async function setRole(person: AccountView, role: UserRole): Promise<void> {
  if (isMe(person)) {
    const ok = await confirmAction({
      title: tr('Stop being an administrator?'),
      message: tr(
        'You’ll lose access to the settings straight away. Another administrator can give it back to you.',
      ),
      confirmLabel: tr('Become a salesperson'),
      danger: true,
    });
    if (ok && (await change(person, { role }))) window.location.assign('/clients');
  } else if (await change(person, { role })) toast(tr('Noted'));
}

async function deactivate(person: AccountView): Promise<void> {
  if (isMe(person)) {
    const ok = await confirmAction({
      title: tr('Deactivate your own account?'),
      message: tr(
        'You’ll be logged out straight away. Another administrator can reactivate your account.',
      ),
      confirmLabel: tr('Deactivate my account'),
      danger: true,
    });
    if (ok && (await change(person, { active: false }))) window.location.assign('/');
    return;
  }
  if (!(await change(person, { active: false }))) return;
  toast(tr('{name}’s account deactivated', { name: person.name }), 'ok', undefined, {
    label: tr('Cancel'),
    run: () => void change(person, { active: true }),
  });
}

async function reactivate(person: AccountView): Promise<void> {
  if (await change(person, { active: true }))
    toast(tr('{name}’s account reactivated', { name: person.name }));
}

function changePassword(person: AccountView): void {
  if (isMe(person)) changingMine.value = true;
  else resetting.value = person;
}

function onAdded({ account, generatedPassword }: AccountPasswordResult): void {
  adding.value = false;
  keep(account);
  if (generatedPassword) created.value = { person: account, password: generatedPassword };
  else toast(tr('{name} can now log in', { name: account.name }));
}

function onReset({ account, generatedPassword }: AccountPasswordResult): void {
  resetting.value = null;
  keep(account);
  if (generatedPassword) created.value = { person: account, password: generatedPassword };
  else toast(tr('Password changed'));
}
</script>

<template>
  <SectionPage
    :title="tr('Team')"
    :text="
      tr('An administrator sees everything. A salesperson sees their own clients and searches.')
    "
  >
    <template #actions>
      <button type="button" class="btn primary" @click="adding = true">
        <Icon name="plus" :size="18" />{{ tr('Add someone') }}
      </button>
    </template>

    <LoadState :ready="!!people" :error="error" @retry="load">
      <ul class="cells">
        <PersonRow
          v-for="person in active"
          :key="person.id"
          :person="person"
          :last-admin="isLastAdmin(person)"
          @rename="rename(person, $event)"
          @role="setRole(person, $event)"
          @password="changePassword(person)"
          @deactivate="deactivate(person)"
        />
      </ul>

      <template v-if="inactive.length">
        <h2 class="section-title">{{ tr('Deactivated accounts') }}</h2>
        <p class="muted off">
          {{
            tr(
              'They can’t log in any more. Their clients stay in their name and still get their automatic emails.',
            )
          }}
        </p>
        <ul class="cells">
          <li v-for="person in inactive" :key="person.id" class="cell">
            <div class="label">
              {{ person.name }}
              <small>{{ person.email }}</small>
              <small v-if="person.leadCount">
                <RouterLink
                  class="link clients"
                  :to="clientsWhere({ assignees: [String(person.id)] })"
                  >{{
                    tr('{clients} still in their name', {
                      clients: plural(person.leadCount, 'client'),
                    })
                  }}</RouterLink
                >
              </small>
            </div>
            <button type="button" class="btn" @click="reactivate(person)">
              {{ tr('Reactivate') }}
            </button>
          </li>
        </ul>
      </template>
    </LoadState>

    <AddPersonDialog v-if="adding" @added="onAdded" @close="adding = false" />
    <PasswordDialog v-if="changingMine" @close="changingMine = false" />
    <ResetPasswordDialog
      v-if="resetting"
      :person="resetting"
      @changed="onReset"
      @close="resetting = null"
    />
    <PasswordOnceDialog
      v-if="created"
      :person="created.person"
      :password="created.password"
      @close="created = null"
    />
  </SectionPage>
</template>

<style scoped>
.off {
  margin: calc(-1 * var(--s1)) 0 var(--s3);
}

@media (max-width: 860px) {
  .clients {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
  }
}
</style>
