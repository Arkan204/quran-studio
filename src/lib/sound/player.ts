import { Clock } from './clock.ts';
import { SoundError } from './error.ts';

const SLOWEST = 0.5;
const FASTEST = 2;

/** Plays a sound and knows its exact second. The browser reads the blob in pieces, so hours of sound need no memory. */
export class Player {
  /** Called when the sound has played to its end. */
  onend: (() => void) | null = null;

  readonly #audio = new Audio();
  readonly #clock = new Clock();
  readonly #gone = new AbortController();
  #url = '';
  /** Where the sound should go, as long as the browser is still on its way. */
  #wanted: number | null = null;
  #asked = 0;

  constructor() {
    const on = (event: keyof HTMLMediaElementEventMap, run: () => void): void =>
      this.#audio.addEventListener(event, run, { signal: this.#gone.signal });
    this.#audio.preload = 'auto';
    this.#audio.preservesPitch = true;
    on('loadedmetadata', () => this.#go());
    on('seeked', () => this.#arrive());
    on('ended', () => this.onend?.());
    for (const event of ['play', 'pause', 'waiting', 'playing'] as const) on(event, () => this.#clock.reset());
  }

  load(blob: Blob): void {
    this.#clear();
    this.#url = URL.createObjectURL(blob);
    this.#audio.src = this.#url;
  }

  /**
   * Resolves when the sound plays, and also when the browser refuses because it wants a tap first: `playing` tells
   * which. Throws a SoundError when it cannot play the sound at all.
   */
  async play(): Promise<void> {
    try {
      await this.#audio.play();
    } catch (cause) {
      const name = cause instanceof DOMException ? cause.name : '';
      // AbortError: pause() or load() came before the sound began.
      if (name !== 'NotAllowedError' && name !== 'AbortError') throw new SoundError('broken', 'player', { cause });
    }
  }

  pause(): void {
    this.#audio.pause();
  }

  /** Jumps to a second. Many jumps in a row are fine: the browser gets the next one when it has finished the last. */
  seek(t: number): void {
    const end = this.#audio.duration || Infinity;
    this.#wanted = Math.min(end, Math.max(0, t));
    this.#clock.reset();
    this.#go();
  }

  /** The second that is heard now, smooth enough for every picture of a video. */
  get time(): number {
    if (this.#wanted !== null) return this.#wanted;
    const told = this.#audio.currentTime;
    if (!this.playing) return told;
    return Math.min(this.#audio.duration || Infinity, this.#clock.look(told, performance.now(), this.rate));
  }

  get playing(): boolean {
    return !this.#audio.paused && !this.#audio.ended;
  }

  /** Speed, 0.5 to 2. The voice keeps its pitch. */
  get rate(): number {
    return this.#audio.playbackRate;
  }

  set rate(rate: number) {
    const speed = Math.min(FASTEST, Math.max(SLOWEST, rate));
    this.#audio.defaultPlaybackRate = speed; // load() goes back to this one
    this.#audio.playbackRate = speed;
    this.#clock.reset();
  }

  /** 0 to 1. On an iPhone only its own buttons can change it. */
  set volume(volume: number) {
    this.#audio.volume = volume;
  }

  destroy(): void {
    this.#gone.abort();
    this.onend = null;
    this.#clear();
    this.#audio.load(); // lets go of the sound
  }

  #clear(): void {
    this.#audio.pause();
    this.#audio.removeAttribute('src');
    URL.revokeObjectURL(this.#url);
    this.#url = '';
    this.#wanted = null;
    this.#clock.reset();
  }

  #go(): void {
    if (this.#wanted === null || this.#audio.seeking || this.#audio.readyState === HTMLMediaElement.HAVE_NOTHING) return;
    this.#asked = this.#wanted;
    this.#audio.currentTime = this.#asked;
  }

  #arrive(): void {
    if (this.#wanted === this.#asked) this.#wanted = null;
    this.#clock.reset();
    this.#go();
  }
}
