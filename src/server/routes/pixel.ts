/** Image d'un pixel des e-mails envoyés, demandée par la messagerie du client : publique, et muette sur ce qu'elle sait */
import type { Request, Response } from 'express';

import { recordOpen } from '../services/outbox/tracking.js';

const GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');

export function pixel(req: Request, res: Response): void {
  try {
    if (req.method === 'GET') recordOpen(String(req.params.token), req.get('user-agent'));
  } catch (error) {
    // Base occupée… : une ouverture de moins, jamais une image cassée chez le client
    console.log(
      `[decroche] ouverture non notée : ${error instanceof Error ? error.message : error}`,
    );
  }
  res
    .set({
      'Content-Type': 'image/gif',
      'Cache-Control': 'no-store, no-cache, must-revalidate, private',
      // Les messageries web l'affichent depuis leur propre adresse
      'Cross-Origin-Resource-Policy': 'cross-origin',
    })
    .send(GIF);
}
