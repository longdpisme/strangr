/** Tells the user about new messages while the tab is hidden. */

const SOUND_KEY = "strangr.sound";

export function isSoundOn(): boolean {
  return localStorage.getItem(SOUND_KEY) !== "false";
}

export function setSound(on: boolean): void {
  localStorage.setItem(SOUND_KEY, String(on));
}

/** "(2) strangr", or the title itself with nothing unread. */
export function titleWithCount(title: string, unread: number): string {
  return unread > 0 ? `(${unread}) ${title}` : title;
}

let audio: AudioContext | undefined;

/** A short soft "ting", made on the spot so that there is no file to load. */
export function playTing(): void {
  try {
    audio ??= new AudioContext();
    const start = audio.currentTime;
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.frequency.value = 880;
    volume.gain.setValueAtTime(0.15, start);
    volume.gain.exponentialRampToValueAtTime(0.001, start + 0.3);
    tone.connect(volume).connect(audio.destination);
    tone.start(start);
    tone.stop(start + 0.3);
  } catch {
    // Some browsers refuse sound before the user touched the page.
  }
}
