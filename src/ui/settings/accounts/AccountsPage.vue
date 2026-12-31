<script setup lang="ts">
/** Équipe : qui travaille ici, avec quels droits. Désactiver un compte lui garde ses clients et s'annule. */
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
/** Le serveur refuse de le rétrograder ou de le désactiver : autant le dire avant */
const isLastAdmin = (person: AccountView) =>
  person.role === 'admin' && active.value.filter(({ role }) => role === 'admin').length === 1;

const adding = ref(false);
/** Le sien : on garde sa session, alors qu'un mot de passe donné par un administrateur les ferme toutes */
const changingMine = ref(false);
const resetting = ref<AccountView | null>(null);
/** Mot de passe créé par le serveur, à donner à la personne */
const created = ref<{ person: AccountView; password: string } | null>(null);

function keep(person: AccountView): void {
  const others = people.value ?? [];
  people.value = others.some(({ id }) => id === person.id)
    ? others.map((other) => (other.id === person.id ? person : other))
    : [...others, person];
  // « Assigné à », dans Clients, propose les mêmes personnes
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
  if (!name) return toast(tr('Il faut un nom.'), 'danger');
  if (!(await change(person, { name }))) return;
  if (isMe(person)) me.value = { ...me.value!, name };
  toast(tr('C’est noté'));
}

async function setRole(person: AccountView, role: UserRole): Promise<void> {
  if (isMe(person)) {
    const ok = await confirmAction({
      title: tr('Ne plus être administrateur ?'),
      message: tr(
        'Tu perds les réglages tout de suite. Un autre administrateur pourra te les rendre.',
      ),
      confirmLabel: tr('Devenir commercial'),
      danger: true,
    });
    if (ok && (await change(person, { role }))) window.location.assign('/clients');
  } else if (await change(person, { role })) toast(tr('C’est noté'));
}

async function deactivate(person: AccountView): Promise<void> {
  if (isMe(person)) {
    const ok = await confirmAction({
      title: tr('Désactiver ton propre compte ?'),
      message: tr(
        'Ta session se ferme tout de suite. Un autre administrateur pourra le réactiver.',
      ),
      confirmLabel: tr('Désactiver mon compte'),
      danger: true,
    });
    if (ok && (await change(person, { active: false }))) window.location.assign('/');
    return;
  }
  if (!(await change(person, { active: false }))) return;
  toast(tr('Compte de {name} désactivé', { name: person.name }), 'ok', undefined, {
    label: tr('Annuler'),
    run: () => void change(person, { active: true }),
  });
}

async function reactivate(person: AccountView): Promise<void> {
  if (await change(person, { active: true }))
    toast(tr('Compte de {name} réactivé', { name: person.name }));
}

function changePassword(person: AccountView): void {
  if (isMe(person)) changingMine.value = true;
  else resetting.value = person;
}

function onAdded({ account, generatedPassword }: AccountPasswordResult): void {
  adding.value = false;
  keep(account);
  if (generatedPassword) created.value = { person: account, password: generatedPassword };
  else toast(tr('{name} peut se connecter', { name: account.name }));
}

function onReset({ account, generatedPassword }: AccountPasswordResult): void {
  resetting.value = null;
  keep(account);
  if (generatedPassword) created.value = { person: account, password: generatedPassword };
  else toast(tr('Mot de passe changé'));
}
</script>

<template>
  <SectionPage
    :title="tr('Équipe')"
    :text="tr('Un administrateur voit tout. Un commercial voit ses clients et ses recherches.')"
  >
    <template #actions>
      <button type="button" class="btn primary" @click="adding = true">
        <Icon name="plus" :size="18" />{{ tr('Ajouter quelqu’un') }}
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
        <h2 class="section-title">{{ tr('Comptes désactivés') }}</h2>
        <p class="muted off">
          {{
            tr(
              'Ils ne se connectent plus. Leurs clients restent à leur nom et reçoivent encore leurs e-mails automatiques.',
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
                    tr('{clients} encore à son nom', {
                      clients: plural(person.leadCount, 'client'),
                    })
                  }}</RouterLink
                >
              </small>
            </div>
            <button type="button" class="btn" @click="reactivate(person)">
              {{ tr('Réactiver') }}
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
