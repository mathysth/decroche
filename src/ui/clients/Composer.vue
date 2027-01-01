<script setup lang="ts">
/**
 * Write to a client, or leave yourself a note, in the same place. The suggested text arrives here, ready to change; it
 * leaves from the mail app, then joins the thread.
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
import { emailTokens } from '../modules/registry';
import MailPreview from './MailPreview.vue';
import { notes, notesExcludedFromReview, useMail, type Written } from './mail';
import { AI_MAY_READ, dayInText, firstName } from './words';

const props = defineProps<{ mode: 'mail' | 'note' }>();
const emit = defineEmits<{
  /** It is sent, or noted */
  done: [what: 'mail' | 'note'];
}>();

const mail = useMail();
const { lead, busy, draft, kind, problem, wish, language, preparing, recipients } = mail;

/* ---- The note, kept until it is added ------------------ */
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

/* ---- The email ------------------------------------------------------------------------------------------------------ */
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

/** Opens a message, ready to reread and change */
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
/** Nothing written and focus is elsewhere: the area collapses. Otherwise the text is saved. */
function onLeave(event: FocusEvent): void {
  if (writesNote.value) return;
  const to = event.relatedTarget as Element | null;
  // A menu of the area opens elsewhere in the page: you are still writing
  if ((event.currentTarget as HTMLElement).contains(to) || to?.closest('.ui-pop')) return;
  if (!draft.value || busy.value || wish.value.trim() || addingAddress.value) return;
  if (draft.value.body.trim() || draft.value.kind !== mail.target.value) void mail.persist();
  else void mail.close();
}
onBeforeUnmount(() => {
  if (!writesNote.value) void mail.persist();
});
/** A button does not take focus from the text: Safari gives it to nobody, and the area would collapse */
function keepFocus(event: MouseEvent): void {
  if ((event.target as Element).closest('button:not([role="combobox"])')) event.preventDefault();
}

/* ---- Ask the AI for an email ------ */
const askField = ref<HTMLTextAreaElement | null>(null);
/** `instruction`: what was typed, or one of the ready-made requests. They are in French for the AI, never displayed. */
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
/** The message in the sequence that can be written now; none when it is over or goes out on its own */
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

/** What we plan to sell them first, then the rest of the catalog */
const planned = computed(() =>
  activeProducts.value.filter(({ id }) => lead.value.salesPlan?.productIds.includes(id)),
);
const pitches = computed<MenuItem[]>(() =>
  [...planned.value, ...activeProducts.value.filter((item) => !planned.value.includes(item))].map(
    (product) => ({
      key: String(product.id),
      label: product.name,
      hint: planned.value.includes(product) ? tr('Planned for them') : undefined,
    }),
  ),
);
function pitch(key: string): void {
  const product = activeProducts.value.find(({ id }) => String(id) === key);
  if (product) void ask(`Write an email to sell them this product: ${product.name}.`);
}
const wasWritten = computed(() =>
  lead.value.events.some(({ kind: event }) => event === 'email_sent' || event === 'message_sent'),
);

/** To write a text about them, their website must have been read */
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

