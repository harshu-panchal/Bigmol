import { useEffect, useState } from 'react';
import api from '../utils/api';
import { DEFAULT_POLICIES } from '../constants/defaultPolicies';

/**
 * Loads a public store policy by type from `/api/policies/:type`.
 * Uses Admin-saved server content whenever non-empty, falling back to
 * `DEFAULT_POLICIES[type]` only if the API is unreachable or empty.
 */
export const usePolicyDocument = (type) => {
  const [policy, setPolicy] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api
      .get(`/policies/${type}`, { silent: true })
      .then((res) => {
        if (alive) setPolicy(res?.data || null);
      })
      .catch(() => {
        if (alive) setPolicy(null);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [type]);

  const serverContent = String(policy?.content || '').trim();
  const content = serverContent || DEFAULT_POLICIES[type] || '';
  const updatedAt = serverContent ? policy?.updatedAt || null : null;

  return { content, updatedAt, loading };
};
