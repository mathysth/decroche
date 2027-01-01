/**
 * L'IA écrit un module : elle lit et change ses fichiers, regarde les vraies données, compile, corrige, puis dit ce qu'elle
 * a fait. Chaque appel compte dans le budget IA du mois ; une demande a son propre plafond (réglage `maxCost`).
 */
import type Anthropic from '@anthropic-ai/sdk';

import {
  anthropic,
  AppError,
  assertBudgetAvailable,
  ClaudeError,
  claudeWritingModel,
  moduleSettings,
  recordUsage,
  toClaudeError,
  z,
} from '../../../sdk/server.js';

import {
  isFilePath,
  type AppFiles,
  type AppQuestion,
  type BuildEvent,
  type TurnState,
} from '../shared/app.js';
import { draftCode, readDraft, writeDraft } from './apps.js';
import { callerOf } from './engine.js';
import { callApp } from './methods.js';
import { jsonStrings } from './json-strings.js';
import { errorsText, pastMessages, requestText, sameFiles, systemPrompt } from './prompt.js';
import { waitForPage } from './seen.js';
import { finishTurn, listTurns, startTurn } from './turns.js';

const MAX_REQUESTS = 40;
/** Une fois le plafond atteint, de quoi finir proprement ce qui est commencé */
const PURPOSE = 'builder';

const Path = z.string().refine(isFilePath, 'ce chemin n’est pas valable');
const INPUTS = {
  write_file: z.object({ path: Path, content: z.string() }),
  edit_file: z.object({ path: Path, old_text: z.string().min(1), new_text: z.string() }),
  read_file: z.object({ path: Path }),
  delete_file: z.object({ path: Path }),
  read_core: z.object({ method: z.string(), input: z.record(z.string(), z.unknown()).default({}) }),
  check: z.object({}),
  ask_person: z.object({
    questions: z
      .array(
        z.object({
          question: z.string().trim().min(1).max(300),
          choices: z.array(z.string().trim().min(1).max(80)).max(5).default([]),
        }),
      )
      .min(1)
      .max(3),
  }),
};
type ToolName = keyof typeof INPUTS;
const DESCRIPTIONS: Record<ToolName, string> = {
  write_file:
    'Écrit un fichier en entier : un nouveau, ou un qui change beaucoup. Pour une petite retouche, prends edit_file.',
  edit_file:
    'Remplace un passage d’un fichier. old_text doit s’y trouver une seule fois, à l’espace près.',
  read_file: 'Lit un fichier du module tel qu’il est maintenant.',
  delete_file: 'Supprime un fichier du module.',
  read_core:
    'Appelle une méthode de lecture du core (clients.list, sales.list, data.list…) pour voir la forme des vraies données. Demande peu de lignes. Le droit doit déjà être dans module.json.',
  check:
    'Compile le module, l’affiche chez la personne avec ses vraies données, et attend de voir ce que donne la page. Rend les erreurs du code et celles de la page. À faire à la fin, et après chaque correction.',
  ask_person:
    'Pose une à trois questions à la personne, puis s’arrête : sa réponse arrive dans le message suivant. Chaque question est courte, sans mot technique, avec deux à cinq réponses toutes prêtes quand c’est possible. Ne propose pas « Autre » : elle peut toujours écrire la sienne.',
};
const TOOLS: Anthropic.Tool[] = (Object.keys(INPUTS) as ToolName[]).map((name) => ({
  name,
  description: DESCRIPTIONS[name],
  input_schema: z.toJSONSchema(INPUTS[name], { io: 'input' }) as Anthropic.Tool.InputSchema,
  // Un long fichier arrive au fil de l'écriture ; son entrée est donc vérifiée ici, avec zod
  eager_input_streaming: true,
}));

const LOOKS = /\.(?:list|get|count|history|statuses|tags|outcomes|products|me)$/;
const clipped = (text: string) =>
  text.length > 6_000 ? `${text.slice(0, 6_000)}… (coupé, demande moins de lignes)` : text;

export interface Demand {
  id: string;
  request: string;
  repair: boolean;
  language: 'fr' | 'en';
  signal: AbortSignal;
  send: (event: BuildEvent) => void;
}

