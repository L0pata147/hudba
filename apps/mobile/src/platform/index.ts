import { Platform } from 'react-native';
import { bootstrapSonora, playerStore, sessionStore, setAudioEngine, startQueueSync } from '@sonora/core';
import { asyncStorage, secureStorage } from './storage';
import { ExpoAudioEngine } from './audio-engine';
import { createFileSystemOfflineAdapter } from './offline';

let started = false;

export async function initPlatform(): Promise<void> {
  if (started) return;
  started = true;
  try {
    await bootstrapSonora({
      storage: asyncStorage,
      secureStorage,
      offline: createFileSystemOfflineAdapter(),
      clientName: 'Overtone',
      platform: Platform.OS === 'ios' ? 'ios' : 'android',
    });
  } catch (err) {
    // unreadable saved data must not leave the app without a player
    console.warn('start-up', err);
    sessionStore.setState({ hydrated: true });
  }
  // The phone's own buttons set the volume; the app has no volume control to undo a lower one.
  playerStore.setState({ volume: 1, muted: false });
  setAudioEngine(new ExpoAudioEngine());
  startQueueSync();
}
