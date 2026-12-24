import type { KeyValueStorage } from './platform';

/** Characters per stored piece: well under Android's 2 MB limit for reading one database row. */
export const CHUNK_SIZE = 300_000;
const HEADER = '\u0001chunks:';

/**
 * Key-value storage for phones on top of AsyncStorage:
 * - long values (a queue of a thousand songs, many downloads) are split into
 *   pieces, because Android can write a row over 2 MB but never read it back;
 * - while a key is being written only the newest value waits, so frequent
 *   updates don't pile up;
 * - a failed read or write is reported and treated as "nothing stored" instead
 *   of stopping the app from starting.
 */
export function createChunkedStorage(base: KeyValueStorage, chunkSize = CHUNK_SIZE) {
  /** newest value (null: remove) not written yet */
  const pending = new Map<string, string | null>();
  const running = new Map<string, Promise<void>>();

  const parse = (raw: string | null | undefined) => {
    if (!raw?.startsWith(HEADER)) return null;
    const [count, generation] = raw.slice(HEADER.length).split(':').map(Number);
    return { count: count ?? 0, generation: generation ?? 0 };
  };
  const piece = (key: string, generation: number, i: number) => `${key}#${generation}.${i}`;

  const split = (value: string): string[] => {
    const parts: string[] = [];
    for (let at = 0; at < value.length; ) {
      let end = Math.min(value.length, at + chunkSize);
      // never cut a character made of two code units (emoji) in half
      const last = value.charCodeAt(end - 1);
      if (end < value.length && end - at > 1 && last >= 0xd800 && last <= 0xdbff) end--;
      parts.push(value.slice(at, end));
      at = end;
    }
    return parts;
  };

  const write = async (key: string, value: string | null) => {
    const old = parse(await base.getItem(key));
    if (value === null) await base.removeItem(key);
    else if (value.length <= chunkSize) await base.setItem(key, value);
    else {
      // new pieces go next to the old ones and the header switches over last: a kill half-way loses nothing
      const generation = old ? 1 - old.generation : 0;
      const parts = split(value);
      for (const [i, part] of parts.entries()) await base.setItem(piece(key, generation, i), part);
      await base.setItem(key, `${HEADER}${parts.length}:${generation}`);
    }
    if (old) for (let i = 0; i < old.count; i++) await base.removeItem(piece(key, old.generation, i));
  };

  const flush = (key: string): Promise<void> => {
    const active = running.get(key);
    if (active) return active;
    const run = (async () => {
      while (pending.has(key)) {
        const value = pending.get(key)!;
        try {
          await write(key, value);
        } catch (err) {
          console.warn(`storage: could not save ${key}`, err);
        }
        // a newer value may have arrived meanwhile
        if (pending.get(key) === value) pending.delete(key);
      }
    })().finally(() => running.delete(key));
    running.set(key, run);
    return run;
  };

  return {
    async getItem(key: string): Promise<string | null> {
      if (pending.has(key)) return pending.get(key)!;
      try {
        const raw = (await base.getItem(key)) ?? null;
        const header = parse(raw);
        if (!header) return raw;
        const parts = await Promise.all(Array.from({ length: header.count }, (_, i) => base.getItem(piece(key, header.generation, i))));
        return parts.some((p) => p == null) ? null : parts.join('');
      } catch (err) {
        console.warn(`storage: could not read ${key}`, err);
        return null;
      }
    },
    setItem(key: string, value: string): Promise<void> {
      pending.set(key, value);
      return flush(key);
    },
    removeItem(key: string): Promise<void> {
      pending.set(key, null);
      return flush(key);
    },
  };
}
