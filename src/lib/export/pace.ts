type Side = 'sound' | 'picture';

/**
 * Keeps the sound and the picture about equally far. The file holds them side by side, so whatever is far ahead has to
 * wait in memory, and the sound of two hours is quicker made than its picture.
 */
export class Pace {
  private readonly at: Record<Side, number> = { sound: 0, picture: 0 };
  private waiting: (() => void)[] = [];

  /** `lead`: how many seconds one side may be ahead. */
  constructor(private readonly lead: number) {}

  /** Tells how far one side is, and waits while it is too far ahead. */
  async reached(side: Side, seconds: number): Promise<void> {
    this.set(side, seconds);
    while (seconds > Math.min(this.at.sound, this.at.picture) + this.lead) {
      await new Promise<void>((go) => this.waiting.push(go));
    }
  }

  /** Nobody has to wait for this side any more. */
  finished(side: Side): void {
    this.set(side, Infinity);
  }

  private set(side: Side, seconds: number): void {
    this.at[side] = seconds;
    for (const go of this.waiting.splice(0)) go();
  }
}
