<script setup lang="ts">
/**
 * Écrire à un client, ou se laisser une note, au même endroit. Le texte proposé arrive ici, prêt à être changé ;
 * il part de la messagerie, puis rejoint le fil.
 */
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import { currentLocale, tr } from '../../shared/i18n';
import { contactNameOf } from '../../shared/contacts';
import { emailStepLabel, JOURNEYS, LEAD_JOURNEY_LABELS, type Journey } from '../../shared/outbox';
import {
  EMAIL_KINDS,
  type EmailKind,
  type EmailVariant,
  type LeadDetail,
} from '../../shared/types';
import { api } from '../api';
import Icon from '../components/Icon.vue';
import RichTextEditor from '../components/ui/RichTextEditor.vue';
import UiCheckbox from '../components/ui/UiCheckbox.vue';
import UiMenu, { type MenuItem } from '../components/ui/UiMenu.vue';
import UiSelect from '../components/ui/UiSelect.vue';
import { copyText, toast } from '../feedback';
import { leadName } from '../leads';
import { activeProducts } from '../products';
import { isAdmin } from '../session';
import { emailTokens, moduleHint } from '../modules/registry';
import MailPreview from './MailPreview.vue';
import { notes, notesExcludedFromReview, useMail, type Written } from './mail';
import { AI_MAY_READ, dayInText, firstName } from './words';

const props = defineProps<{ mode: 'mail' | 'note' }>();
const emit = defineEmits<{
  /** C'est envoyé, ou noté */
  done: [what: 'mail' | 'note'];
}>();

const mail = useMail();
const { lead, busy, draft, kind, problem, wish, language, preparing, recipients } = mail;

/* ---- La note, gardée tant qu'elle n'est pas ajoutée ---- */
const noteText = computed({
  get: () => notes.value[lead.value.id] ?? '',
  set: (text: string) => {
    if (text) notes.value[lead.value.id] = text;
    else delete notes.value[lead.value.id];
  },
});

const includeNoteInAi = computed({
  get: () => !notesExcludedFromReview.value[lead.value.id],
  set: (value: boolean) => {
    if (value) delete notesExcludedFromReview.value[lead.value.id];
    else notesExcludedFromReview.value[lead.value.id] = 'excluded';
  },
});
const writesNote = computed(() => props.mode === 'note');
const who = computed(() => firstName(lead.value) || leadName(lead.value));

/* ---- L'e-mail ------------------------------------------------------------------------------------------------------- */
const area = ref<HTMLTextAreaElement | null>(null);
const body = computed({
  get: () => draft.value?.body ?? '',
  set: (text: string) => ((draft.value ?? mail.open()).body = text),
});
const isFree = computed(() => kind.value === 'free');
const writing = computed(
  () => busy.value === 'suggest' || busy.value === 'ask' || !!preparing.value,
);
const isEmpty = computed(() => !body.value.trim());

async function grow(): Promise<void> {
  await nextTick();
  if (!area.value) return;
  area.value.style.height = 'auto';
  const most = Math.max(150, window.innerHeight * 0.36);
  area.value.style.height = `${Math.min(area.value.scrollHeight, most)}px`;
}
watch([body, writing, writesNote], () => void grow(), { immediate: true });

/** Ouvre un message, prêt à être relu et changé */
async function write(wanted?: Written): Promise<void> {
  if (wanted || !draft.value?.body.trim()) mail.reopen(wanted ?? draft.value?.kind);
  await nextTick();
  area.value?.focus({ preventScroll: true });
  area.value?.setSelectionRange(0, 0);
  if (area.value) area.value.scrollTop = 0;
}
function onFocus(): void {
  if (!draft.value) mail.open();
}
/** Rien d'écrit et on regarde ailleurs : la zone se replie. Sinon le texte s'enregistre. */
function onLeave(event: FocusEvent): void {
  if (writesNote.value) return;
  const to = event.relatedTarget as Element | null;
  // Un menu de la zone s'ouvre ailleurs dans la page : on est toujours en train d'écrire
  if ((event.currentTarget as HTMLElement).contains(to) || to?.closest('.ui-pop')) return;
  if (!draft.value || busy.value || wish.value.trim() || addingAddress.value) return;
  if (draft.value.body.trim() || draft.value.kind !== mail.target.value) void mail.persist();
  else void mail.close();
}
onBeforeUnmount(() => {
  if (!writesNote.value) void mail.persist();
});
/** Un bouton ne prend pas le focus au texte : Safari ne le donne à personne, et la zone se replierait */
function keepFocus(event: MouseEvent): void {
  if ((event.target as Element).closest('button:not([role="combobox"])')) event.preventDefault();
}

