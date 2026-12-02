// libsignal 6 writes directly to console, bypassing Baileys' configured logger.
// Session records contain private ratchet keys. Preserve only the event label.
const sensitiveLabels = new Set([
  'Closing session:',
  'Opening session:',
  'Session already closed',
  'Removing old closed session:',
  'V1 session storage migration error: registrationId',
  'Unhandled bucket type (for naming):',
]);

export function protectSignalLogs(output: Pick<Console, 'info' | 'warn' | 'error'>) {
  for (const level of ['info', 'warn', 'error'] as const) {
    const write = output[level].bind(output);
    output[level] = (label: unknown, ...details: unknown[]) => {
      if (label === undefined) return write();
      if (typeof label === 'string' && label.startsWith('Session error:')) {
        return write('Signal session error');
      }
      if (typeof label === 'string' && sensitiveLabels.has(label)) return write(label);
      return write(label, ...details);
    };
  }
}
