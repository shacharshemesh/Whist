/** Counts attempts per key (an IP address) in a sliding window, to slow down password guessing. */
export class AttemptLimiter {
  private attempts = new Map<string, number[]>();

  constructor(
    private max: number,
    private windowMs: number,
  ) {}

  /** False once the key has used up its attempts for now. */
  allowed(key: string, now = Date.now()) {
    return this.recent(key, now).length < this.max;
  }

  record(key: string, now = Date.now()) {
    this.attempts.set(key, [...this.recent(key, now), now]);
    // Forget keys that have gone quiet, so the map doesn't grow forever.
    if (this.attempts.size > 10_000) {
      for (const [k] of this.attempts) if (!this.recent(k, now).length) this.attempts.delete(k);
    }
  }

  private recent(key: string, now: number) {
    return (this.attempts.get(key) ?? []).filter((time) => now - time < this.windowMs);
  }
}
