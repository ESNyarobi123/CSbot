// Baileys uses the configured interval for every QR ref, including the first one.
export const qrLifetimeMs = 30_000;
export const codeDisplayMs = 120_000;
export const codeRequestMs = 30_000;
export const blockedLinkStates = ['blocked', 'logged_out', 'replaced', 'wrong_number'];

export function canRetryBadSession(hadConnected: boolean, lastRetryAt: number | undefined, now: number) {
  return hadConnected && (lastRetryAt === undefined || now - lastRetryAt >= 10 * 60_000);
}
