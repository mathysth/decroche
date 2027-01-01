/**
 * The AI writes a module: it reads and changes its files, looks at the real data, compiles, fixes, then says what it
 * did. Each call counts toward the month's AI budget; a request has its own cap (setting `maxCost`).
 */
import type Anthropic from '@anthropic-ai/sdk';

import { errorText } from '../../../sdk/database.js';
import {
  type AiImage,
  anthropic,
  AppError,
  assertBudgetAvailable,
  ClaudeError,
  claudeWritingModel,
  messageWith,
  moduleSettings,
  recordUsage,
  SHOWN_THINKING,
  thoughts,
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
import { finishTurn, latestImages, listTurns, startTurn } from './turns.js';

const MAX_REQUESTS = 40;
/** Once the cap is reached, enough to properly finish what is started */
const PURPOSE = 'builder';
/** Images from earlier requests it sees again, the most recent ones */
const IMAGES_KEPT = 10;

const Path = z.string().refine(isFilePath, 'this path is not valid');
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
    'Writes a whole file: a new one, or one that changes a lot. For a small edit, use edit_file.',
  edit_file:
    'Replaces a passage in a file. old_text must appear in it exactly once, matching every space.',
  read_file: 'Reads a file of the module as it is now.',
  delete_file: 'Deletes a file of the module.',
  read_core:
    'Calls a read method of the core (clients.list, sales.list, data.list…) to see the shape of the real data. Ask for few rows. The permission must already be in module.json.',
  check:
    'Compiles the module, shows it on the person’s screen with their real data, and waits to see how the page turns out. Returns the errors from the code and those from the page. Use it at the end, and after every fix.',
  ask_person:
    'Asks the person one to three questions, then stops: their answer arrives in the next message. Each question is short, free of technical words, with two to five ready-made answers when possible. Do not offer “Other”: they can always type their own.',
};
const TOOLS: Anthropic.Tool[] = (Object.keys(INPUTS) as ToolName[]).map((name) => ({
  name,
  description: DESCRIPTIONS[name],
  input_schema: z.toJSONSchema(INPUTS[name], { io: 'input' }) as Anthropic.Tool.InputSchema,
  // A long file arrives as it is written; its input is therefore checked here, with zod
  eager_input_streaming: true,
}));

const LOOKS = /\.(?:list|get|count|history|statuses|tags|outcomes|products|me)$/;
const clipped = (text: string) =>
  text.length > 6_000 ? `${text.slice(0, 6_000)}… (cut off, ask for fewer rows)` : text;

export interface Demand {
  id: string;
  request: string;
  images: readonly AiImage[];
  repair: boolean;
  language: 'fr' | 'en';
  signal: AbortSignal;
  send: (event: BuildEvent) => void;
}

