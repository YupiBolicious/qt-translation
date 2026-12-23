export function Table({ columns, rows, rowKey, emptyMessage }) {
  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead>
          <tr className="group-row">
            {columns.map((col) => (
              <th
                key={col.key}
                className={col.className || ''}
                rowSpan={col.group ? 1 : 2}
                colSpan={col.group ? col.group.length : 1}
              >
                {col.group ? col.label : col.label}
              </th>
            ))}
          </tr>
          <tr>
            {columns.flatMap((col) => {
              if (col.group) {
                return col.group.map((child) => (
                  <th key={child.key} className={child.className || ''}>
                    {child.label}
                  </th>
                ));
              }
              return [];
            })}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr className="empty-row">
              <td colSpan={columns.reduce((sum, col) => sum + (col.group ? col.group.length : 1), 0)}>
                {emptyMessage}
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr key={rowKey(row)}>
                {columns.flatMap((col) => {
                  if (col.group) {
                    return col.group.map((child) => {
                      const content = child.render ? child.render(row) : (row[child.key] ?? '');
                      const raw = row[child.key];
                      const title = child.render ? undefined : (typeof raw === 'string' || typeof raw === 'number' ? String(raw) : undefined);
                      return (
                        <td key={child.key} className={child.className || ''} title={title}>
                          {content}
                        </td>
                      );
                    });
                  }
                  const content = col.render ? col.render(row) : (row[col.key] ?? '');
                  const raw = row[col.key];
                  const title = col.render ? undefined : (typeof raw === 'string' || typeof raw === 'number' ? String(raw) : undefined);
                  return (
                    <td key={col.key} className={col.className || ''} title={title}>
                      {content}
                    </td>
                  );
                })}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
