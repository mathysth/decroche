import { expect, it } from 'vitest';

import '../../../../testing/trade.js';
import { toStrictJsonSchema } from '../../../../sdk/server.js';
import { SUBMIT_CANDIDATES_TOOL, submitVerificationTool } from './schemas.js';

it('garde les outils submit_* écrits à la main, déjà conformes au mode strict d’OpenAI', () => {
  for (const tool of [SUBMIT_CANDIDATES_TOOL, submitVerificationTool()]) {
    const schema = toStrictJsonSchema(tool.inputSchema);
    expect(schema.additionalProperties).toBe(false);
    const names = Object.keys(tool.inputSchema.properties);
    expect(Object.keys(schema.properties as object)).toEqual(names);
    expect(schema.required).toEqual(names);
  }
});