/* ---- Demander un e-mail à l'IA ---- */
const askField = ref<HTMLTextAreaElement | null>(null);
/** `instruction` : ce qu'on a tapé, ou une des demandes toutes prêtes. Elles sont en français pour l'IA, jamais affichées. */
async function ask(instruction: string): Promise<void> {
  if (busy.value) return;
  asksRecord.value = false;
  if (await mail.ask(instruction)) void grow();
}
function onAskKey(event: KeyboardEvent): void {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
  event.preventDefault();
  if (wish.value.trim()) void ask(wish.value);
}
/** Le message de la suite qu'on peut écrire maintenant ; aucun quand elle est finie ou part toute seule */
const nextStep = computed(() =>
  isFree.value && mail.target.value === 'free'
    ? null
    : ((isFree.value ? mail.target.value : kind.value) as EmailKind),
);
const stepReady = computed(() => {
  const text = nextStep.value && mail.textOf(nextStep.value);
  return !!text && !text.sentAt;
});
async function propose(): Promise<void> {
  const step = nextStep.value;
  if (!step) return;
  if (stepReady.value) return write(step);
  if (!lead.value.record) {
    asksRecord.value = true;
    return;
  }
  mail.open(step);
  if (await mail.suggest()) void write(step);
}

/** Ce qu'on compte lui vendre d'abord, puis le reste du catalogue */
const planned = computed(() =>
  activeProducts.value.filter(({ id }) => lead.value.salesPlan?.productIds.includes(id)),
);
const pitches = computed<MenuItem[]>(() =>
  [...planned.value, ...activeProducts.value.filter((item) => !planned.value.includes(item))].map(
    (product) => ({
      key: String(product.id),
      label: product.name,
      hint: planned.value.includes(product) ? tr('Prévu pour lui') : undefined,
    }),
  ),
);
function pitch(key: string): void {
  const product = activeProducts.value.find(({ id }) => String(id) === key);
  if (product) void ask(`Écris un e-mail pour lui vendre ce produit : ${product.name}.`);
}
const wasWritten = computed(() =>
  lead.value.events.some(({ kind: event }) => event === 'email_sent' || event === 'message_sent'),
);

/** Pour écrire un texte qui parle de lui, il faut avoir lu son site */
const asksRecord = ref(false);
const readingSite = computed(
  () => lead.value.jobState === 'queued' || lead.value.jobState === 'running',
);
function readSite(): void {
  void mail.act('collect', () =>
    api.post<LeadDetail>(`/leads/${lead.value.id}/collect`, { mode: 'collect' }),
  );
}
watch(
  () => lead.value.record,
  (record) => record && (asksRecord.value = false),
);

/* ---- Quel message ---- */
function stateOf(step: EmailKind): string {
  const text = mail.textOf(step);
  if (text?.sentAt) return tr('Envoyé {day}', { day: dayInText(text.sentAt) });
  return text ? tr('Prêt') : tr('À écrire');
}
const JOURNEY_HINTS: Record<Journey, string> = {
  call_first: tr('L’e-mail suit l’appel'),
  email_requested: tr('Le texte le lui rappelle'),
  email_first: tr('Le texte te présente'),
  form_first: tr('Le texte se colle sur son site'),
};
const messages = computed<MenuItem[]>(() => [
  ...EMAIL_KINDS.map((step) => ({
    key: step,
    label: emailStepLabel(step, lead.value),
    hint: stateOf(step),
    on: kind.value === step,
  })),
  {
    key: 'free',
    label: tr('Message libre'),
    hint: tr('Une réponse, un mot en plus'),
    on: isFree.value,
  },
  ...(lead.value.record && EMAIL_KINDS.filter((step) => !mail.textOf(step)).length > 1
    ? [
        {
          key: 'all',
          label: tr('Écrire tous ceux qui manquent'),
          icon: 'sparkles' as const,
          separated: true,
        },
      ]
    : []),
  // Ce qu'il sait de nous décide de ce que dit le premier message
  ...(lead.value.sequence.stage === 'not_started'
    ? JOURNEYS.map((journey, index) => ({
        key: journey,
        label: LEAD_JOURNEY_LABELS[journey],
        hint: JOURNEY_HINTS[journey],
        on: lead.value.journey === journey,
        ...(index ? {} : { separated: true, group: tr('Où vous en êtes') }),
      }))
    : []),
]);
const messageLabel = computed(() =>
  isFree.value ? tr('Message libre') : emailStepLabel(kind.value as EmailKind, lead.value),
);
async function writeAll(): Promise<void> {
  if (await mail.prepareAll()) void write();
}
function pickMessage(key: string): void {
  if (key === 'all') void writeAll();
  else if ((JOURNEYS as readonly string[]).includes(key))
    void mail.act('journey', () =>
      api.patch<LeadDetail>(`/leads/${lead.value.id}`, { journey: key }),
    );
  else void write(key as Written);
}

