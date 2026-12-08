import { AppError } from '../../shared/errors/app-error.js';

export class PortalRateLimit extends AppError {
  constructor(public readonly retryAfter: number) {
    super(429, 'RATE_LIMITED', 'Too many attempts. Try again later.');
  }
}

/** Per-process sliding windows, bounded even for arbitrary submitted email addresses. */
class WindowLimit {
  private readonly entries = new Map<string, number[]>();
  private sweepAt = 0;

  constructor(
    private readonly maximum: number,
    private readonly durationMs: number,
  ) {}

  take(key: string) {
    const now = Date.now();
    const cutoff = now - this.durationMs;
    if (now >= this.sweepAt) {
      for (const [entry, times] of this.entries) {
        if (times.at(-1)! <= cutoff) this.entries.delete(entry);
      }
      this.sweepAt = now + 60_000;
    }
    const times = (this.entries.get(key) ?? []).filter((time) => time > cutoff);
    if (times.length >= this.maximum)
      throw new PortalRateLimit(
        Math.max(1, Math.ceil((times[0]! - cutoff) / 1000)),
      );
    if (!this.entries.has(key) && this.entries.size >= 10_000)
      throw new PortalRateLimit(60);
    times.push(now);
    this.entries.set(key, times);
  }
}

export function createPortalLimits(mailBudget: number) {
  const ip = new WindowLimit(10, 15 * 60_000);
  const email = new WindowLimit(5, 15 * 60_000);
  const minute = new WindowLimit(1, 60_000);
  const hour = new WindowLimit(5, 3_600_000);
  const issuer = new WindowLimit(10, 3_600_000);
  const provider = new WindowLimit(mailBudget, 3_600_000);
  return {
    credentials(address: string, recipient: string) {
      ip.take(address);
      email.take(recipient);
    },
    mailRequest(
      recipient: string,
      purpose: 'verification' | 'reset' | 'invitation',
    ) {
      minute.take(purpose + ':' + recipient);
      hour.take(recipient);
    },
    invitation(actorId: string) {
      issuer.take(actorId);
    },
    submission() {
      provider.take('smtp');
    },
  };
}
