const catchUpMs = 5 * 60_000;
const clockSkewMs = 60_000;

/** WhatsApp can deliver new direct messages as append events after a brief interruption. */
export function isHistoricalUpsert(type: 'notify' | 'append', fromMe: boolean, timestamp: number, receivedAt: number) {
  if (type === 'notify') return false;
  const age = receivedAt - timestamp * 1000;
  return fromMe || !Number.isFinite(age) || age < -clockSkewMs || age > catchUpMs;
}