/* ---- Autre version ---- */
const TONES: Record<EmailVariant, string> = {
  short: tr('Courte et directe'),
  warm: tr('Chaleureuse'),
  benefit: tr('Un bénéfice pour lui'),
};
const versions = computed<MenuItem[]>(() => [
  ...(Object.keys(TONES) as EmailVariant[]).map((variant) => ({
    key: variant,
    label: TONES[variant],
    on: !!draft.value && mail.textOf(draft.value.kind)?.variant === variant,
  })),
  { key: 'again', label: tr('Trois nouvelles versions'), icon: 'refresh', separated: true },
]);
function pickVersion(key: string): void {
  if (key === 'again') void mail.suggest({ again: true });
  else void mail.suggest({ as: key as EmailVariant });
}

/* ---- À qui ---- */
const address = ref('');
const addingAddress = ref(false);
const addressField = ref<HTMLInputElement | null>(null);
const toLabel = computed(() => {
  const [first = '', ...others] = recipients.value;
  return others.length
    ? tr('{first} et {count} {count:autre|autres}', { first, count: others.length })
    : first;
});
const addresses = computed<MenuItem[]>(() => {
  const { emails } = lead.value;
  const all = emails.length > 1 && recipients.value.length === emails.length;
  return [
    ...emails.map((email, index) => ({
      key: `to:${email}`,
      label: email,
      hint:
        contactNameOf(lead.value, email) ??
        (index === 0 && emails.length > 1 ? tr('Adresse principale') : undefined),
      on: !all && recipients.value.includes(email),
    })),
    ...(emails.length > 1 ? [{ key: 'all', label: tr('Toutes ses adresses'), on: all }] : []),
    { key: 'add', label: tr('Ajouter une adresse'), icon: 'plus' as const, separated: true },
    { key: 'copy', label: tr('Copier l’adresse'), icon: 'copy' as const },
  ];
});
async function pickAddress(key: string): Promise<void> {
  if (key === 'all') mail.writeTo(lead.value.emails);
  else if (key === 'copy') void copyText(recipients.value.join(', '), tr('Adresse copiée'));
  else if (key === 'add') {
    addingAddress.value = true;
    await nextTick();
    addressField.value?.focus();
  } else mail.writeTo([key.slice('to:'.length)]);
}
/** Ajoutée à sa fiche, et choisie pour ce message */
async function saveAddress(): Promise<void> {
  const add = address.value.trim();
  if (!add) return;
  const before = lead.value.emails;
  const saved = await mail.act('address', () =>
    api.patch<LeadDetail>(`/leads/${lead.value.id}/emails`, { add }),
  );
  if (!saved) return;
  mail.writeTo(lead.value.emails.filter((email) => !before.includes(email)));
  address.value = '';
  addingAddress.value = false;
}

