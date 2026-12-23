import { messageOf } from './errors';
import { fetchSample } from './sound/recite';
import type { Reciter } from './types';

/** Lets the person hear a reciter before choosing: he recites the first chosen verse, and further ones when it is short. */
class Sample {
  key = $state('');
  loading = $state(false);
  /** Why the last one cannot be heard. */
  problem = $state('');

  #audio = new Audio();
  #url = '';
  #stop = new AbortController();

  constructor() {
    this.#audio.onended = () => this.stop();
    this.#audio.onerror = () => this.key && this.stop();
  }

  async toggle(reciter: Reciter, surah: number, ayah: number): Promise<void> {
    const same = this.key === reciter.key;
    this.stop();
    if (same) return;
    this.key = reciter.key;
    this.loading = true;
    this.#stop = new AbortController();
    const { signal } = this.#stop;
    try {
      const blob = await fetchSample(reciter, surah, ayah, signal);
      signal.throwIfAborted();
      this.#url = URL.createObjectURL(blob);
      this.#audio.src = this.#url;
      await this.#audio.play();
      this.loading = false;
    } catch (error) {
      if (signal.aborted) return;
      this.stop();
      this.problem = messageOf(error);
    }
  }

  stop(): void {
    this.#stop.abort();
    this.#audio.pause();
    this.#audio.removeAttribute('src');
    this.#audio.load(); // lets go of the sound, and in Safari allows a player that is touched by a click to begin later
    URL.revokeObjectURL(this.#url);
    this.#url = '';
    this.key = '';
    this.loading = false;
    this.problem = '';
  }
}

export const sample = new Sample();
