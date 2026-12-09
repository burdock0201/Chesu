import { CLIENT_VERSION } from '@chesu/protocol';

export type UpdateState =
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'available'
  | 'downloading'
  | 'installing'
  | 'error';

export interface UpdateInfo {
  version: string;
  currentVersion: string;
  body?: string;
  date?: string;
}

export interface UpdateProgress {
  downloadedBytes: number;
  contentLength: number | null;
  percent: number | null;
}

export interface UpdateCheckResult {
  available: boolean;
  reason?: 'web' | 'up-to-date' | 'error';
  info?: UpdateInfo;
  error?: string;
}

interface PendingUpdateResource {
  version: string;
  currentVersion: string;
  body?: string;
  date?: string;
  downloadAndInstall: (
    onEvent?: (ev: {
      event: 'Started' | 'Progress' | 'Finished';
      data?: { contentLength?: number; chunkLength?: number };
    }) => void,
    options?: { restartAfterInstall?: boolean }
  ) => Promise<void>;
  close: () => Promise<void>;
}

let cachedUpdate: PendingUpdateResource | null = null;

export function isDesktopRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    '__TAURI_INTERNALS__' in window
  );
}

export async function checkForLauncherUpdate(): Promise<UpdateCheckResult> {
  if (!isDesktopRuntime()) {
    return { available: false, reason: 'web' };
  }

  try {
    if (cachedUpdate) {
      await cachedUpdate.close().catch(() => {});
      cachedUpdate = null;
    }
    const { check } = await import('@tauri-apps/plugin-updater');
    const update = await check();
    if (!update) {
      return { available: false, reason: 'up-to-date' };
    }
    cachedUpdate = update as unknown as PendingUpdateResource;
    return {
      available: true,
      info: {
        version: update.version,
        currentVersion: update.currentVersion || CLIENT_VERSION,
        body: update.body,
        date: update.date,
      },
    };
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : '업데이트 서버를 확인할 수 없습니다.';
    return { available: false, reason: 'error', error: msg };
  }
}

export async function downloadAndInstallUpdate(
  onProgress?: (progress: UpdateProgress) => void,
  onInstalling?: () => void
): Promise<void> {
  if (!isDesktopRuntime()) {
    throw new Error('데스크톱 런처에서만 자동 업데이트를 지원합니다.');
  }

  if (!cachedUpdate) {
    const res = await checkForLauncherUpdate();
    if (!res.available || !cachedUpdate) {
      throw new Error(res.error ?? '설치할 업데이트가 없습니다.');
    }
  }

  let contentLength: number | null = null;
  let downloadedBytes = 0;

  await cachedUpdate.downloadAndInstall(
    (ev) => {
      if (ev.event === 'Started') {
        contentLength =
          typeof ev.data?.contentLength === 'number' && ev.data.contentLength > 0
            ? ev.data.contentLength
            : null;
        downloadedBytes = 0;
        onProgress?.({
          downloadedBytes: 0,
          contentLength,
          percent: contentLength ? 0 : null,
        });
      } else if (ev.event === 'Progress') {
        downloadedBytes += ev.data?.chunkLength ?? 0;
        const percent =
          contentLength && contentLength > 0
            ? Math.min(100, Math.round((downloadedBytes / contentLength) * 100))
            : null;
        onProgress?.({
          downloadedBytes,
          contentLength,
          percent,
        });
      } else if (ev.event === 'Finished') {
        onProgress?.({
          downloadedBytes,
          contentLength,
          percent: 100,
        });
        onInstalling?.();
      }
    },
    { restartAfterInstall: true }
  );

  // Fallback relaunch for non-NSIS platforms
  try {
    const { relaunch } = await import('@tauri-apps/plugin-process');
    await relaunch();
  } catch {
    // Windows passive installer restarts automatically
  }
}
