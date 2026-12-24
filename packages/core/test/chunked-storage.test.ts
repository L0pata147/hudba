import { describe, expect, it, vi } from 'vitest';
import { createChunkedStorage } from '../src/chunked-storage';
import { createMemoryStorage } from '../src/platform';

describe('chunked storage', () => {
  it('splits long values and reads them back, also with emoji on the border', async () => {
    const base = createMemoryStorage();
    const s = createChunkedStorage(base, 10);
    const value = 'abcdefghi🎵klmnopqrs🎵uvwxyz';
    await s.setItem('k', value);
    expect(Object.values(base.dump()).every((v) => v.length <= 20)).toBe(true);
    expect(await createChunkedStorage(base, 10).getItem('k')).toBe(value);
    await s.setItem('k', value.toUpperCase());
    expect(await s.getItem('k')).toBe(value.toUpperCase());
    await s.setItem('k', 'short');
    expect(base.dump()).toEqual({ k: 'short' });
    await s.setItem('k', value);
    await s.removeItem('k');
    expect(base.dump()).toEqual({});
  });

  it('writes only the newest of many quick updates', async () => {
    const base = createMemoryStorage();
    const set = vi.spyOn(base, 'setItem');
    const s = createChunkedStorage(base);
    await Promise.all(Array.from({ length: 50 }, (_, i) => s.setItem('k', String(i))));
    expect(await s.getItem('k')).toBe('49');
    expect(set.mock.calls.length).toBeLessThanOrEqual(2);
  });

  it('survives a broken read (Android: row too big)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const s = createChunkedStorage({ ...createMemoryStorage(), getItem: () => Promise.reject(new Error('Row too big')) });
    expect(await s.getItem('k')).toBeNull();
    warn.mockRestore();
  });
});