/* ---- Envoyer ---- */
/** Choisi pour ce message, allumé d'abord */
const track = computed({
  get: () => !draft.value?.untracked,
  set: (on: boolean) => {
    if (draft.value) draft.value.untracked = !on;
  },
});
const canSend = computed(
  () => !!draft.value?.body.trim() && !problem.value && !busy.value && !mail.locked.value,
);
const FROM = 'from:';
const sendings = computed<MenuItem[]>(() => [
  {
    key: 'callBack',
    label: tr('Envoyer, et le rappeler dans 3 jours'),
    icon: 'phone',
    disabled: !canSend.value || !lead.value.phoneToCall,
  },
  ...(!mail.automatic.value && !mail.viaForm.value && lead.value.sequence.stage === 'not_started'
    ? [
        {
          key: lead.value.automaticSending ? 'letGo' : 'connect',
          label: tr('Laisser Décroche envoyer les quatre'),
          hint: lead.value.automaticSending
            ? tr('Aux bonnes dates. Tout s’arrête s’il répond.')
            : isAdmin.value
              ? tr('Branche d’abord une boîte d’envoi')
              : tr('Un administrateur doit d’abord brancher une boîte d’envoi'),
          icon: 'clock' as const,
          disabled: !lead.value.automaticSending && !isAdmin.value,
        },
      ]
    : []),
  // Partis d'ici : on sait s'ils sont ouverts. D'ailleurs, non.
  ...(mail.from.value
    ? [
        {
          key: 'elsewhere',
          label: tr('Ouvrir dans ma messagerie'),
          hint: tr('Tu ne sauras pas s’il l’ouvre'),
          icon: 'external' as const,
          disabled: !canSend.value,
        },
      ]
    : []),
  {
    key: 'sent',
    label: tr('C’est déjà parti'),
    icon: 'check',
    disabled: !canSend.value,
    separated: true,
  },
  { key: 'preview', label: tr('Voir ce qu’il recevra'), icon: 'eye' },
  ...emailTokens.value
    .filter(({ canAdd, words }) => canAdd(lead.value) && !body.value.includes(words))
    .map(({ words, menu }) => ({ key: words, ...menu })),
  ...(lead.value.sendFrom.length > 1 && mail.from.value
    ? lead.value.sendFrom.map((box, index) => ({
        key: `${FROM}${box.id}`,
        label: box.address,
        hint: box.displayName,
        on: mail.from.value?.id === box.id,
        ...(index ? {} : { separated: true, group: tr('Envoyer depuis') }),
      }))
    : []),
]);
const router = useRouter();
const previewing = ref(false);
function pickSending(key: string): void {
  if (key === 'callBack') void send(true);
  else if (key === 'elsewhere') void mail.sendElsewhere();
  else if (key.startsWith(FROM)) mail.writeFrom(Number(key.slice(FROM.length)));
  else if (key === 'letGo') void mail.letGo();
  else if (key === 'connect') void router.push('/settings/mailboxes');
  else if (key === 'preview') previewing.value = true;
  else if (key === 'sent') void sent();
  else mail.addLink(key);
}
async function send(callBack = false): Promise<void> {
  if (await mail.send(callBack)) emit('done', 'mail');
}
async function sent(): Promise<void> {
  if (await mail.markSent()) emit('done', 'mail');
}

/* ---- Ajouter la note ------------------------------------------------------------------------------------------------ */
const editor = ref<InstanceType<typeof RichTextEditor> | null>(null);
async function note(): Promise<void> {
  await nextTick();
  editor.value?.focus();
}
async function addNote(): Promise<void> {
  const text = noteText.value.trim();
  if (!text || busy.value) return;
  const { id } = lead.value;
  const saved = await mail.act('note', () =>
    api.post<LeadDetail>(`/leads/${id}/notes`, { text, includeInAi: includeNoteInAi.value }),
  );
  if (!saved) return;
  noteText.value = '';
  includeNoteInAi.value = true;
  const added = Math.max(
    ...lead.value.events.filter((event) => event.kind === 'note').map((event) => event.id),
  );
  toast(tr('Note ajoutée'), 'ok', undefined, {
    label: tr('Annuler'),
    run: () => void mail.act('note', () => api.delete<LeadDetail>(`/leads/${id}/notes/${added}`)),
  });
  emit('done', 'note');
}

function submit(): void {
  if (writesNote.value) void addNote();
  else if (canSend.value && !draft.value?.out) void send();
}
/** Avant l'éditeur de texte, qui prendrait ⌘ Entrée pour un retour à la ligne */
function onKey(event: KeyboardEvent): void {
  if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
    event.preventDefault();
    event.stopPropagation();
    if (event.target !== askField.value) submit();
    else if (wish.value.trim()) void ask(wish.value);
  } else if (event.key === 'Escape') {
    event.stopPropagation();
    (document.activeElement as HTMLElement | null)?.blur();
  }
}
const sendKeys = navigator.platform.startsWith('Mac') ? '⌘ ↵' : tr('Ctrl Entrée');

defineExpose({ write, note });
</script>

