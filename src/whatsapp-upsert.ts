const catchUpMs = 5 * 60_000;
const clockSkewMs = 60_000;
const maxRecoveredAgeMs = 30 * 60_000;
export const reconnectDrainMs = 90_000;

export function reconnectWindow(from: number | undefined, now: number) {
  if (from !== undefined && Number.isFinite(from) && from > 0 && from <= now) {
    return { from, until: now + reconnectDrainMs };
  }
}

/** Only a known outage expands the live window for offline append events. */
export function classifyWhatsAppUpsert(type: 'notify' | 'append', fromMe: boolean, timestamp: number, receivedAt: number,
  recovery?: { from: number; until: number }) {
  if (type === 'notify') return 'live';
  const sentAt = timestamp * 1000;
  const age = receivedAt - sentAt;
  if (fromMe || !Number.isFinite(age) || age < -clockSkewMs) return 'history';
  if (age <= catchUpMs) return 'live';
  if (recovery && receivedAt <= recovery.until && sentAt >= recovery.from - clockSkewMs && age <= maxRecoveredAgeMs) return 'recovered';
  return 'history';
}
