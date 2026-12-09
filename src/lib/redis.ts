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

function getRedisClient(): Redis | null {
  const url = process.env.REDIS_URL?.trim();
  if (!url) return null;
  if (globalForStore.__cafeRedisClient !== undefined) {
    return globalForStore.__cafeRedisClient;
  }
  try {
    const client = new Redis(url, {
      maxRetriesPerRequest: 1,
      enableReadyCheck: false,
      lazyConnect: true,
    });
    client.on("error", () => {
      // Fall back silently to memory store when local Redis isn't running
    });
    globalForStore.__cafeRedisClient = client;
    return client;
  } catch {
    globalForStore.__cafeRedisClient = null;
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
        // fallback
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
        // fallback
      }
    }
    await memStore.set(key, value, ttlSeconds);
  },

  async incrWithExpiry(key: string, ttlSeconds: number): Promise<number> {
    const redis = getRedisClient();
    if (redis) {
      try {
        const count = await redis.incr(key);
        if (count === 1) {
          await redis.expire(key, ttlSeconds);
        }
        return count;
      } catch {
        // fallback
      }
    }
    return memStore.incrWithExpiry(key, ttlSeconds);
  },

  async zaddMax(key: string, member: string, score: number, ttlSeconds: number): Promise<void> {
    const redis = getRedisClient();
    if (redis) {
      try {
        await redis.zadd(key, "GT", score, member);
        await redis.expire(key, ttlSeconds);
        return;
      } catch {
        // fallback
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
        // fallback
      }
    }
    return memStore.zrevrangeWithScores(key, limit);
  },
};