/* ---- Which message --- */
function stateOf(step: EmailKind): string {
  const text = mail.textOf(step);
  if (text?.sentAt) return tr('Sent {day}', { day: dayInText(text.sentAt) });
  return text ? tr('Ready') : tr('To write');
}
const JOURNEY_HINTS: Record<Journey, string> = {
  call_first: tr('The email follows the call'),
  email_requested: tr('The text reminds them of it'),
  email_first: tr('The text introduces you'),
  form_first: tr('The text is pasted on their website'),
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
    label: tr('Your own message'),
    hint: tr('A reply, an extra word'),
    on: isFree.value,
  },
  ...(lead.value.record && EMAIL_KINDS.filter((step) => !mail.textOf(step)).length > 1
    ? [
        {
          key: 'all',
          label: tr('Write all the missing ones'),
          icon: 'sparkles' as const,
          separated: true,
        },
      ]
    : []),
  // What they know about us decides what the first message says
  ...(lead.value.sequence.stage === 'not_started'
    ? JOURNEYS.map((journey, index) => ({
        key: journey,
        label: LEAD_JOURNEY_LABELS[journey],
        hint: JOURNEY_HINTS[journey],
        on: lead.value.journey === journey,
        ...(index ? {} : { separated: true, group: tr('Where you two stand') }),
      }))
    : []),
]);
const messageLabel = computed(() =>
  isFree.value ? tr('Your own message') : emailStepLabel(kind.value as EmailKind, lead.value),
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

/* ---- Another version --- */
const TONES: Record<EmailVariant, string> = {
  short: tr('Short and direct'),
  warm: tr('Warm'),
  benefit: tr('One benefit for them'),
};
const versions = computed<MenuItem[]>(() => [
  ...(Object.keys(TONES) as EmailVariant[]).map((variant) => ({
    key: variant,
    label: TONES[variant],
    on: !!draft.value && mail.textOf(draft.value.kind)?.variant === variant,
  })),
  { key: 'again', label: tr('Three new versions'), icon: 'refresh', separated: true },
]);
function pickVersion(key: string): void {
  if (key === 'again') void mail.suggest({ again: true });
  else void mail.suggest({ as: key as EmailVariant });
}

/* ---- To whom --- */
const address = ref('');
const addingAddress = ref(false);
const addressField = ref<HTMLInputElement | null>(null);
const toLabel = computed(() => {
  const [first = '', ...others] = recipients.value;
  return others.length
    ? tr('{first} and {count} {count:other|others}', { first, count: others.length })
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
        (index === 0 && emails.length > 1 ? tr('Main address') : undefined),
      on: !all && recipients.value.includes(email),
    })),
    ...(emails.length > 1 ? [{ key: 'all', label: tr('All their addresses'), on: all }] : []),
    { key: 'add', label: tr('Add an address'), icon: 'plus' as const, separated: true },
    { key: 'copy', label: tr('Copy the address'), icon: 'copy' as const },
  ];
});
async function pickAddress(key: string): Promise<void> {
  if (key === 'all') mail.writeTo(lead.value.emails);
  else if (key === 'copy') void copyText(recipients.value.join(', '), tr('Address copied'));
  else if (key === 'add') {
    addingAddress.value = true;
    await nextTick();
    addressField.value?.focus();
  } else mail.writeTo([key.slice('to:'.length)]);
}
/** Added to their record, and chosen for this message */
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

