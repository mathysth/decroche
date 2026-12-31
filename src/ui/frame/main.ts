/**
 * La page isolée d'un module (server/module-frame.ts). Elle attend le code, prépare la langue, puis montre la vue
 * demandée. Tout ce que le module veut du reste de l'application part en message ; ModuleFrame.vue répond.
 */
import type { FromFrame, ToFrame } from '../../shared/module-frame';
import { setupLocale } from '../i18n';
import '../styles/tokens.css';
import '../styles/app.css';
import './frame.css';

/** La seule page qui peut encadrer celle-ci est la nôtre (frame-ancestors) ; ouverte seule, elle ne fait rien */
export const send = (message: FromFrame): void => window.parent.postMessage(message, '*');

type Start = Extract<ToFrame, { type: 'start' }>;
let started = false;
window.addEventListener('message', (event: MessageEvent<ToFrame>) => {
  if (event.source !== window.parent || window.parent === window || started) return;
  if (event.data?.type === 'start') {
    started = true;
    void start(event.data);
  }
});

async function start(message: Start): Promise<void> {
  try {
    // Le kit lit ses libellés en se chargeant : la langue passe avant
    await setupLocale(message.context.locale);
    const { show } = await import('./show');
    show(message.code, message.context);
  } catch (error) {
    send({
      type: 'error',
      message: error instanceof Error ? error.message : String(error),
      where: null,
    });
  }
}

if (window.parent !== window) send({ type: 'ready' });
