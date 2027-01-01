import { expect, it } from 'vitest';

import '../../../../testing/trade.js';
import { toStrictJsonSchema } from '../../../../sdk/server.js';
import { SUBMIT_CANDIDATES_TOOL, submitVerificationTool } from './schemas.js';

it('keeps the hand-written submit_* tools, which already meet OpenAI’s strict mode', () => {
  for (const tool of [SUBMIT_CANDIDATES_TOOL, submitVerificationTool()]) {
    const schema = toStrictJsonSchema(tool.inputSchema);
    expect(schema.additionalProperties).toBe(false);
    const names = Object.keys(tool.inputSchema.properties);
    expect(Object.keys(schema.properties as object)).toEqual(names);
    expect(schema.required).toEqual(names);
  }
});
