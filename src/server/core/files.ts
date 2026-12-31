/** Les fichiers d'un module. Une page les dépose et les enregistre elle-même (`files.upload`, `ui.openFile`) : ils n'entrent pas ici. */
import { z } from 'zod';

import { FILE_NAME_MAX } from '../../shared/files.js';
import { listFiles, removeFile, updateFile } from '../services/files/index.js';
import { defineMethod, type CoreMethod } from './method.js';

const Id = z.number().int().positive();
const FILE =
  '{ id: number; name: string; size: number /* octets */; clientId: number | null; addedBy: { id: number; name: string } | null; addedAt: string }';

export const files: CoreMethod[] = [
  defineMethod({
    name: 'files.list',
    about:
      'Les fichiers gardés par ce module, les plus récents d’abord. Un commercial ne voit que ceux de ses clients, et ceux rangés chez aucun client.',
    permission: null,
    input: z.object({ clientId: Id.optional() }),
    returns: `(${FILE})[]`,
    run: ({ clientId }, { moduleId }) => listFiles(moduleId, clientId),
  }),
  defineMethod({
    name: 'files.update',
    about: 'Renomme un fichier, qui garde son extension, ou le range chez un autre client.',
    permission: null,
    input: z.object({
      id: Id,
      name: z.string().trim().min(1).max(FILE_NAME_MAX).optional(),
      clientId: Id.nullable().optional().describe('null : chez aucun client'),
    }),
    returns: FILE,
    run: (change, caller) => updateFile(caller, change),
  }),
  defineMethod({
    name: 'files.remove',
    about: 'Supprime un fichier pour de bon.',
    permission: null,
    input: z.object({ id: Id }),
    returns: 'void',
    run: ({ id }, caller) => removeFile(caller, id),
  }),
];
