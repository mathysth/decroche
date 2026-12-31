/**
 * Une réponse de l'assistant : Claude lit ce qu'il lui faut (tools.ts, query.ts), propose des actions, puis répond. Le
 * texte arrive au fil de l'écriture. Chaque appel compte dans le budget IA du mois.
 */
import type Anthropic from '@anthropic-ai/sdk';

import {
  anthropic,
  assertBudgetAvailable,
  ClaudeError,
  claudeWritingModel,
  moduleSettings,
  getLeadRow,
  recordUsage,
  toClaudeError,
} from '../../../sdk/server.js';

import type {
  AssistantEvent,
  AssistantTurn,
  ProposedAction,
  TurnState,
} from '../shared/assistant.js';
import type { AssistantSettings } from '../shared/manifest.js';
import { finishTurn } from './store.js';
import { actionsReport, contextOf, systemPrompt, type AskContext } from './prompt.js';
import { DataReader } from './query.js';
import { checkActions, QuerySchema, readClient, ReadClientSchema, TOOLS } from './tools.js';

/** Allers-retours avec les données, au plus ; au dernier, il répond avec ce qu'il a */
const MAX_REQUESTS = 14;
const PURPOSE = 'assistant';

/** Les échanges d'avant, en texte : l'IA relit les données si elle en a encore besoin */
export function pastMessages(
  turns: readonly AssistantTurn[],
  memory: number,
): Anthropic.MessageParam[] {
  return turns
    .filter((turn) => turn.state !== 'running')
    .slice(-memory)
    .flatMap((turn, index, kept) => [
      {
        role: 'user' as const,
        content: [actionsReport(kept[index - 1]), turn.question].filter(Boolean).join('\n\n'),
      },
      { role: 'assistant' as const, content: turn.answer.trim() || '(réponse interrompue)' },
    ]);
}

interface Ask {
  turnId: number;
  question: string;
  past: AssistantTurn[];
  context: AskContext;
  signal: AbortSignal;
  send: (event: AssistantEvent) => void;
}

export async function answer({
  turnId,
  question,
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
  let text = '';
  let costUsd = 0;
  let state: Exclude<TurnState, 'running'> = 'done';
  let error: string | null = null;

  const finished = past.filter((turn) => turn.state !== 'running');
  const messages: Anthropic.MessageParam[] = [
    ...pastMessages(finished, settings.memory),
    {
      role: 'user',
      content: [contextOf(context), actionsReport(finished.at(-1)), question]
        .filter(Boolean)
        .join('\n\n'),
    },
  ];
  const step = (label: string) => {
    steps.push(label);
    send({ type: 'step', label });
  };

  async function request(last: boolean): Promise<Anthropic.Message> {
    assertBudgetAvailable();
    let written = 0;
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
        output_config: { effort: 'medium' },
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
      // Arrêtée en route, la réponse est quand même facturée : ce qui est écrit s'estime à trois lettres par jeton
      const usage = stream.currentMessage?.usage;
      if (usage) record(usage, Math.max(usage.output_tokens, Math.ceil(written / 3)));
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
    if (tool.name !== 'propose_actions') throw new Error(`Outil inconnu : ${tool.name}`);
    actions = checkActions(tool.input, admin).map((action) => ({ action, state: 'proposed' }));
    send({ type: 'actions', actions });
    return 'Affichées. Rien n’est fait tant que la personne n’a pas cliqué.';
  }

  try {
    for (let count = 1; ; count += 1) {
      const last = count >= MAX_REQUESTS || costUsd >= settings.maxCost;
      const message = await request(last);
      if (message.stop_reason === 'refusal')
        throw new ClaudeError('Claude a refusé de traiter cette demande.');
      if (message.stop_reason === 'max_tokens')
        throw new ClaudeError(
          'Réponse trop longue, coupée avant la fin. Demande-moi moins à la fois.',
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
            content: failure instanceof Error ? failure.message : String(failure),
          });
        }
      }
      // La réponse revient telle quelle, réflexion comprise : l'API l'exige pour continuer
      messages.push(
        { role: 'assistant', content: message.content as Anthropic.ContentBlockParam[] },
        { role: 'user', content: results },
      );
    }
    if (!text.trim() && !actions.length)
      throw new ClaudeError('Claude n’a rien répondu. Repose ta question.');
  } catch (failure) {
    if (signal.aborted) state = 'stopped';
    else {
      state = 'failed';
      const known = toClaudeError(failure);
      error = known instanceof Error ? known.message : String(known);
      if (!(known instanceof ClaudeError)) console.error('[assistant]', failure);
    }
  } finally {
    reader.close();
  }
  const turn = finishTurn(turnId, { answer: text, steps, actions, state, error, costUsd });
  if (turn) send({ type: 'end', turn });
}
