// Timing for the production release check. The countdown starts when a different version is detected.
export const appUpdate = {
  pollIntervalMs: 60_000,
  countdownSeconds: 30,
  requestTimeoutMs: 10_000,
};