export async function write({
  id,
  request,
  repair,
  language,
  signal,
  send,
}: Demand): Promise<void> {
  const first = await readDraft(id);
  const past = listTurns(id);
  const before = first.files;
  const turnId = startTurn(id, { request, repair, before });
  send({ type: 'start', turnId });

  const { maxCost } = moduleSettings<{ maxCost: number }>('builder');
  let files: AppFiles = { ...before };
  let revision = first.revision;
  /** Écrit depuis le dernier check */
  let unchecked = false;
  const steps: string[] = [];
  let questions: AppQuestion[] = [];
  /** The files as the person sees them being written, a little ahead of `files` */
  let shown = files;
  let text = '';
  let costUsd = 0;
  let state: Exclude<TurnState, 'running'> = 'done';
  let error: string | null = null;

  const step = (label: string) => {
    if (steps.at(-1) === label) return;
    steps.push(label);
    send({ type: 'step', label });
  };
  const save = (next: AppFiles) => {
    revision = writeDraft(id, next, revision);
    files = next;
    unchecked = true;
  };
  const fileAt = (path: string): string => {
    const content = files[path];
    if (content === undefined)
      throw new AppError(`« ${path} » n’existe pas. Fichiers : ${Object.keys(files).join(', ')}.`);
    return content;
  };

  /** `broken` : something is left to fix */
  async function check(): Promise<{ broken: boolean; text: string }> {
    unchecked = false;
    shown = files;
    const draft = await readDraft(id);
    if (draft.errors.length) {
      send({ type: 'draft', draft });
      return { broken: true, text: `Erreurs à corriger :\n${errorsText(draft.errors)}` };
    }
    const { check: number, seen } = waitForPage(id, signal);
    send({ type: 'draft', draft, check: number });
    const page = await seen;
    signal.throwIfAborted();
    if (!page)
      return {
        broken: false,
        text: 'Le code se compile, mais l’aperçu n’a pas répondu : la page n’a pas été vue. Ne dis pas qu’elle marche.',
      };
    if (page.problem)
      return {
        broken: true,
        text: `Le code se compile, mais la page casse une fois ouverte${page.page ? ` (« ${page.page} »)` : ''} :\n${page.problem}`,
      };
    return {
      broken: false,
      text: page.page
        ? `Aucune erreur. La page « ${page.page} » s’affiche avec les vraies données.`
        : 'Aucune erreur de code. Ce module n’a pas de page à regarder.',
    };
  }

  async function run(name: string, input: unknown): Promise<string> {
    switch (name) {
      case 'write_file': {
        const { path, content } = INPUTS.write_file.parse(input);
        step(`write:${path}`);
        save({ ...files, [path]: content });
        return 'Écrit.';
      }
      case 'edit_file': {
        const { path, old_text: old, new_text: next } = INPUTS.edit_file.parse(input);
        step(`write:${path}`);
        const parts = fileAt(path).split(old);
        if (parts.length !== 2)
          throw new AppError(
            parts.length === 1
              ? 'Ce passage n’est pas dans le fichier. Relis-le avec read_file.'
              : `Ce passage y est ${parts.length - 1} fois : prends-en un plus long.`,
          );
        save({ ...files, [path]: parts.join(next) });
        return 'Changé.';
      }
      case 'read_file':
        return fileAt(INPUTS.read_file.parse(input).path);
      case 'delete_file': {
        const { path } = INPUTS.delete_file.parse(input);
        fileAt(path);
        const { [path]: _gone, ...rest } = files;
        save(rest);
        return 'Supprimé.';
      }
      case 'read_core': {
        const { method, input: asked } = INPUTS.read_core.parse(input);
        if (!LOOKS.test(method)) throw new AppError('Seules les lectures sont possibles ici.');
        if (method.startsWith('mail.'))
          throw new AppError(
            'Les e-mails de quelqu’un ne se lisent pas d’ici, même pour un essai.',
          );
        step(`read:${method}`);
        const caller = callerOf(await draftCode(id));
        return clipped(JSON.stringify((await callApp(method, asked, caller)) ?? null));
      }
      case 'check':
        step('check');
        return (await check()).text;
      case 'ask_person':
        questions = INPUTS.ask_person.parse(input).questions;
        return 'Posé.';
      default:
        throw new AppError(`Outil inconnu : ${name}`);
    }
  }

  const messages: Anthropic.MessageParam[] = [
    ...pastMessages(past),
    { role: 'user', content: requestText(request, first, { language, repair }) },
  ];

  /** Shows a file while it is being written: its name as soon as it is known, then its code as it comes */
  function typist(tool: string) {
    const field = { write_file: 'content', edit_file: 'new_text' }[tool];
    if (!field) return null;
    const input = jsonStrings();
    /** What the new text replaces; null until it is known, or when an edit does not find its place */
    let place: { path: string; from: number; to: number | null } | null = null;
    let sent = 0;
    const findPlace = (path: string) => {
      if (tool === 'write_file') return { path, from: 0, to: null };
      const old = input.values.get('old_text') ?? '';
      const [before, ...others] = (shown[path] ?? '').split(old);
      return old && others.length === 1
        ? { path, from: before!.length, to: before!.length + old.length }
        : null;
    };
    return {
      push(chunk: string): void {
        input.push(chunk);
        const path = input.complete.has('path') ? input.values.get('path')! : null;
        if (path === null) return;
        step(`write:${path}`);
        const text = input.values.get(field);
        if (text === undefined) return;
        if (!place) {
          place = findPlace(path);
          if (!place) return;
          send({ type: 'file', ...place });
        }
        if (text.length > sent) send({ type: 'code', text: text.slice(sent) });
        sent = text.length;
      },
      end(): void {
        if (!place) return;
        const before = shown[place.path] ?? '';
        const text = input.values.get(field) ?? '';
        shown = {
          ...shown,
          [place.path]:
            before.slice(0, place.from) + text + (place.to === null ? '' : before.slice(place.to)),
        };
      },
    };
  }

  async function ask(last: boolean): Promise<Anthropic.Message> {
    assertBudgetAvailable();
    let written = 0;
    const model = claudeWritingModel();
    const stream = anthropic().messages.stream(
      {
        model,
        max_tokens: 64_000,
        system: [{ type: 'text', text: systemPrompt(), cache_control: { type: 'ephemeral' } }],
        cache_control: { type: 'ephemeral' },
        output_config: { effort: 'high' },
        tools: TOOLS,
        ...(last ? { tool_choice: { type: 'none' as const } } : {}),
        messages,
      },
      { signal },
    );
    stream.on('text', (delta) => {
      const piece = !written && text ? `\n\n${delta}` : delta;
      written += delta.length;
      text += piece;
      send({ type: 'text', text: piece });
    });
    shown = files;
    let typing: ReturnType<typeof typist> | null = null;
    stream.on('streamEvent', (event) => {
      if (event.type === 'content_block_start')
        typing = event.content_block.type === 'tool_use' ? typist(event.content_block.name) : null;
      if (event.type === 'content_block_stop') typing?.end();
      if (event.type !== 'content_block_delta' || event.delta.type !== 'input_json_delta') return;
      written += event.delta.partial_json.length;
      typing?.push(event.delta.partial_json);
    });
    const record = (usage: Anthropic.Usage, outputTokens: number) => {
      costUsd += recordUsage({
        leadId: null,
        purpose: PURPOSE,
        model,
        usage: {
          inputTokens: usage.input_tokens,
          outputTokens,
          cacheWriteTokens: usage.cache_creation_input_tokens ?? 0,
          cacheReadTokens: usage.cache_read_input_tokens ?? 0,
        },
      });
    };
    try {
      const message = await stream.finalMessage();
      record(message.usage, message.usage.output_tokens);
      return message;
    } catch (failure) {
      // Arrêtée en route, elle est quand même facturée : ce qui est écrit s'estime à trois lettres par jeton
      const usage = stream.currentMessage?.usage;
      if (usage) record(usage, Math.max(usage.output_tokens, Math.ceil(written / 3)));
      throw failure;
    }
  }

  try {
    for (let count = 1; ; count += 1) {
      const last = count >= MAX_REQUESTS || costUsd >= maxCost;
      const message = await ask(last);
      if (message.stop_reason === 'refusal')
        throw new ClaudeError('Claude a refusé de traiter cette demande.');
      const calls = message.content.filter(
        (block): block is Anthropic.ToolUseBlock => block.type === 'tool_use',
      );
      if (last && costUsd >= maxCost)
        error = 'Le plafond de coût d’une demande est atteint : ce qui est écrit est gardé.';
      if (message.stop_reason === 'max_tokens') {
        // Un fichier coupé au milieu ne s'écrit pas
        messages.push(
          { role: 'assistant', content: message.content as Anthropic.ContentBlockParam[] },
          {
            role: 'user',
            content: [
              ...calls.map(({ id: tool_use_id }) => ({
                type: 'tool_result' as const,
                tool_use_id,
                is_error: true,
                content: 'Coupé avant la fin, rien n’est écrit. Découpe en fichiers plus petits.',
              })),
              ...(calls.length ? [] : [{ type: 'text' as const, text: 'Continue.' }]),
            ],
          },
        );
        continue;
      }
      if (last) break;
      let results: Anthropic.ToolResultBlockParam[] | string = [];
      for (const call of calls) {
        signal.throwIfAborted();
        const answer = { type: 'tool_result' as const, tool_use_id: call.id };
        try {
          results.push({ ...answer, content: await run(call.name, call.input) });
        } catch (failure) {
          results.push({ ...answer, is_error: true, content: readable(failure) });
        }
      }
      if (!calls.length) {
        // Elle croit avoir fini sans avoir vérifié
        if (!unchecked) break;
        const report = await check();
        if (!report.broken) break;
        results = report.text;
      }
      // The answer comes with the next request
      if (questions.length) {
        if (unchecked) await check();
        break;
      }
      // Sa réponse revient telle quelle, réflexion comprise : l'API l'exige pour continuer
      messages.push(
        { role: 'assistant', content: message.content as Anthropic.ContentBlockParam[] },
        { role: 'user', content: results },
      );
    }
    if (!text.trim() && !questions.length && sameFiles(files, before))
      throw new ClaudeError('Claude n’a rien répondu. Repose ta demande.');
  } catch (failure) {
    if (signal.aborted) state = 'stopped';
    else {
      state = 'failed';
      const known = toClaudeError(failure);
      error = known instanceof Error ? known.message : String(known);
      if (!(known instanceof ClaudeError)) console.error('[builder]', failure);
    }
  }
  const turn = finishTurn(turnId, { answer: text, steps, questions, state, error, costUsd });
  if (turn) send({ type: 'end', turn, draft: await readDraft(id) });
}

const readable = (failure: unknown): string =>
  failure instanceof z.ZodError
    ? failure.issues.map(({ path, message }) => `${path.join('.')} : ${message}`).join(' ; ')
    : failure instanceof Error
      ? failure.message
      : String(failure);
