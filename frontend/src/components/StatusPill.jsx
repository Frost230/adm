export function StatusPill({ status }) {
  const labels = {
    queued: 'Na fila',
    processing: 'Processando',
    succeeded: 'Concluído',
    failed: 'Falhou'
  };
  return <span className={`status-pill status-${status}`}>{labels[status] || status}</span>;
}
