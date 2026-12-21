export function Alert({ type = 'info', message, onClose }) {
  if (!message) return null;
  return (
    <div className={`alert alert-${type}`} role={type === 'error' ? 'alert' : 'status'}>
      <span className="alert-message">{message}</span>
      {onClose ? (
        <button type="button" className="alert-close" onClick={onClose} aria-label="Dismiss">
          x
        </button>
      ) : null}
    </div>
  );
}

export function AlertStack({ alerts, onClose }) {
  if (!alerts || alerts.length === 0) return null;
  return (
    <div className="alert-stack">
      {alerts.map((alert) => (
        <Alert
          key={alert.id}
          type={alert.type}
          message={alert.message}
          onClose={onClose ? () => onClose(alert.id) : undefined}
        />
      ))}
    </div>
  );
}
