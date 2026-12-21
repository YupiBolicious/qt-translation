import { useCallback, useState } from 'react';

export function useAsync(initialLoading = false) {
  const [loading, setLoading] = useState(initialLoading);
  const [error, setError] = useState(null);

  const run = useCallback(async (fn) => {
    setLoading(true);
    setError(null);
    try {
      const result = await fn();
      return result;
    } catch (err) {
      const normalized = err?.message
        ? err
        : { message: 'An unexpected error occurred.', status: 0, details: null };
      setError(normalized);
      throw normalized;
    } finally {
      setLoading(false);
    }
  }, []);

  const resetError = useCallback(() => setError(null), []);

  return { loading, error, setError, resetError, run, setLoading };
}
