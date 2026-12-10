export class LoginFailureLimiter {
  constructor({ maxFailures = 10, windowMs = 15 * 60 * 1000, now = Date.now, store } = {}) {
    this.maxFailures = maxFailures;
    this.windowMs = windowMs;
    this.now = now;
    this.store = store;
    this.failures = new Map();
  }

  key(username) {
    return String(username ?? '').trim().toUpperCase().slice(0, 254) || '(empty)';
  }

  async isBlocked(username) {
    const key = this.key(username);
    if (this.store) {
      return this.store.isLoginFailureBlocked(key, this.now(), this.maxFailures);
    }
    const entry = this.failures.get(key);
    if (!entry) return false;
    if (entry.expiresAt <= this.now()) {
      this.failures.delete(key);
      return false;
    }
    return entry.count >= this.maxFailures;
  }

  async recordFailure(username) {
    const key = this.key(username);
    const now = this.now();
    if (this.store) {
      await this.store.recordLoginFailure(key, now, now + this.windowMs);
      return;
    }
    const existing = this.failures.get(key);
    const entry = existing && existing.expiresAt > now
      ? existing
      : { count: 0, expiresAt: now + this.windowMs };
    entry.count++;
    this.failures.delete(key);
    this.failures.set(key, entry);

    // Keep attacker-controlled usernames from growing this map indefinitely.
    if (this.failures.size > 5000) {
      for (const [oldKey, oldEntry] of this.failures) {
        if (oldEntry.expiresAt <= now || this.failures.size > 4000) {
          this.failures.delete(oldKey);
        }
        if (this.failures.size <= 4000) break;
      }
    }
  }

  async clear(username) {
    const key = this.key(username);
    if (this.store) {
      await this.store.clearLoginFailure(key);
      return;
    }
    this.failures.delete(key);
  }
}

export function securityHeaders(_req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
      "img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; " +
      "object-src 'none'; base-uri 'self'; form-action 'self'"
  );
  next();
}
