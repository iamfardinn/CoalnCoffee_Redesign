import Redis from "ioredis";

interface MemoryEntry {
  value: string;
  expiresAt: number | null;
}

class MemoryStore {
  private kv = new Map<string, MemoryEntry>();
  private zsets = new Map<string, Map<string, number>>();
  private zsetExpiry = new Map<string, number>();

  private cleanupKey(key: string) {
    const entry = this.kv.get(key);
    if (entry && entry.expiresAt !== null && entry.expiresAt <= Date.now()) {
      this.kv.delete(key);
    }
  }

  async get(key: string): Promise<string | null> {
    this.cleanupKey(key);
    return this.kv.get(key)?.value ?? null;
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    this.kv.set(key, {
      value,
      expiresAt: ttlSeconds ? Date.now() + ttlSeconds * 1000 : null,
    });
  }

  async del(key: string): Promise<void> {
    this.kv.delete(key);
  }

  async incrWithExpiry(key: string, ttlSeconds: number): Promise<number> {
    this.cleanupKey(key);
    const existing = this.kv.get(key);
    const next = existing ? Number(existing.value) + 1 : 1;
    this.kv.set(key, {
      value: String(next),
      expiresAt: existing?.expiresAt ?? Date.now() + ttlSeconds * 1000,
    });
    return next;
  }

  async zaddMax(key: string, member: string, score: number, ttlSeconds: number): Promise<void> {
    const exp = this.zsetExpiry.get(key);
    if (exp && exp <= Date.now()) {
      this.zsets.delete(key);
      this.zsetExpiry.delete(key);
    }
    let set = this.zsets.get(key);
    if (!set) {
      set = new Map();
      this.zsets.set(key, set);
    }
    const prev = set.get(member) ?? -Infinity;
    if (score > prev) {
      set.set(member, score);
    }
    this.zsetExpiry.set(key, Date.now() + ttlSeconds * 1000);
  }

  async zrevrangeWithScores(key: string, limit = 10): Promise<Array<{ member: string; score: number }>> {
    const exp = this.zsetExpiry.get(key);
    if (exp && exp <= Date.now()) {
      this.zsets.delete(key);
      this.zsetExpiry.delete(key);
      return [];
    }
    const set = this.zsets.get(key);
    if (!set) return [];
    return Array.from(set.entries())
      .map(([member, score]) => ({ member, score }))
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }
}

const globalForStore = globalThis as unknown as {
  __cafeMemStore?: MemoryStore;
  __cafeRedisClient?: Redis | null;
};

const memStore = globalForStore.__cafeMemStore ?? new MemoryStore();
globalForStore.__cafeMemStore = memStore;

let warnedAboutFallback = false;

/**
 * Rate limits and code locks fall back to this process's memory when Redis is
 * missing or down. That's fine for one dev server, but limits then reset on
 * every restart and differ between processes, so say so once in the log.
 */
function noteFallback(reason: string) {
  if (warnedAboutFallback) return;
  warnedAboutFallback = true;
  console.warn(
    `[store] ${reason}: rate limits and table-code locks are kept in memory, so they reset on restart and are not shared between processes.`
  );
}

function getRedisClient(): Redis | null {
  const url = process.env.REDIS_URL?.trim();
  if (!url) {
    if (process.env.NODE_ENV === "production") noteFallback("REDIS_URL is not set");
    return null;
  }
  if (globalForStore.__cafeRedisClient !== undefined) {
    return globalForStore.__cafeRedisClient;
  }
  try {
    const client = new Redis(url, {
      maxRetriesPerRequest: 1,
      enableReadyCheck: false,
      lazyConnect: true,
    });
    client.on("error", () => noteFallback("Redis is unreachable"));
    globalForStore.__cafeRedisClient = client;
    return client;
  } catch {
    globalForStore.__cafeRedisClient = null;
    noteFallback("Redis client could not start");
    return null;
  }
}

export const store = {
  async get(key: string): Promise<string | null> {
    const redis = getRedisClient();
    if (redis) {
      try {
        return await redis.get(key);
      } catch {
        noteFallback("Redis is unreachable");
      }
    }
    return memStore.get(key);
  },

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    const redis = getRedisClient();
    if (redis) {
      try {
        if (ttlSeconds) {
          await redis.set(key, value, "EX", ttlSeconds);
        } else {
          await redis.set(key, value);
        }
        return;
      } catch {
        noteFallback("Redis is unreachable");
      }
    }
    await memStore.set(key, value, ttlSeconds);
  },

  async del(key: string): Promise<void> {
    const redis = getRedisClient();
    if (redis) {
      try {
        await redis.del(key);
        return;
      } catch {
        noteFallback("Redis is unreachable");
      }
    }
    await memStore.del(key);
  },

  /**
   * Add 1 and return the new count. The key gets its expiry in the same atomic
   * step it is created (SET NX EX, then INCR inside MULTI), so a crash can never
   * leave a counter that lives forever and locks someone out for good.
   */
  async incrWithExpiry(key: string, ttlSeconds: number): Promise<number> {
    const redis = getRedisClient();
    if (redis) {
      try {
        const result = await redis.multi().set(key, "0", "EX", ttlSeconds, "NX").incr(key).exec();
        const incr = result?.[1];
        if (incr && !incr[0]) return Number(incr[1]);
      } catch {
        noteFallback("Redis is unreachable");
      }
    }
    return memStore.incrWithExpiry(key, ttlSeconds);
  },

  async zaddMax(key: string, member: string, score: number, ttlSeconds: number): Promise<void> {
    const redis = getRedisClient();
    if (redis) {
      try {
        await redis.multi().zadd(key, "GT", score, member).expire(key, ttlSeconds).exec();
        return;
      } catch {
        noteFallback("Redis is unreachable");
      }
    }
    await memStore.zaddMax(key, member, score, ttlSeconds);
  },

  async zrevrangeWithScores(key: string, limit = 10): Promise<Array<{ member: string; score: number }>> {
    const redis = getRedisClient();
    if (redis) {
      try {
        const raw = await redis.zrevrange(key, 0, limit - 1, "WITHSCORES");
        const out: Array<{ member: string; score: number }> = [];
        for (let i = 0; i < raw.length; i += 2) {
          out.push({ member: raw[i], score: Number(raw[i + 1]) });
        }
        return out;
      } catch {
        noteFallback("Redis is unreachable");
      }
    }
    return memStore.zrevrangeWithScores(key, limit);
  },
};
