import type { AppClientConfig } from '@nocobase/app-client';

export function releaseVersion(config: AppClientConfig): string | undefined {
  return config.public
    .get('app.version')
    ?.trim()
    .replace(/^v(?=\d)/u, '');
}

export function previewCommit(config: AppClientConfig): string | undefined {
  // The framework's published app type only declares displayName and version.
  const app = config.public.raw().app;
  if (!app || typeof app !== 'object' || !('commit' in app)) return;
  return typeof app.commit === 'string' && /^[a-f0-9]{7,40}$/u.test(app.commit)
    ? app.commit.slice(0, 7)
    : undefined;
}

// Timing for the production release check. The countdown starts when a different version is detected.
export const appUpdate = {
  pollIntervalMs: 60_000,
  countdownSeconds: 30,
  requestTimeoutMs: 10_000,
};
