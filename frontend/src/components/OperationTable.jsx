import { StatusPill } from './StatusPill';

function formatDate(value) {
  return value ? new Date(value).toLocaleString('pt-BR') : '—';
}

export function OperationTable({ operations, compact = false }) {
  if (!operations.length) return <p className="empty-state">Nenhuma operação registrada.</p>;
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>Comando</th>
            <th>Jogador (ID)</th>
            <th>Data e horário</th>
            <th>Status</th>
            {!compact && <th>Retorno</th>}
          </tr>
        </thead>
        <tbody>
          {operations.map((operation) => (
            <tr key={operation.id}>
              <td className="command-name">{operation.command}</td>
              <td>{operation.targetUserId}</td>
              <td>{formatDate(operation.createdAt)}</td>
              <td><StatusPill status={operation.status} /></td>
              {!compact && <td className="message-cell">{operation.message || '—'}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
