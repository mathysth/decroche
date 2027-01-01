/** Recognises the files of a module, whatever their order */
import { createHash } from 'node:crypto';

import type { AppFiles } from '../shared/app.js';

export const hashOf = (files: AppFiles): string =>
  createHash('sha256')
    .update(JSON.stringify(Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1))))
    .digest('hex')
    .slice(0, 32);
