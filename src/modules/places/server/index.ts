/** Module « Studios et lieux » : tout ce qui n'a de sens que pour un endroit qui se loue */
import { defineServerModule } from '../../../sdk/server.js';
import { manifest } from '../shared/manifest.js';
import { extractionPrompt } from './extraction-prompt.js';
import { recordFacts } from './facts.js';
import { recordExtractor } from './record.js';
import { search } from './search.js';

export default defineServerModule({
  manifest,
  record: recordExtractor,
  search,
  ai: {
    recordFacts,
    prompts: { extraction: extractionPrompt('pour préparer un premier contact commercial') },
  },
});
