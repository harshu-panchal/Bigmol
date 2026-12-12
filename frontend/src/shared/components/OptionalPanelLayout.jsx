import { useEffect, useState } from 'react';
import { isScopeAuthorized } from '../utils/panelAuth';

/**
 * Renders the authenticated panel layout (with sidebar/header) when a valid session exists,
 * and falls back to a public standalone view when unauthenticated.
 */
const OptionalPanelLayout = ({ scope, Layout, fallback }) => {
  const [, setRevision] = useState(0);

  useEffect(() => {
    const refresh = (e) => {
      if (!e?.detail?.scope || e.detail.scope === scope) {
        setRevision((v) => v + 1);
      }
    };
    window.addEventListener('auth:cleared', refresh);
    window.addEventListener('auth:token-refreshed', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('auth:cleared', refresh);
      window.removeEventListener('auth:token-refreshed', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [scope]);

  return isScopeAuthorized(scope) ? <Layout /> : fallback;
};

export default OptionalPanelLayout;
