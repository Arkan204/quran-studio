/** Keeps the values that were used last, as long as they do not weigh too much together. */
export class Recent<T> {
  private readonly kept = new Map<string, { value: T; weight: number }>();
  private total = 0;

  constructor(
    private readonly most: number,
    private readonly weigh: (value: T) => number = () => 1
  ) {}

  /** The value for this key, made anew when it is not here any more. */
  get(key: string, make: () => T): T {
    const entry = this.kept.get(key) ?? this.add(make());
    this.kept.delete(key); // a Map keeps the order of adding, so the newest has to be added again
    this.kept.set(key, entry);
    for (const [old, { weight }] of this.kept) {
      if (this.total <= this.most || old === key) break;
      this.kept.delete(old);
      this.total -= weight;
    }
    return entry.value;
  }

  private add(value: T): { value: T; weight: number } {
    const weight = this.weigh(value);
    this.total += weight;
    return { value, weight };
  }
}