export async function write({
  id,
  request,
  images,
  repair,
  language,
  signal,
  send,
}: Demand): Promise<void> {
  const first = await readDraft(id);
  const past = listTurns(id);
  const before = first.files;
  const turnId = startTurn(id, { request, images, repair, before });
  send({ type: 'start', turnId });

  const { maxCost } = moduleSettings<{ maxCost: number }>('builder');
  let files: AppFiles = { ...before };
  let revision = first.revision;
  /** Written since the last check */
  let unchecked = false;
  const steps: string[] = [];
  let questions: AppQuestion[] = [];
  /** The files as the person sees them being written, a little ahead of `files` */
  let shown = files;
  const thinking = thoughts((piece) => send({ type: 'thinking', text: piece }));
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
      throw new AppError(`“${path}” does not exist. Files: ${Object.keys(files).join(', ')}.`);
    return content;
  };

  /** `broken` : something is left to fix */
  async function check(): Promise<{ broken: boolean; text: string }> {
    unchecked = false;
    shown = files;
    const draft = await readDraft(id);
    if (draft.errors.length) {
      send({ type: 'draft', draft });
      return { broken: true, text: `Errors to fix:\n${errorsText(draft.errors)}` };
    }
    const { check: number, seen } = waitForPage(id, signal);
    send({ type: 'draft', draft, check: number });
    const page = await seen;
    signal.throwIfAborted();
    if (!page)
      return {
        broken: false,
        text: 'The code compiles, but the preview did not respond: the page has not been seen. Do not say that it works.',
      };
    if (page.problem)
      return {
        broken: true,
        text: `The code compiles, but the page breaks once opened${page.page ? ` (“${page.page}”)` : ''}:\n${page.problem}`,
      };
    return {
      broken: false,
      text: page.page
        ? `No errors. The page “${page.page}” displays with the real data.`
        : 'No errors in the code. This module has no page to look at.',
    };
  }

  async function run(name: string, input: unknown): Promise<string> {
    switch (name) {
      case 'write_file': {
        const { path, content } = INPUTS.write_file.parse(input);
        step(`write:${path}`);
        save({ ...files, [path]: content });
        return 'Written.';
      }
      case 'edit_file': {
        const { path, old_text: old, new_text: next } = INPUTS.edit_file.parse(input);
        step(`write:${path}`);
        const parts = fileAt(path).split(old);
        if (parts.length !== 2)
          throw new AppError(
            parts.length === 1
              ? 'This passage is not in the file. Read it again with read_file.'
              : `This passage appears ${parts.length - 1} times: use a longer one.`,
          );
        save({ ...files, [path]: parts.join(next) });
        return 'Changed.';
      }
      case 'read_file':
        return fileAt(INPUTS.read_file.parse(input).path);
      case 'delete_file': {
        const { path } = INPUTS.delete_file.parse(input);
        fileAt(path);
        const { [path]: _gone, ...rest } = files;
        save(rest);
        return 'Deleted.';
      }
      case 'read_core': {
        const { method, input: asked } = INPUTS.read_core.parse(input);
        if (!LOOKS.test(method)) throw new AppError('Only read methods can be used here.');
        if (method.startsWith('mail.'))
          throw new AppError('Nobody’s emails can be read from here, not even for a test.');
        step(`read:${method}`);
        const caller = callerOf(await draftCode(id));
        return clipped(JSON.stringify((await callApp(method, asked, caller)) ?? null));
      }
      case 'check':
        step('check');
        return (await check()).text;
      case 'ask_person':
        questions = INPUTS.ask_person.parse(input).questions;
        return 'Asked.';
      default:
        throw new AppError(`Unknown tool: ${name}`);
    }
  }

  const messages: Anthropic.MessageParam[] = [
    ...pastMessages(past, (ids) => latestImages(ids, IMAGES_KEPT)),
    {
      role: 'user',
      content: messageWith(requestText(request, first, { language, repair }), images),
    },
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
        send({ type: 'written' });
      },
    };
  }

  async function ask(last: boolean): Promise<Anthropic.Message> {
    assertBudgetAvailable();
    let written = 0;
    const thoughtBefore = thinking.text.length;
    const model = claudeWritingModel();
    const stream = anthropic().messages.stream(
      {
        model,
        max_tokens: 64_000,
        system: [{ type: 'text', text: systemPrompt(), cache_control: { type: 'ephemeral' } }],
        cache_control: { type: 'ephemeral' },
        thinking: SHOWN_THINKING,
        output_config: { effort: 'high' },
        tools: TOOLS,
        ...(last ? { tool_choice: { type: 'none' as const } } : {}),
        messages,
      },
      { signal },
    );
    thinking.follow(stream);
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
      // Stopped midway, it is still billed: what is written is estimated at three letters per token
      const usage = stream.currentMessage?.usage;
      const produced = written + thinking.text.length - thoughtBefore;
      if (usage) record(usage, Math.max(usage.output_tokens, Math.ceil(produced / 3)));
      throw failure;
    }
  }

  try {
    for (let count = 1; ; count += 1) {
      const last = count >= MAX_REQUESTS || costUsd >= maxCost;
      const message = await ask(last);
      if (message.stop_reason === 'refusal')
        throw new ClaudeError('Claude refused to process this request.');
      const calls = message.content.filter(
        (block): block is Anthropic.ToolUseBlock => block.type === 'tool_use',
      );
      if (last && costUsd >= maxCost)
        error = 'The cost cap for one request has been reached: what is written is kept.';
      if (message.stop_reason === 'max_tokens') {
        // A file cut off in the middle is not written
        messages.push(
          { role: 'assistant', content: message.content as Anthropic.ContentBlockParam[] },
          {
            role: 'user',
            content: [
              ...calls.map(({ id: tool_use_id }) => ({
                type: 'tool_result' as const,
                tool_use_id,
                is_error: true,
                content:
                  'Cut off before the end, nothing was written. Split it into smaller files.',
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
        // It thinks it is done without having checked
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
      // Its answer goes back as is, thinking included: the API requires it to continue
      messages.push(
        { role: 'assistant', content: message.content as Anthropic.ContentBlockParam[] },
        { role: 'user', content: results },
      );
    }
    if (!text.trim() && !questions.length && sameFiles(files, before))
      throw new ClaudeError('Claude did not answer. Ask again.');
  } catch (failure) {
    if (signal.aborted) state = 'stopped';
    else {
      state = 'failed';
      const known = toClaudeError(failure);
      error = errorText(known);
      if (!(known instanceof ClaudeError)) console.error('[builder]', failure);
    }
  }
  const turn = finishTurn(turnId, {
    thinking: thinking.text,
    answer: text,
    steps,
    questions,
    state,
    error,
    costUsd,
  });
  if (turn) send({ type: 'end', turn, draft: await readDraft(id) });
}

function readable(failure: unknown): string {
  if (failure instanceof z.ZodError)
    return failure.issues.map(({ path, message }) => `${path.join('.')}: ${message}`).join('; ');
  return errorText(failure);
}
