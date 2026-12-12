/** Fixed-size ring buffer of samples with allocation-free percentile queries (sorted scratch reused). */
export class RollingSamples {
  private readonly data: Float64Array;
  private readonly scratch: Float64Array;
  private count = 0;
  private head = 0;

  constructor(readonly capacity: number) {
    this.data = new Float64Array(capacity);
    this.scratch = new Float64Array(capacity);
  }

  push(v: number): void {
    this.data[this.head] = v;
    this.head = (this.head + 1) % this.capacity;
    if (this.count < this.capacity) this.count++;
  }

  get size(): number {
    return this.count;
  }

  clear(): void {
    this.count = 0;
    this.head = 0;
  }

  /** Nearest-rank percentile, p in [0, 100]. Returns 0 when empty. */
  percentile(p: number): number {
    const n = this.count;
    if (n === 0) return 0;
    const s = this.scratch.subarray(0, n);
    s.set(this.data.subarray(0, n));
    s.sort();
    const rank = Math.min(n - 1, Math.max(0, Math.ceil((p / 100) * n) - 1));
    return s[rank] ?? 0;
  }

  mean(): number {
    if (this.count === 0) return 0;
    let sum = 0;
    for (let i = 0; i < this.count; i++) sum += this.data[i] ?? 0;
    return sum / this.count;
  }

  max(): number {
    let m = 0;
    for (let i = 0; i < this.count; i++) m = Math.max(m, this.data[i] ?? 0);
    return m;
  }
}
