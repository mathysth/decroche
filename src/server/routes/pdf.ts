/** Recevoir un PDF signé, en renvoyer un */
import { raw, type Response } from 'express';

import { BrowserMissingError } from '../services/browser/index.js';
import { BadRequestError } from './http.js';

export const signedPdfBody = raw({ type: 'application/octet-stream', limit: '12mb' });

export function signedPdf(body: unknown): Buffer {
  if (
    !Buffer.isBuffer(body) ||
    !body.subarray(0, 5).equals(Buffer.from('%PDF-')) ||
    !body.subarray(-2048).includes(Buffer.from('%%EOF'))
  ) {
    throw new BadRequestError('Sélectionne un fichier PDF valide.');
  }
  return body;
}

export function sendPdf(res: Response, pdf: Buffer, name: string, download: boolean): void {
  res.setHeader('content-type', 'application/pdf');
  res.setHeader(
    'content-disposition',
    `${download ? 'attachment' : 'inline'}; filename="${name}.pdf"`,
  );
  res.setHeader('cache-control', 'no-store');
  res.setHeader('x-content-type-options', 'nosniff');
  res.send(pdf);
}

/** Sans Chromium sur le serveur, on le dit plutôt que « erreur interne » */
export async function printed(print: () => Promise<Buffer>): Promise<Buffer> {
  try {
    return await print();
  } catch (error) {
    if (error instanceof BrowserMissingError)
      throw new BadRequestError('Le PDF ne peut pas être créé : Chromium manque sur le serveur.');
    throw error;
  }
}
