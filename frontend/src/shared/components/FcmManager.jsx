import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { isPublicPolicyPath } from '../utils/panelAuth';

const AUTH_PATHS = [
  '/login',
  '/register',
  '/verification',
  '/forgot-password',
  '/reset-password',
];

const hasSessionForPath = (pathname = '/') => {
  if (AUTH_PATHS.some((p) => pathname.endsWith(p))) return false;
  if (isPublicPolicyPath(pathname)) return false;
  if (pathname.startsWith('/vendor')) return Boolean(localStorage.getItem('vendor-token'));
  if (pathname.startsWith('/delivery')) return Boolean(localStorage.getItem('delivery-token'));
  if (pathname.startsWith('/admin')) return false;
  return Boolean(localStorage.getItem('token'));
};

const FcmManager = () => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const activeSession = hasSessionForPath(pathname);

  useEffect(() => {
    if (!activeSession) return undefined;
    let unsubscribe = () => {};
    let unmounted = false;

    const boot = async () => {
      try {
        if (typeof Notification !== 'undefined' && Notification.permission !== 'granted') return;
        const { ensureFcmToken, startForegroundMessageListener } = await import('../firebase/messaging');
        await ensureFcmToken({ forcePrompt: false });
        if (unmounted) return;
        unsubscribe = await startForegroundMessageListener(
          (link) => navigate(link),
          ({ title, body, link }) => {
            const message = title + (body ? `: ${body}` : '');
            if (link && String(link).startsWith('/')) {
              toast(
                (t) => (
                  <button
                    type="button"
                    onClick={() => {
                      toast.dismiss(t.id);
                      navigate(link);
                    }}
                    className="text-left text-sm font-medium text-gray-900 hover:underline focus:outline-none"
                  >
                    {message}
                  </button>
                ),
                { duration: 4500 }
              );
            } else {
              toast(message, { duration: 4500 });
            }
          }
        );
      } catch {
        // no-op to preserve UX
      }
    };

    boot();

    return () => {
      unmounted = true;
      unsubscribe?.();
    };
  }, [navigate, activeSession]);

  return null;
};

export default FcmManager;
