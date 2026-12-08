import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { appUpdate } from '../../client/config/app-update.js';
import { useAppUpdate } from '../../client/hooks/use-app-update.js';

const endpoint = '/main/api/appVersion';
const fetchVersion = vi.fn<typeof fetch>();
const refresh = vi.fn();

function answer(version: string | null) {
  fetchVersion.mockImplementation(async () => Response.json({ data: version }));
}

async function focus() {
  await act(async () => {
    window.dispatchEvent(new Event('focus'));
  });
}

async function advance(ms: number) {
  await act(async () => vi.advanceTimersByTimeAsync(ms));
}

beforeEach(() => {
  vi.useFakeTimers();
  fetchVersion.mockReset();
  refresh.mockReset();
  vi.stubGlobal('fetch', fetchVersion);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('polls for changes and refreshes at the original deadline after another check', async () => {
  answer('1.0.0');
  const { result } = renderHook(() => useAppUpdate('1.0.0', endpoint, refresh));

  await advance(appUpdate.pollIntervalMs);
  expect(result.current.state.kind).toBe('current');
  expect(fetchVersion).toHaveBeenCalledWith(
    endpoint,
    expect.objectContaining({ cache: 'no-store', credentials: 'omit' }),
  );

  answer('1.0.1');
  await focus();
  expect(result.current.state).toMatchObject({
    kind: 'update',
    version: '1.0.1',
  });
  expect(result.current.seconds).toBe(appUpdate.countdownSeconds);
  await advance(5000);
  expect(result.current.seconds).toBe(appUpdate.countdownSeconds - 5);
  await focus();
  await advance((appUpdate.countdownSeconds - 5) * 1000 - 1);
  expect(refresh).not.toHaveBeenCalled();
  await advance(1);
  expect(refresh).toHaveBeenCalledOnce();
});

it('shows an outage for HTTP and network failures and clears it on same-version recovery', async () => {
  const { result } = renderHook(() => useAppUpdate('1.0.0', endpoint, refresh));

  fetchVersion.mockResolvedValueOnce(new Response(null, { status: 503 }));
  await focus();
  expect(result.current.state.kind).toBe('unavailable');
  fetchVersion.mockRejectedValueOnce(new TypeError('Network unavailable'));
  await focus();
  expect(result.current.state.kind).toBe('unavailable');

  answer('1.0.0');
  await focus();
  expect(result.current.state.kind).toBe('current');
  expect(refresh).not.toHaveBeenCalled();
});

it('checks only when the tab becomes visible and detects a rollback after an outage', async () => {
  const visibility = vi.spyOn(document, 'visibilityState', 'get');
  const { result } = renderHook(() => useAppUpdate('1.0.1', endpoint, refresh));
  visibility.mockReturnValue('hidden');
  document.dispatchEvent(new Event('visibilitychange'));
  expect(fetchVersion).not.toHaveBeenCalled();

  fetchVersion.mockRejectedValueOnce(new TypeError('Network unavailable'));
  await focus();
  expect(result.current.state.kind).toBe('unavailable');

  answer('1.0.0');
  visibility.mockReturnValue('visible');
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(result.current.state).toMatchObject({
    kind: 'update',
    version: '1.0.0',
  });
});

it('ignores an unknown running version and skips polling without a loaded version', async () => {
  answer(null);
  const unknown = renderHook(() => useAppUpdate(undefined, endpoint, refresh));
  await focus();
  await advance(appUpdate.pollIntervalMs);
  expect(fetchVersion).not.toHaveBeenCalled();
  expect(unknown.result.current.state.kind).toBe('current');

  const known = renderHook(() => useAppUpdate('1.0.0', endpoint, refresh));
  await focus();
  expect(known.result.current.state.kind).toBe('current');
  expect(refresh).not.toHaveBeenCalled();
});

it('cancels a pending refresh if the replacement server becomes unavailable', async () => {
  answer('1.0.1');
  const { result } = renderHook(() => useAppUpdate('1.0.0', endpoint, refresh));
  await focus();
  expect(result.current.state.kind).toBe('update');

  fetchVersion.mockResolvedValueOnce(new Response(null, { status: 503 }));
  await focus();
  await advance(appUpdate.countdownSeconds * 1000);
  expect(result.current.state.kind).toBe('unavailable');
  expect(refresh).not.toHaveBeenCalled();
});
