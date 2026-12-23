/** Seconds between the clock and the player above which the clock jumps instead of closing the gap slowly. */
const JUMP = 0.08;
/** Seconds in which most of a smaller gap closes. */
const SETTLE = 0.25;
/** Milliseconds without news after which the player stands still, for example because the computer is busy. */
const STUCK = 300;

/**
 * Players tell their time in steps, some only every 50 ms. This clock runs smoothly between them, so a picture that
 * follows it does not shake.
 */
export class Clock {
  #time = 0;
  /** The last different time that the player told, and when: milliseconds of the page. */
  #told: number | null = null;
  #toldAt = 0;
  #at = 0;
  #moving = false;

  /** The clock starts anew with the next look: after a pause, a jump or a change of speed. */
  reset(): void {
    this.#told = null;
    this.#moving = false;
  }

  /** `told` is the time of the player, `now` the time of the page in milliseconds, `rate` the speed. */
  look(told: number, now: number, rate: number): number {
    const news = told !== this.#told;
    // The player counts from the moment the sound is really heard, a little after play().
    if (!this.#moving) this.#time = told;
    else this.#run(told, news, (now - this.#at) / 1000, now, rate);
    this.#moving ||= news && this.#told !== null;
    if (news) this.#toldAt = now;
    this.#told = told;
    this.#at = now;
    return this.#time;
  }

  #run(told: number, news: boolean, seconds: number, now: number, rate: number): void {
    if (!news && now - this.#toldAt > STUCK) return;
    const next = this.#time + seconds * rate;
    const gap = told - next;
    if (!news) this.#time = next;
    else if (Math.abs(gap) > JUMP) this.#time = told;
    else this.#time = Math.max(this.#time, next + gap * (1 - Math.exp(-seconds / SETTLE)));
  }
}