<template>
  <form
    class="composer on-soft"
    :aria-label="writesNote ? tr('Notes') : tr('Écrire à {who}', { who })"
    @submit.prevent="submit"
    @keydown.capture="onKey"
    @focusout="onLeave"
    @mousedown="keepFocus"
  >
    <!-- Parti dans la messagerie, ou copié pour son formulaire : une seule question -->
    <div v-if="draft?.out && !writesNote" class="out" role="status">
      <p v-if="draft.out.how === 'mail'">
        <b>{{ tr('Envoie depuis ta messagerie, puis confirme ici.') }}</b>
      </p>
      <p v-else>
        <b>{{ tr('Message copié. Colle-le dans le formulaire de son site.') }}</b>
      </p>
      <div class="row">
        <button type="button" class="btn primary" :disabled="busy !== null" @click="sent">
          {{ tr('C’est envoyé') }}
        </button>
        <a
          v-if="draft.out.formUrl"
          :href="draft.out.formUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="btn"
          ><Icon name="external" :size="16" />{{ tr('Ouvrir son site') }}</a
        >
        <button
          v-if="draft.out.how === 'form'"
          type="button"
          class="btn ghost"
          @click="copyText(draft.subject, tr('Objet copié'))"
        >
          {{ tr('Copier l’objet') }}
        </button>
        <button type="button" class="btn ghost" @click="draft.out = null">
          {{ tr('Pas encore') }}
        </button>
      </div>
    </div>

    <template v-else>
      <template v-if="!writesNote">
        <div v-if="draft" class="to">
          <span v-if="mail.viaForm.value" class="muted">{{
            tr('Par le formulaire de son site')
          }}</span>
          <template v-else-if="recipients.length">
            <span class="muted">{{ tr('À') }}</span>
            <span v-if="mail.locked.value" class="address ellipsis">{{ toLabel }}</span>
            <UiMenu
              v-else
              :items="addresses"
              :aria-label="tr('À quelle adresse')"
              class="whom"
              @select="pickAddress"
            >
              <template #trigger="{ open, toggle }">
                <button
                  type="button"
                  class="which strong tap"
                  aria-haspopup="menu"
                  :aria-expanded="open"
                  :title="recipients.join(', ')"
                  @click="toggle"
                >
                  <span class="ellipsis">{{ toLabel }}</span><Icon name="chevronDown" :size="15" />
                </button>
              </template>
            </UiMenu>
          </template>
          <span v-else class="muted">{{ tr('Je n’ai pas son adresse') }}</span>
          <UiMenu
            :items="messages"
            :aria-label="tr('Quel message')"
            class="what"
            align="end"
            @select="pickMessage"
          >
            <template #trigger="{ open, toggle }">
              <button
                type="button"
                class="which tap"
                aria-haspopup="menu"
                :aria-expanded="open"
                @click="toggle"
              >
                {{ messageLabel }}<Icon name="chevronDown" :size="15" />
              </button>
            </template>
          </UiMenu>
          <button
            type="button"
            class="fold tap"
            :aria-label="tr('Replier, le texte est gardé')"
            :title="tr('Replier, le texte est gardé')"
            @click="mail.close()"
          >
            <Icon name="x" :size="17" />
          </button>
          <input
            v-model="draft.subject"
            type="text"
            class="subject"
            maxlength="300"
            :placeholder="tr('Objet')"
            :aria-label="tr('Objet')"
            :disabled="writing"
            @keydown.enter.exact.prevent="area?.focus()"
          />
        </div>

        <div v-if="writing" class="writing" role="status">
          <p>
            {{
              preparing
                ? tr('J’écris les messages : {done} sur {total}…', { ...preparing })
                : busy === 'ask'
                  ? tr('J’écris ton e-mail…')
                  : tr('J’écris trois versions à partir de son site…')
            }}
          </p>
          <span
            v-for="width in [92, 78, 86, 40]"
            :key="width"
            class="skeleton"
            :style="{ width: `${width}%` }"
          ></span>
        </div>
        <textarea
          v-show="draft && !writing"
          ref="area"
          v-model="body"
          rows="1"
          :placeholder="tr('Écris ton message ici')"
          :aria-label="tr('E-mail')"
          @focus="onFocus"
        ></textarea>

        <!-- Une seule remarque à la fois, avec de quoi la régler -->
        <template v-if="draft && !writing">
          <div v-if="problem === 'address' || addingAddress" class="help">
            <input
              ref="addressField"
              v-model="address"
              type="email"
              autocomplete="off"
              :placeholder="tr('Son adresse e-mail')"
              :aria-label="tr('Son adresse e-mail')"
              @keydown.enter.prevent="saveAddress"
              @keydown.esc="addingAddress = false"
            />
            <button
              type="button"
              class="btn sm"
              :disabled="!address.trim() || busy !== null"
              @click="saveAddress"
            >
              {{ tr('Ajouter') }}
            </button>
          </div>
          <p v-else-if="problem" class="help">
            <span>{{ problem.text }}</span>
            <RouterLink v-if="problem.link" :to="problem.link.to" class="link">{{
              problem.link.label
            }}</RouterLink>
            <button type="button" class="link" @click="mail.removeLinks">
              {{ tr('Retirer le lien') }}
            </button>
          </p>
          <p v-else-if="mail.stale.value" class="help">
            <span>{{ mail.stale.value }}</span>
          </p>
          <p v-else-if="mail.lostLink.value" class="help">
            <span>{{ mail.lostLink.value.text }}</span>
            <button type="button" class="link" @click="mail.addLink(mail.lostLink.value!.words)">
              {{ tr('Le remettre') }}
            </button>
          </p>
        </template>
        <p v-if="asksRecord" class="help">
          <template v-if="readingSite">{{ tr('Je lis son site, encore un instant…') }}</template>
          <template v-else>
            <span>{{
              tr('Pour écrire un texte qui parle de lui, je dois d’abord le connaître.')
            }}</span>
            <button v-if="lead.website" type="button" class="link" @click="readSite">
              {{ tr('Lire son site') }}
            </button>
            <RouterLink :to="`/clients/${lead.id}/record`" class="link">{{
              tr('Remplir sa fiche')
            }}</RouterLink>
          </template>
        </p>

        <!-- L'IA : ce qu'on veut dire, ou une demande toute prête -->
        <div v-if="!writing" class="ask" :class="{ under: draft }">
          <div class="ask-row">
            <Icon name="sparkles" :size="18" />
            <textarea
              ref="askField"
              v-model="wish"
              rows="1"
              maxlength="2000"
              :placeholder="
                isEmpty
                  ? tr('Dis-moi quoi écrire à {who}…', { who })
                  : tr('Que changer ? Plus court, parle du site…')
              "
              :aria-label="isEmpty ? tr('Ce que l’IA doit écrire') : tr('Ce que l’IA doit changer')"
              @keydown="onAskKey"
            ></textarea>
            <UiSelect
              v-if="wish.trim()"
              v-model="language"
              variant="bare"
              size="sm"
              class="language"
              :options="[
                { value: '', label: tr('Sa langue') },
                { value: 'fr', label: tr('En français') },
                { value: 'en', label: tr('En anglais') },
              ]"
              :aria-label="tr('Langue du texte')"
            />
            <button
              type="button"
              class="btn sm"
              :disabled="!wish.trim() || busy !== null"
              @click="ask(wish)"
            >
              {{ isEmpty ? tr('Écrire') : tr('Réécrire') }}
            </button>
          </div>
          <div v-if="isEmpty" class="chips">
            <button
              v-if="nextStep"
              type="button"
              class="chip sm"
              :disabled="busy !== null"
              @click="propose"
            >
              {{ stepReady ? tr('Relire l’e-mail prévu') : tr('L’e-mail prévu') }}
            </button>
            <button
              v-if="lead.replyAt"
              type="button"
              class="chip sm"
              :disabled="busy !== null"
              @click="ask('Réponds à son dernier message.')"
            >
              {{ tr('Lui répondre') }}
            </button>
            <button
              v-for="product in planned.slice(0, 2)"
              :key="product.id"
              type="button"
              class="chip sm"
              :disabled="busy !== null"
              @click="pitch(String(product.id))"
            >
              {{ tr('Vendre : {product}', { product: product.name }) }}
            </button>
            <UiMenu
              v-if="pitches.length"
              :items="pitches"
              :aria-label="tr('Vendre un produit')"
              @select="pitch"
            >
              <template #trigger="{ open, toggle }">
                <button
                  type="button"
                  class="chip sm"
                  aria-haspopup="menu"
                  :aria-expanded="open"
                  :disabled="busy !== null"
                  @click="toggle"
                >
                  {{ planned.length ? tr('Vendre autre chose') : tr('Vendre un produit')
                  }}<Icon name="chevronDown" :size="14" />
                </button>
              </template>
            </UiMenu>
            <button
              v-if="wasWritten && !lead.replyAt"
              type="button"
              class="chip sm"
              :disabled="busy !== null"
              @click="ask('Relance-le en quelques mots sur le dernier e-mail envoyé.')"
            >
              {{ tr('Le relancer') }}
            </button>
            <button
              v-if="!draft"
              type="button"
              class="chip sm"
              @click="write(stepReady ? 'free' : undefined)"
            >
              {{ tr('L’écrire moi-même') }}
            </button>
          </div>
        </div>
      </template>

      <RichTextEditor
        v-else
        ref="editor"
        v-model="noteText"
        bare
        :rows="1"
        :maxlength="5000"
        :label="tr('Note')"
        :placeholder="tr('Une note pour toi, il ne la verra pas')"
        class="note"
      />

      <UiCheckbox
        v-if="writesNote"
        v-model="includeNoteInAi"
        class="small"
        :label="moduleHint('ai-note') ?? AI_MAY_READ"
      />
      <UiCheckbox
        v-else-if="draft && !writing && !isEmpty && mail.from.value && !mail.locked.value"
        v-model="track"
        class="small track"
        :label="tr('Savoir s’il l’ouvre')"
      />
      <div v-if="writesNote || (draft && !writing)" class="foot">
        <template v-if="!writesNote">
          <UiMenu
            v-if="!isFree && !isEmpty && lead.record"
            :items="versions"
            :aria-label="tr('Autre version')"
            @select="pickVersion"
          >
            <template #trigger="{ open, toggle }">
              <button
                type="button"
                class="suggest tap"
                aria-haspopup="menu"
                :aria-expanded="open"
                :disabled="busy !== null"
                @click="toggle"
              >
                {{ tr('Autre version') }}<Icon name="chevronDown" :size="15" />
              </button>
            </template>
          </UiMenu>
          <button
            v-if="draft?.before"
            type="button"
            class="suggest tap"
            :disabled="busy !== null"
            @click="mail.goBack"
          >
            <Icon name="undo" :size="15" />{{ tr('Texte d’avant') }}
          </button>
        </template>
        <span class="grow"></span>
        <button
          v-if="!writesNote && mail.locked.value"
          type="button"
          class="btn primary sm"
          @click="mail.close()"
        >
          {{ tr('Garder ce texte') }}
        </button>
        <template v-else>
          <button
            v-if="!writesNote && !isEmpty"
            type="button"
            class="ways tap"
            :aria-label="tr('Copier l’e-mail')"
            :title="tr('Copier l’e-mail')"
            :disabled="busy !== null"
            @click="mail.copyMail"
          >
            <Icon name="copy" :size="17" />
          </button>
          <UiMenu
            v-if="!writesNote && !isEmpty"
            :items="sendings"
            :aria-label="tr('Autres façons d’envoyer')"
            align="end"
            @select="pickSending"
          >
            <template #trigger="{ open, toggle }">
              <button
                type="button"
                class="ways tap"
                aria-haspopup="menu"
                :aria-expanded="open"
                :aria-label="tr('Autres façons d’envoyer')"
                :title="tr('Autres façons d’envoyer')"
                @click="toggle"
              >
                <Icon name="more" :size="18" />
              </button>
            </template>
          </UiMenu>
          <button
            v-if="writesNote"
            class="btn primary sm"
            :disabled="!noteText.trim() || busy !== null"
          >
            {{ tr('Ajouter la note') }}
          </button>
          <button
            v-else
            class="btn primary sm"
            :disabled="!canSend"
            :title="
              mail.viaForm.value
                ? undefined
                : mail.from.value
                  ? tr('Part tout de suite de {address} ({keys})', {
                      address: mail.from.value.address,
                      keys: sendKeys,
                    })
                  : tr('Ouvre ta messagerie, tout est rempli ({keys})', { keys: sendKeys })
            "
          >
            {{
              mail.viaForm.value
                ? tr('Copier pour son site')
                : busy === 'sent'
                  ? tr('Envoi…')
                  : tr('Envoyer')
            }}
          </button>
        </template>
      </div>
    </template>
    <MailPreview
      v-if="previewing && draft"
      :lead="lead"
      :to="recipients.join(', ')"
      :subject="draft.subject"
      :body="mail.received.value"
      :from="mail.from.value"
      :with-image="kind === 'email_after_call'"
      @close="previewing = false"
    />
  </form>
