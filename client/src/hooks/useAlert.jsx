import { createContext, useCallback, useContext, useMemo, useState } from 'react';

const AlertContext = createContext(null);

let nextId = 1;

export function AlertProvider({ children }) {
  const [alerts, setAlerts] = useState([]);

  const removeAlert = useCallback((id) => {
    setAlerts((prev) => prev.filter((a) => a.id !== id));
  }, []);

  const pushAlert = useCallback((type, message) => {
    const id = nextId++;
    setAlerts((prev) => [...prev.filter((a) => a.message !== message || a.type !== type), { id, type, message }]);
    return id;
  }, []);

  const clearAlerts = useCallback(() => {
    setAlerts([]);
  }, []);

  const api = useMemo(() => ({
    alerts,
    pushAlert,
    removeAlert,
    clearAlerts,
    showError: (message) => pushAlert('error', message),
    showSuccess: (message) => pushAlert('success', message),
    showInfo: (message) => pushAlert('info', message),
  }), [alerts, pushAlert, removeAlert, clearAlerts]);

  return <AlertContext.Provider value={api}>{children}</AlertContext.Provider>;
}

export function useAlert() {
  const ctx = useContext(AlertContext);
  if (!ctx) {
    throw new Error('useAlert must be used within an AlertProvider');
  }
  return ctx;
}
