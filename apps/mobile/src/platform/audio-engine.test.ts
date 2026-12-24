import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Song } from '@sonora/types';

const native = vi.hoisted(() => ({ status: (_: object) => undefined as void, replace: vi.fn(), play: vi.fn(), pause: vi.fn(), seekTo: vi.fn(async () => undefined) }));
vi.mock('react-native', () => ({ Platform: { OS: 'android', Version: 30 }, PermissionsAndroid: {} }));
vi.mock('expo-audio', () => ({
  setAudioModeAsync: async () => undefined,
  createAudioPlayer: () => ({ ...native, addListener: (_: string, cb: (s: object) => void) => (native.status = cb), setActiveForLockScreen: () => undefined, updateLockScreenMetadata: () => undefined }),
}));
vi.mock('@sonora/core', () => ({ tryGetNavidrome: () => null }));

import { ExpoAudioEngine } from './audio-engine';

const song = { id: '1', title: 'A', artist: 'B', artists: [], duration: 100, starred: false } as Song;
const base = { isLoaded: true, playing: true, isBuffering: false, didJustFinish: false, currentTime: 0, duration: 100, error: null };

describe('mobile audio engine', () => {
  const seen: string[] = [];
  const start = () => {
    const engine = new ExpoAudioEngine();
    engine.setListener({ onStatus: (s) => void seen.push(s), onTime: () => undefined });
    engine.load('http://x/1', { autoplay: true, song });
    return engine;
  };
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    seen.length = 0;
  });
  afterEach(() => vi.useRealTimers());

  it('continues from the same place after a dropped connection', () => {
    start();
    native.status({ ...base, currentTime: 42 });
    native.status({ ...base, playing: false, isLoaded: false, error: 'Source error' });
    expect(seen.at(-1)).toBe('buffering');
    vi.advanceTimersByTime(2000);
    expect(native.replace).toHaveBeenCalledTimes(2);
    native.status({ ...base, playing: true });
    expect(native.seekTo).toHaveBeenLastCalledWith(42);
    expect(seen.at(-1)).toBe('playing');
  });

  it('reports the error when trying again does not help', () => {
    start();
    for (let i = 0; i < 3; i++) {
      native.status({ ...base, playing: false, isLoaded: false, error: 'HTTP 404' });
      vi.advanceTimersByTime(5000);
    }
    expect(native.replace).toHaveBeenCalledTimes(3);
    expect(seen.at(-1)).toBe('error');
  });

  it('does not start again when paused while waiting to retry', () => {
    const engine = start();
    native.status({ ...base, playing: false, isLoaded: false, error: 'Source error' });
    engine.pause();
    native.play.mockClear();
    vi.advanceTimersByTime(5000);
    expect(native.play).not.toHaveBeenCalled();
    expect(seen.at(-1)).toBe('paused');
  });
});