/* ---- Send ------- */
/** Chosen for this message, lit first */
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
    label: tr('Send, and call them back in 3 days'),
    icon: 'phone',
    disabled: !canSend.value || !lead.value.phoneToCall,
  },
  ...(!mail.automatic.value && !mail.viaForm.value && lead.value.sequence.stage === 'not_started'
    ? [
        {
          key: lead.value.automaticSending ? 'letGo' : 'connect',
          label: tr('Let Décroche send all four'),
          hint: lead.value.automaticSending
            ? tr('On the right dates. Everything stops if they reply.')
            : isAdmin.value
              ? tr('Connect a sending mailbox first')
              : tr('An admin has to connect a sending mailbox first'),
          icon: 'clock' as const,
          disabled: !lead.value.automaticSending && !isAdmin.value,
        },
      ]
    : []),
  // Sent from here: we know whether they are opened. From elsewhere, no.
  ...(mail.from.value
    ? [
        {
          key: 'elsewhere',
          label: tr('Open in my mail app'),
          hint: tr('You won’t know if they open it'),
          icon: 'external' as const,
          disabled: !canSend.value,
        },
      ]
    : []),
  {
    key: 'sent',
    label: tr('Already sent'),
    icon: 'check',
    disabled: !canSend.value,
    separated: true,
  },
  { key: 'preview', label: tr('See what they’ll get'), icon: 'eye' },
  ...emailTokens.value
    .filter(({ canAdd, words }) => canAdd(lead.value) && !body.value.includes(words))
    .map(({ words, menu }) => ({ key: words, ...menu })),
  ...(lead.value.sendFrom.length > 1 && mail.from.value
    ? lead.value.sendFrom.map((box, index) => ({
        key: `${FROM}${box.id}`,
        label: box.address,
        hint: box.displayName,
        on: mail.from.value?.id === box.id,
        ...(index ? {} : { separated: true, group: tr('Send from') }),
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

/* ---- Add the note --------------------------------------------------------------------------------------------------- */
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
  toast(tr('Note added'), 'ok', undefined, {
    label: tr('Cancel'),
    run: () => void mail.act('note', () => api.delete<LeadDetail>(`/leads/${id}/notes/${added}`)),
  });
  emit('done', 'note');
}

function submit(): void {
  if (writesNote.value) void addNote();
  else if (canSend.value && !draft.value?.out) void send();
}
/** Before the text editor, which would take ⌘ Enter for a line break */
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
const sendKeys = navigator.platform.startsWith('Mac') ? '⌘ ↵' : tr('Ctrl Enter');

defineExpose({ write, note });
</script>

<template>
  <form
    class="composer on-soft"
    :aria-label="writesNote ? tr('Notes') : tr('Write to {who}', { who })"
    @submit.prevent="submit"
    @keydown.capture="onKey"
    @focusout="onLeave"
    @mousedown="keepFocus"
  >
    <!-- Sent to the mail app, or copied for their form: a single question -->
    <div v-if="draft?.out && !writesNote" class="out" role="status">
      <p v-if="draft.out.how === 'mail'">
        <b>{{ tr('Send it from your email app, then confirm here.') }}</b>
      </p>
      <p v-else>
        <b>{{ tr('Message copied. Paste it into the form on their website.') }}</b>
      </p>
      <div class="row">
        <button type="button" class="btn primary" :disabled="busy !== null" @click="sent">
          {{ tr('It’s sent') }}
        </button>
        <a
          v-if="draft.out.formUrl"
          :href="draft.out.formUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="btn"
          ><Icon name="external" :size="16" />{{ tr('Open their website') }}</a
        >
        <button
          v-if="draft.out.how === 'form'"
          type="button"
          class="btn ghost"
          @click="copyText(draft.subject, tr('Subject copied'))"
        >
          {{ tr('Copy the subject') }}
        </button>
        <button type="button" class="btn ghost" @click="draft.out = null">
          {{ tr('Not yet') }}
        </button>
      </div>
    </div>

    <template v-else>
      <template v-if="!writesNote">
        <div v-if="draft" class="to">
          <span v-if="mail.viaForm.value" class="muted">{{
            tr('Through the form on their website')
          }}</span>
          <template v-else-if="recipients.length">
            <span class="muted">{{ tr('To') }}</span>
            <span v-if="mail.locked.value" class="address ellipsis">{{ toLabel }}</span>
            <UiMenu
              v-else
              :items="addresses"
              :aria-label="tr('Which address')"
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
          <span v-else class="muted">{{ tr('I don’t have their address') }}</span>
          <UiMenu
            :items="messages"
            :aria-label="tr('Which message')"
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
            :aria-label="tr('Fold away, the text is kept')"
            :title="tr('Fold away, the text is kept')"
            @click="mail.close()"
          >
            <Icon name="x" :size="17" />
          </button>
          <input
            v-model="draft.subject"
            type="text"
            class="subject"
            maxlength="300"
            :placeholder="tr('Subject')"
            :aria-label="tr('Subject')"
            :disabled="writing"
            @keydown.enter.exact.prevent="area?.focus()"
          />
        </div>

        <div v-if="writing" class="writing" role="status">
          <p>
            {{
              preparing
                ? tr('Writing the messages: {done} of {total}…', { ...preparing })
                : busy === 'ask'
                  ? tr('Writing your email…')
                  : tr('Writing three versions from their website…')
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
          :placeholder="tr('Write your message here')"
          :aria-label="tr('Email')"
          @focus="onFocus"
        ></textarea>

        <!-- Only one remark at a time, with a way to fix it -->
        <template v-if="draft && !writing">
          <div v-if="problem === 'address' || addingAddress" class="help">
            <input
              ref="addressField"
              v-model="address"
              type="email"
              autocomplete="off"
              :placeholder="tr('Their email address')"
              :aria-label="tr('Their email address')"
              @keydown.enter.prevent="saveAddress"
              @keydown.esc="addingAddress = false"
            />
            <button
              type="button"
              class="btn sm"
              :disabled="!address.trim() || busy !== null"
              @click="saveAddress"
            >
              {{ tr('Add') }}
            </button>
          </div>
          <p v-else-if="problem" class="help">
            <span>{{ problem.text }}</span>
            <RouterLink v-if="problem.link" :to="problem.link.to" class="link">{{
              problem.link.label
            }}</RouterLink>
            <button type="button" class="link" @click="mail.removeLinks">
              {{ tr('Remove the link') }}
            </button>
          </p>
          <p v-else-if="mail.stale.value" class="help">
            <span>{{ mail.stale.value }}</span>
          </p>
          <p v-else-if="mail.lostLink.value" class="help">
            <span>{{ mail.lostLink.value.text }}</span>
            <button type="button" class="link" @click="mail.addLink(mail.lostLink.value!.words)">
              {{ tr('Put it back') }}
            </button>
          </p>
        </template>
        <p v-if="asksRecord" class="help">
          <template v-if="readingSite">{{ tr('Reading their website, just a moment…') }}</template>
          <template v-else>
            <span>{{
              tr('To write a text that talks about them, I need to know them first.')
            }}</span>
            <button v-if="lead.website" type="button" class="link" @click="readSite">
              {{ tr('Read their website') }}
            </button>
            <RouterLink :to="`/clients/${lead.id}/record`" class="link">{{
              tr('Fill in their profile')
            }}</RouterLink>
          </template>
        </p>

        <!-- The AI: what you want to say, or a ready-made request -->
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
                  ? tr('Tell me what to write to {who}…', { who })
                  : tr('What should change? Shorter, mention the website…')
              "
              :aria-label="
                isEmpty ? tr('What the AI should write') : tr('What the AI should change')
              "
              @keydown="onAskKey"
            ></textarea>
            <UiSelect
              v-if="wish.trim()"
              v-model="language"
              variant="bare"
              size="sm"
              class="language"
              :options="[
                { value: '', label: tr('Their language') },
                { value: 'fr', label: tr('In French') },
                { value: 'en', label: tr('In English') },
              ]"
              :aria-label="tr('Language of the text')"
            />
            <button
              type="button"
              class="btn sm"
              :disabled="!wish.trim() || busy !== null"
              @click="ask(wish)"
            >
              {{ isEmpty ? tr('Write') : tr('Rewrite') }}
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
              {{ stepReady ? tr('Check the planned email') : tr('The planned email') }}
            </button>
            <button
              v-if="lead.replyAt"
              type="button"
              class="chip sm"
              :disabled="busy !== null"
              @click="ask('Reply to their last message.')"
            >
              {{ tr('Reply to them') }}
            </button>
            <button
              v-for="product in planned.slice(0, 2)"
              :key="product.id"
              type="button"
              class="chip sm"
              :disabled="busy !== null"
              @click="pitch(String(product.id))"
            >
              {{ tr('Sell: {product}', { product: product.name }) }}
            </button>
            <UiMenu
              v-if="pitches.length"
              :items="pitches"
              :aria-label="tr('Sell a product')"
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
                  {{ planned.length ? tr('Sell something else') : tr('Sell a product')
                  }}<Icon name="chevronDown" :size="14" />
                </button>
              </template>
            </UiMenu>
            <button
              v-if="wasWritten && !lead.replyAt"
              type="button"
              class="chip sm"
              :disabled="busy !== null"
              @click="ask('Follow up with them in a few words on the last email sent.')"
            >
              {{ tr('Follow up') }}
            </button>
            <button
              v-if="!draft"
              type="button"
              class="chip sm"
              @click="write(stepReady ? 'free' : undefined)"
            >
              {{ tr('Write it myself') }}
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
        :placeholder="tr('A note for you, they won’t see it')"
        class="note"
      />

      <UiCheckbox v-if="writesNote" v-model="includeNoteInAi" class="small" :label="AI_MAY_READ" />
      <UiCheckbox
        v-else-if="draft && !writing && !isEmpty && mail.from.value && !mail.locked.value"
        v-model="track"
        class="small track"
        :label="tr('Know if they open it')"
      />
      <div v-if="writesNote || (draft && !writing)" class="foot">
        <template v-if="!writesNote">
          <UiMenu
            v-if="!isFree && !isEmpty && lead.record"
            :items="versions"
            :aria-label="tr('Other version')"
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
                {{ tr('Other version') }}<Icon name="chevronDown" :size="15" />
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
            <Icon name="undo" :size="15" />{{ tr('Previous text') }}
          </button>
        </template>
        <span class="grow"></span>
        <button
          v-if="!writesNote && mail.locked.value"
          type="button"
          class="btn primary sm"
          @click="mail.close()"
        >
          {{ tr('Keep this text') }}
        </button>
        <template v-else>
          <button
            v-if="!writesNote && !isEmpty"
            type="button"
            class="ways tap"
            :aria-label="tr('Copy the email')"
            :title="tr('Copy the email')"
            :disabled="busy !== null"
            @click="mail.copyMail"
          >
            <Icon name="copy" :size="17" />
          </button>
          <UiMenu
            v-if="!writesNote && !isEmpty"
            :items="sendings"
            :aria-label="tr('Other ways to send')"
            align="end"
            @select="pickSending"
          >
            <template #trigger="{ open, toggle }">
              <button
                type="button"
                class="ways tap"
                aria-haspopup="menu"
                :aria-expanded="open"
                :aria-label="tr('Other ways to send')"
                :title="tr('Other ways to send')"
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
            {{ tr('Add note') }}
          </button>
          <button
            v-else
            class="btn primary sm"
            :disabled="!canSend"
            :title="
              mail.viaForm.value
                ? undefined
                : mail.from.value
                  ? tr('Goes out right away from {address} ({keys})', {
                      address: mail.from.value.address,
                      keys: sendKeys,
                    })
                  : tr('Opens your email app with everything filled in ({keys})', {
                      keys: sendKeys,
                    })
            "
          >
            {{
              mail.viaForm.value
                ? tr('Copy for their website')
                : busy === 'sent'
                  ? tr('Sending…')
                  : tr('Send')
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

/* The text is written right in the bubble, which alone carries the focus ring */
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

/* No address to choose: the sentence takes the space */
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

/* The root of a menu is not ours: `:deep` */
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

  /* The address first, in full; the message choice goes below */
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
