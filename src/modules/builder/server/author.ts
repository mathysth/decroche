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

import { isFilePath, type AppFiles, type BuildEvent, type TurnState } from '../shared/app.js';
import { draftCode, readDraft, writeDraft } from './apps.js';
import { callerOf } from './engine.js';
import { callApp } from './methods.js';
import { errorsText, pastMessages, requestText, sameFiles, systemPrompt } from './prompt.js';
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
    'Compile le module et montre l’aperçu à la personne. Rend les erreurs avec leur fichier et leur ligne. À faire à la fin, et après chaque correction.',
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

  async function check(): Promise<string> {
    unchecked = false;
    const draft = await readDraft(id);
    send({ type: 'draft', draft });
    return draft.errors.length
      ? `Erreurs à corriger :\n${errorsText(draft.errors)}`
      : 'Aucune erreur. L’aperçu est à jour.';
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
        return check();
      default:
        throw new AppError(`Outil inconnu : ${name}`);
    }
  }

  const messages: Anthropic.MessageParam[] = [
    ...pastMessages(past),
    { role: 'user', content: requestText(request, first, { language, repair }) },
  ];

  async function ask(last: boolean): Promise<Anthropic.Message> {
    assertBudgetAvailable();
    let written = 0;
    let started = '';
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
    // Le nom du fichier est connu dès ses premières lettres : dire tout de suite ce qui s'écrit
    stream.on('streamEvent', (event) => {
      if (event.type === 'content_block_start') started = '';
      if (event.type !== 'content_block_delta' || event.delta.type !== 'input_json_delta') return;
      written += event.delta.partial_json.length;
      if (started.length > 300) return;
      started += event.delta.partial_json;
      const path = /"path"\s*:\s*"([^"]+)"/.exec(started)?.[1];
      if (path && /"(?:content|old_text)"/.test(started)) {
        step(`write:${path}`);
        started = ' '.repeat(301);
      }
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
        if (!report.startsWith('Erreurs')) break;
        results = report;
      }
      // Sa réponse revient telle quelle, réflexion comprise : l'API l'exige pour continuer
      messages.push(
        { role: 'assistant', content: message.content as Anthropic.ContentBlockParam[] },
        { role: 'user', content: results },
      );
    }
    if (!text.trim() && sameFiles(files, before))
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
  const turn = finishTurn(turnId, { answer: text, steps, state, error, costUsd });
  if (turn) send({ type: 'end', turn, draft: await readDraft(id) });
}

const readable = (failure: unknown): string =>
  failure instanceof z.ZodError
    ? failure.issues.map(({ path, message }) => `${path.join('.')} : ${message}`).join(' ; ')
    : failure instanceof Error
      ? failure.message
      : String(failure);
