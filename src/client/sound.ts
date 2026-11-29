import type { MatchEvent } from '../game/match';

let context: AudioContext | null = null;

const audio = (): AudioContext => {
  context ??= new AudioContext();
  return context;
};

const tone = (frequency: number, duration: number, volume: number, type: OscillatorType = 'sine'): void => {
  const ctx = audio();
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = type;
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(volume, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
  oscillator.connect(gain).connect(ctx.destination);
  oscillator.start();
  oscillator.stop(ctx.currentTime + duration);
};

export const playEvents = (events: MatchEvent[]): void => {
  for (const event of events) {
    if (event.type === 'kick') tone(140 + event.level * 70, 0.12, 0.25, 'triangle');
    if (event.type === 'bounce') tone(320, 0.05, 0.08, 'square');
    if (event.type === 'goal') [523, 659, 784].forEach((f, i) => setTimeout(() => tone(f, 0.25, 0.2), i * 120));
    if (event.type === 'end') tone(392, 0.6, 0.2, 'sawtooth');
  }
};
