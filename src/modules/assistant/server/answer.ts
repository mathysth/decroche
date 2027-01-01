/**
 * An answer from the assistant: Claude reads what it needs (tools.ts, query.ts), proposes actions, then answers. The
 * text arrives as it is written. Each call counts toward the month's AI budget.
 */
import type Anthropic from '@anthropic-ai/sdk';

import { errorText } from '../../../sdk/database.js';
import {
  type AiImage,
  anthropic,
  assertBudgetAvailable,
  ClaudeError,
  claudeWritingModel,
  moduleSettings,
  getLeadRow,
  messageWith,
  recordUsage,
  SHOWN_THINKING,
  thoughts,
  toClaudeError,
} from '../../../sdk/server.js';

import type {
  AssistantEvent,
  AssistantTurn,
  ProposedAction,
  TurnState,
} from '../shared/assistant.js';
import type { AssistantSettings } from '../shared/manifest.js';
import { finishTurn, latestImages } from './store.js';
import { actionsReport, contextOf, systemPrompt, type AskContext } from './prompt.js';
import { DataReader } from './query.js';
import { checkActions, QuerySchema, readClient, ReadClientSchema, TOOLS } from './tools.js';

/** Round trips with the data, at most; on the last one, it answers with what it has */
const MAX_REQUESTS = 14;
/** Images from earlier questions it sees again, the most recent ones */
const IMAGES_KEPT = 10;
const PURPOSE = 'assistant';

/** The earlier exchanges, as text: the AI reads the data again if it still needs it */
export function pastMessages(
  turns: readonly AssistantTurn[],
  memory: number,
  imagesOf: (turnIds: number[]) => ReadonlyMap<number, AiImage[]> = () => new Map(),
): Anthropic.MessageParam[] {
  const recent = turns.filter((turn) => turn.state !== 'running').slice(-memory);
  const images = imagesOf(recent.map(({ id }) => id));
  return recent.flatMap((turn, index, kept) => [
    {
      role: 'user' as const,
      content: messageWith(
        [actionsReport(kept[index - 1]), turn.question].filter(Boolean).join('\n\n'),
        images.get(turn.id),
      ),
    },
    { role: 'assistant' as const, content: turn.answer.trim() || '(answer interrupted)' },
  ]);
}

interface Ask {
  turnId: number;
  question: string;
  images: readonly AiImage[];
  past: AssistantTurn[];
  context: AskContext;
  signal: AbortSignal;
  send: (event: AssistantEvent) => void;
}

export async function answer({
  turnId,
  question,
  images,
  past,
  context,
  signal,
  send,
}: Ask): Promise<void> {
  const admin = context.scope === null;
  const settings = moduleSettings<AssistantSettings>('assistant');
  const reader = new DataReader(context.scope, context.timeZone);
  signal.addEventListener('abort', () => reader.close());
  const steps: string[] = [];
  let actions: ProposedAction[] = [];
  const thinking = thoughts((piece) => send({ type: 'thinking', text: piece }));
  let text = '';
  let costUsd = 0;
  let state: Exclude<TurnState, 'running'> = 'done';
  let error: string | null = null;

  const finished = past.filter((turn) => turn.state !== 'running');
  const messages: Anthropic.MessageParam[] = [
    ...pastMessages(finished, settings.memory, (ids) => latestImages(ids, IMAGES_KEPT)),
    {
      role: 'user',
      content: messageWith(
        [contextOf(context), actionsReport(finished.at(-1)), question].filter(Boolean).join('\n\n'),
        images,
      ),
    },
  ];
  const step = (label: string) => {
    steps.push(label);
    send({ type: 'step', label });
  };

  async function request(last: boolean): Promise<Anthropic.Message> {
    assertBudgetAvailable();
    let written = 0;
    const thoughtBefore = thinking.text.length;
    const stream = anthropic().messages.stream(
      {
        model: claudeWritingModel(),
        max_tokens: 16_000,
        system: [
          {
            type: 'text',
            text: systemPrompt(admin, settings.instructions),
            cache_control: { type: 'ephemeral' },
          },
        ],
        cache_control: { type: 'ephemeral' },
        thinking: SHOWN_THINKING,
        output_config: { effort: 'medium' },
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
    const record = (usage: Anthropic.Usage, outputTokens: number) => {
      costUsd += recordUsage({
        leadId: context.client?.id ?? null,
        purpose: PURPOSE,
        model: claudeWritingModel(),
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
      // Stopped midway, the answer is still billed: what is written is estimated at three letters per token
      const usage = stream.currentMessage?.usage;
      const produced = written + thinking.text.length - thoughtBefore;
      if (usage) record(usage, Math.max(usage.output_tokens, Math.ceil(produced / 3)));
      throw failure;
    }
  }

  async function run(tool: Anthropic.ToolUseBlock): Promise<string> {
    if (tool.name === 'query_data') {
      const { label, sql } = QuerySchema.parse(tool.input);
      step(label);
      return JSON.stringify(await reader.query(sql));
    }
    if (tool.name === 'read_client') {
      const { id } = ReadClientSchema.parse(tool.input);
      const sheet = readClient(id);
      step(getLeadRow(id).name ?? `n° ${id}`);
      return sheet;
    }
    if (tool.name !== 'propose_actions') throw new Error(`Unknown tool: ${tool.name}`);
    actions = checkActions(tool.input, admin).map((action) => ({ action, state: 'proposed' }));
    send({ type: 'actions', actions });
    return 'Shown. Nothing is done until the person clicks.';
  }

  try {
    for (let count = 1; ; count += 1) {
      const last = count >= MAX_REQUESTS || costUsd >= settings.maxCost;
      const message = await request(last);
      if (message.stop_reason === 'refusal')
        throw new ClaudeError('Claude refused to process this request.');
      if (message.stop_reason === 'max_tokens')
        throw new ClaudeError(
          'The answer was too long and got cut off. Ask me for less at a time.',
        );
      const calls = message.content.filter(
        (block): block is Anthropic.ToolUseBlock => block.type === 'tool_use',
      );
      if (last || !calls.length) break;
      const results: Anthropic.ToolResultBlockParam[] = [];
      for (const call of calls) {
        signal.throwIfAborted();
        try {
          results.push({ type: 'tool_result', tool_use_id: call.id, content: await run(call) });
        } catch (failure) {
          results.push({
            type: 'tool_result',
            tool_use_id: call.id,
            is_error: true,
            content: errorText(failure),
          });
        }
      }
      // The answer goes back as is, thinking included: the API requires it to continue
      messages.push(
        { role: 'assistant', content: message.content as Anthropic.ContentBlockParam[] },
        { role: 'user', content: results },
      );
    }
    if (!text.trim() && !actions.length) throw new ClaudeError('Claude gave no answer. Ask again.');
  } catch (failure) {
    if (signal.aborted) state = 'stopped';
    else {
      state = 'failed';
      const known = toClaudeError(failure);
      error = errorText(known);
      if (!(known instanceof ClaudeError)) console.error('[assistant]', failure);
    }
  } finally {
    reader.close();
  }
  const turn = finishTurn(turnId, {
    thinking: thinking.text,
    answer: text,
    steps,
    actions,
    state,
    error,
    costUsd,
  });
  if (turn) send({ type: 'end', turn });
}