</template>

<style scoped>
.track {
  margin-top: 10px;
}

.composer {
  flex: none;
  width: calc(100% - 40px);
  max-width: 740px;
  margin: 0 auto 18px;
  padding: 14px 12px 10px 18px;
  border-radius: 24px;
  background: var(--sunken);
  transition: box-shadow var(--t-fast) var(--ease);
}

.composer:focus-within {
  box-shadow: inset 0 0 0 2px var(--text);
}

/* Le texte s'écrit à même la bulle, qui porte seule l'anneau de focus */
textarea,
.subject {
  padding: 0;
  border-radius: 0;
  background: none;
}

textarea:focus,
.subject:focus,
.composer .note.focused {
  outline: 0;
}

textarea {
  display: block;
  min-height: 24px;
  padding-right: 6px;
  line-height: 1.55;
  resize: none;
  scrollbar-width: thin;
}

.to {
  display: grid;
  grid-template:
    'label whom what fold' auto
    'subject subject subject subject' auto / auto minmax(0, 1fr) auto auto;
  gap: 4px 8px;
  align-items: center;
  margin: 0 0 10px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--line-on-soft);
}

/* Pas d'adresse à choisir : la phrase prend la place */
.to > .muted:not(:has(+ :is(.address, .whom))) {
  grid-column: label / whom;
}

