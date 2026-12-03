import { useSyncExternalStore } from 'react';
import { AudioSettings, soundEngine } from './soundEngine';

/** Live audio toggle state (engine / bgm / sfx), shared with the sound engine and saved in localStorage. */
export function useAudioSettings(): AudioSettings {
  return useSyncExternalStore(soundEngine.subscribe, soundEngine.getSettings, soundEngine.getSettings);
}
