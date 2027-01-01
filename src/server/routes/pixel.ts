/**
 * Image of a pixel in sent e-mails, requested by the client's mail app: public, and reveals nothing of what it knows
 */
import type { Request, Response } from 'express';

import { recordOpen } from '../services/outbox/tracking.js';

const GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');

export function pixel(req: Request, res: Response): void {
  try {
    if (req.method === 'GET') recordOpen(String(req.params.token), req.get('user-agent'));
  } catch (error) {
    // Database busy…: one open fewer, never a broken image on the client's side
    console.log(
      `[decroche] ouverture non notée : ${error instanceof Error ? error.message : error}`,
    );
  }
  res
    .set({
      'Content-Type': 'image/gif',
      'Cache-Control': 'no-store, no-cache, must-revalidate, private',
      // Webmail clients display it from their own address
      'Cross-Origin-Resource-Policy': 'cross-origin',
    })
    .send(GIF);
}