.which,
.fold,
.suggest,
.ways {
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.address {
  max-width: 100%;
}

/* La racine d'un menu n'est pas à nous : `:deep` */
.to :deep(.whom) {
  grid-area: whom;
  min-width: 0;
  margin-left: -8px;
}

.which.strong {
  max-width: 100%;
  color: var(--text);
  font-size: var(--fs-15);
}

.which svg {
  flex: none;
}

.to :deep(.what) {
  grid-area: what;
}

.fold {
  grid-area: fold;
}

.which {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 30px;
  padding: 0 8px;
  border-radius: 15px;
  color: var(--text-2);
  font-size: var(--fs-14);
  white-space: nowrap;
}

.fold,
.ways {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  padding: 0;
  border-radius: 50%;
  color: var(--text-2);
}

.ways {
  width: 34px;
  height: 34px;
}

:is(.which, .fold, .suggest, .ways):is(:hover, [aria-expanded='true']) {
  background: var(--raised);
  color: var(--text);
}

.subject {
  grid-area: subject;
  height: 28px;
  font-weight: 600;
}

.writing {
  display: grid;
  gap: 11px;
  padding: 2px 6px 6px 0;
}

.writing p {
  color: var(--text-2);
}

.writing .skeleton {
  background: var(--line-on-soft);
}

.help {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 14px;
  margin: 10px 6px 2px 0;
  padding: 9px 14px;
  border-radius: var(--r);
  background: var(--surface);
  font-size: var(--fs-14);
}

.help input {
  flex: 1;
  width: auto;
  height: 34px;
  padding: 0;
  outline: 0;
}

.ask {
  display: grid;
  gap: 10px;
  margin: 0 6px 4px 0;
}

.ask.under {
  margin-top: 12px;
}

.ask-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 6px 5px 13px;
  border-radius: var(--r);
  background: var(--surface);
}

