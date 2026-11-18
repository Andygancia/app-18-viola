const timeFmt = new Intl.DateTimeFormat("it-IT", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Rome",
});

/** ISO timestamp -> "HH:MM" in Europe/Rome. */
export const formatTime = (iso: string) => timeFmt.format(new Date(iso));
