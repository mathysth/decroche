/** Sons de la charte, fabriqués par le navigateur et seulement quand on appuie : tonalités du clavier et sonnerie */
let audio: AudioContext | undefined;
function open(): AudioContext {
  audio ??= new AudioContext();
  void audio.resume();
  return audio;
}

function play(notes: number[], from: number, long: number, loud: number): void {
  const context = open();
  const start = context.currentTime + from;
  const gain = context.createGain();
  gain.connect(context.destination);
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(loud, start + 0.012);
  gain.gain.setValueAtTime(loud, start + long - 0.03);
  gain.gain.linearRampToValueAtTime(0, start + long);
  for (const note of notes) {
    const oscillator = context.createOscillator();
    oscillator.frequency.value = note;
    oscillator.connect(gain);
    oscillator.start(start);
    oscillator.stop(start + long);
  }
}

const KEYS = '123456789*0#';
const ROWS = [697, 770, 852, 941];
const COLS = [1209, 1336, 1477];
/** Deux fréquences par touche, comme sur un vrai téléphone */
export function tone(key: string): void {
  const at = KEYS.indexOf(key);
  if (at >= 0) play([ROWS[Math.floor(at / 3)]!, COLS[at % 3]!], 0, 0.16, 0.05);
}

/** Deux coups brefs, puis plus rien */
export function ring(): void {
  for (const from of [0, 0.55])
    for (let i = 0; i < 8; i++) play([i % 2 ? 1040 : 1310], from + i * 0.045, 0.045, 0.045);
}
