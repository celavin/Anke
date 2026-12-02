import { useEffect } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';

const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;

export function PwaUpdatePrompt() {
  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      const checkUpdate = () => {
        registration.update().catch(() => {
          // Ignore transient network errors while offline
        });
      };
      window.setInterval(checkUpdate, UPDATE_CHECK_INTERVAL_MS);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          checkUpdate();
        }
      });
    },
  });

  useEffect(() => {
    if (!offlineReady) return;
    const timer = window.setTimeout(() => setOfflineReady(false), 3500);
    return () => window.clearTimeout(timer);
  }, [offlineReady, setOfflineReady]);

  if (!needRefresh && !offlineReady) {
    return null;
  }

  return (
    <div className="pwa-toast" role="status" aria-live="polite">
      {needRefresh ? (
        <>
          <span className="pwa-toast-text">发现新版本，更新后即可生效</span>
          <div className="pwa-toast-actions">
            <button
              type="button"
              className="btn-primary btn-xs"
              onClick={() => updateServiceWorker(true)}
            >
              立即更新
            </button>
            <button
              type="button"
              className="btn-secondary btn-xs"
              onClick={() => setNeedRefresh(false)}
            >
              稍后
            </button>
          </div>
        </>
      ) : (
        <span className="pwa-toast-text">离线缓存已就绪，断网也可直接使用</span>
      )}
    </div>
  );
}
