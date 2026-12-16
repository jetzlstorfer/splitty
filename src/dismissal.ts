const day = 86_400_000;

/** "1" hides a prompt for good. Any other positive number is the time in milliseconds when a snooze ends. */
export function dismissalValue(snoozeDays?: number, now = Date.now()): string {
  return snoozeDays ? String(now + snoozeDays * day) : "1";
}

export function isDismissed(value: string | null, now = Date.now()): boolean {
  if (value === null) return false;
  return value === "1" || Number(value) > now;
}
