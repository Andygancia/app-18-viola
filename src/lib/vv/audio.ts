export type AudioPref = "on" | "off";

const KEY = "vv18-audio";

/** The guest's sound preference, saved on this device. Default "on"; never throws. */
export function getAudioPref(): AudioPref {
  try {
    return localStorage.getItem(KEY) === "off" ? "off" : "on";
  } catch {
    // No storage (server, private mode, blocked site data).
    return "on";
  }
}

export function setAudioPref(v: AudioPref): void {
  try {
    localStorage.setItem(KEY, v);
  } catch {
    // Without storage the choice only lasts for this visit.
  }
}
