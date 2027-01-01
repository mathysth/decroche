/**
 * The isolated page of a module (server/module-frame.ts). It waits for the code, prepares the language, then shows the
 * requested view. Everything the module wants from the rest of the application goes out as a message; ModuleFrame.vue
 * answers.
 */
import type { FromFrame, ToFrame } from '../../shared/module-frame';
import { setupLocale } from '../i18n';
import '../styles/tokens.css';
import '../styles/app.css';
import './frame.css';

/** The only page that can frame this one is ours (frame-ancestors); opened on its own, it does nothing */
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
    // The kit reads its labels as it loads: the language comes first
    await setupLocale(message.context.locale);
    const { show } = await import('./show');
    show(message);
  } catch (error) {
    send({
      type: 'error',
      message: error instanceof Error ? error.message : String(error),
      where: null,
    });
  }
}

if (window.parent !== window) send({ type: 'ready' });