.ask-row > svg {
  flex: none;
  color: var(--text-2);
}

.ask-row textarea {
  flex: 1;
  min-width: 0;
  max-height: 120px;
  padding: 5px 0;
  field-sizing: content;
}

.ask-row .language {
  flex: none;
  width: auto;
}

.note {
  margin: -10px 0 -10px -14px;
}

.foot {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 8px 0 0 -8px;
}

.foot > .muted {
  padding-left: 8px;
}

.foot .segmented button {
  height: 28px;
  padding: 0 12px;
}

.suggest {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 34px;
  padding: 0 12px;
  border-radius: 17px;
  font-size: var(--fs-14);
  font-weight: 550;
  white-space: nowrap;
}

.suggest:disabled {
  opacity: 0.45;
  cursor: default;
}

.out {
  display: grid;
  gap: 12px;
  padding: 4px 6px 8px 0;
}

@media (max-width: 860px) {
  .composer {
    width: calc(100% - 20px);
    margin-bottom: calc(10px + env(safe-area-inset-bottom));
    padding: 12px 10px 8px 16px;
  }

  .foot .segmented button {
    height: 34px;
  }

  .suggest,
  .ways,
  .which,
  .fold {
    height: 38px;
  }

  .fold {
    width: 38px;
  }

  /* L'adresse d'abord, en entier ; le choix du message passe dessous */
  .to {
    grid-template:
      'label whom fold' auto
      'what what what' auto
      'subject subject subject' auto / auto minmax(0, 1fr) auto;
  }

  .to :deep(.what) {
    margin-left: -8px;
  }

  .out .btn {
    flex: 1 1 auto;
  }
}
</style>
