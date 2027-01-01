import { useEffect } from "react";
import { create } from "zustand";

const MUSIC_STORAGE_KEY = "music";
const LOOP_START = 0.25; // The file repeats from here, see scripts/calm-strings.js.
const LOOP_SECONDS = 64;
const VOLUME = 0.5;

interface MusicState {
  on: boolean;
  setOn: (on: boolean) => void;
}

export const useMusic = create<MusicState>((set) => ({
  on: localStorage.getItem(MUSIC_STORAGE_KEY) !== "off",
  setOn: (on) => {
    localStorage.setItem(MUSIC_STORAGE_KEY, on ? "on" : "off");
    set({ on });
  },
}));

async function play(context: AudioContext) {
  const file = await fetch(new URL("../assets/calm-strings.m4a", import.meta.url));
  const source = context.createBufferSource();
  source.buffer = await context.decodeAudioData(await file.arrayBuffer());
  source.loop = true;
  source.loopStart = LOOP_START;
  source.loopEnd = LOOP_START + LOOP_SECONDS;
  const volume = context.createGain();
  volume.gain.setValueAtTime(0, context.currentTime);
  volume.gain.linearRampToValueAtTime(VOLUME, context.currentTime + 4);
  source.connect(volume).connect(context.destination);
  source.start(0, LOOP_START);
}

/** Plays the music while it is on and the tab is in view. */
export function useMusicPlayer() {
  const on = useMusic((state) => state.on);

  useEffect(() => {
    if (!on) return;
    let context: AudioContext | undefined;

    // Browsers allow sound only after a tap or a key.
    const start = () => {
      if (document.hidden) return;
      if (!context) {
        const fresh = new AudioContext();
        context = fresh;
        play(fresh).catch((error) => {
          console.warn("The music did not start, the next tap tries again", error);
          if (context !== fresh) return;
          context = undefined;
          fresh.close();
        });
      }
      context.resume().catch(() => {});
    };
    const followTab = () => {
      if (document.hidden) context?.suspend();
      else context?.resume();
    };

    if (navigator.userActivation?.hasBeenActive) start();
    document.addEventListener("click", start);
    document.addEventListener("keydown", start);
    document.addEventListener("visibilitychange", followTab);
    return () => {
      document.removeEventListener("click", start);
      document.removeEventListener("keydown", start);
      document.removeEventListener("visibilitychange", followTab);
      context?.close();
      context = undefined;
    };
  }, [on]);
}
