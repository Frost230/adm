import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest, API_URL } from './services/api';
import { OperationTable } from './components/OperationTable';
import './styles.css';

function Metric({ label, value, detail }) {
  return (
    <article className="metric">
      <span className="metric-label">{label}</span>
      <strong className="metric-value">{value}</strong>
      <span className="metric-detail">{detail}</span>
    </article>
  );
}

function App() {
  const [token, setToken] = useState(() => sessionStorage.getItem('drip-admin-token') || '');
  const [tokenInput, setTokenInput] = useState('');
  const [authenticated, setAuthenticated] = useState(false);
  const [activeTab, setActiveTab] = useState('Visão geral');
  const [status, setStatus] = useState(null);
  const [operations, setOperations] = useState([]);
  const [commands, setCommands] = useState([]);
  const [command, setCommand] = useState('kick');
  const [targetUserId, setTargetUserId] = useState('');
  const [reason, setReason] = useState('');
  const [durationSeconds, setDurationSeconds] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const loadData = useCallback(async (activeToken) => {
    try {
      const [statusData, logsData, commandsData] = await Promise.all([
        apiRequest('/api/commands/status', activeToken),
        apiRequest('/api/logs?limit=50', activeToken),
        apiRequest('/api/commands', activeToken)
      ]);
      setStatus(statusData);
      setOperations(logsData.operations);
      setCommands(commandsData.commands);
      setAuthenticated(true);
      setError('');
      return true;
    } catch (requestError) {
      setAuthenticated(false);
      setError(requestError.message);
      return false;
    }
  }, []);

  useEffect(() => {
    if (!token) return;
    let active = true;
    const refresh = async () => {
      if (!active) return;
      await loadData(token);
    };
    refresh();
    const timer = window.setInterval(refresh, 15000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [token, loadData]);

  const recentOperations = useMemo(() => operations.slice(0, 6), [operations]);

  async function handleLogin(event) {
    event.preventDefault();
    const nextToken = tokenInput.trim();
    if (!nextToken) return;
    setLoading(true);
    const valid = await loadData(nextToken);
    if (valid) {
      sessionStorage.setItem('drip-admin-token', nextToken);
      setToken(nextToken);
      setTokenInput('');
    }
    setLoading(false);
  }

  function logout() {
    sessionStorage.removeItem('drip-admin-token');
    setToken('');
    setAuthenticated(false);
    setStatus(null);
    setOperations([]);
    setError('');
  }

  async function submitCommand(event) {
    event.preventDefault();
    setFeedback('');
    setError('');
    const parsedId = Number(targetUserId);
    if (!Number.isSafeInteger(parsedId) || parsedId < 1) {
      setError('Informe um UserId Roblox válido.');
      return;
    }
    const payload = {
      command,
      targetUserId: parsedId,
      idempotencyKey: crypto.randomUUID()
    };
    if (reason.trim()) payload.reason = reason.trim();
    if (command === 'ban') {
      const duration = Number(durationSeconds);
      if (!Number.isInteger(duration)) {
        setError('Informe a duração do banimento em segundos.');
        return;
      }
      payload.durationSeconds = duration;
    }

    setLoading(true);
    try {
      const result = await apiRequest('/api/commands', token, {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      setFeedback(`Operação ${result.operation.id} adicionada à fila.`);
      setTargetUserId('');
      setReason('');
      setDurationSeconds('');
      await loadData(token);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  if (!authenticated) {
    return (
      <main className="login-shell">
        <form className="login-panel" onSubmit={handleLogin}>
          <div className="brand-mark">D</div>
          <span className="eyebrow">ADMINISTRAÇÃO ROBLOX</span>
          <h1>Drip Client</h1>
          <p>Entre com o token administrativo para continuar.</p>
          <label htmlFor="admin-token">Token de acesso</label>
          <input
            id="admin-token"
            type="password"
            autoComplete="current-password"
            value={tokenInput}
            onChange={(event) => setTokenInput(event.target.value)}
            placeholder="ADMIN_API_TOKEN"
            required
          />
          {error && <p className="inline-error">{error}</p>}
          <button className="primary-button full-width" disabled={loading}>
            {loading ? 'Verificando…' : 'Acessar painel'}
          </button>
          <span className="api-address">{API_URL}</span>
        </form>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">D</div>
          <div><strong>Drip Client</strong><span>SERVER CONTROL</span></div>
        </div>
        <div className="nav-caption">PAINEL</div>
        <nav aria-label="Navegação principal">
          {['Visão geral', 'Comandos', 'Logs'].map((tab, index) => (
            <button
              key={tab}
              className={`nav-item ${activeTab === tab ? 'active' : ''}`}
              onClick={() => setActiveTab(tab)}
            >
              <span className="nav-index">0{index + 1}</span>{tab}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <span className={`connection-dot ${status?.robloxConnected ? 'online' : ''}`} />
          <span>Servidor Roblox</span>
          <span className="sidebar-status">{status?.robloxConnected ? 'Online' : 'Offline'}</span>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div>
            <span className="eyebrow">DRIP CLIENT / ADMIN</span>
            <h1>{activeTab}</h1>
          </div>
          <div className="topbar-right">
            <span className="backend-state"><span className="connection-dot online" />API conectada</span>
            <button className="text-button" onClick={logout}>Sair</button>
          </div>
        </header>

        {error && <div className="notice error-notice" role="alert">{error}</div>}
        {feedback && <div className="notice success-notice" role="status">{feedback}</div>}

        {activeTab === 'Visão geral' && (
          <section className="content-section">
            <div className="section-heading">
              <div><h2>Resumo de operações</h2><p>Atividade recente do sistema administrativo.</p></div>
              <span className="live-label"><span className={`connection-dot ${status?.robloxConnected ? 'online' : ''}`} />{status?.robloxConnected ? 'LIVE' : 'SEM CONEXÃO'}</span>
            </div>
            <div className="metrics-grid">
              <Metric label="COMANDOS PROCESSADOS" value={status?.total ?? '—'} detail="Total de operações" />
              <Metric label="BEM-SUCEDIDOS" value={status?.succeeded ?? '—'} detail="Executados pelo servidor" />
              <Metric label="PENDENTES" value={status?.pending ?? '—'} detail="Na fila ou em execução" />
            </div>
            <section className="panel">
              <div className="panel-heading"><div><h2>Operações recentes</h2><p>Últimos comandos recebidos pelo backend.</p></div><button className="text-button" onClick={() => setActiveTab('Logs')}>Ver logs</button></div>
              <OperationTable operations={recentOperations} compact />
            </section>
          </section>
        )}

        {activeTab === 'Comandos' && (
          <section className="content-section command-layout">
            <div className="panel command-form-panel">
              <div className="panel-heading"><div><h2>Enviar comando</h2><p>A operação será executada pelo servidor do jogo.</p></div></div>
              <form className="command-form" onSubmit={submitCommand}>
                <label htmlFor="command">Comando</label>
                <select id="command" value={command} onChange={(event) => setCommand(event.target.value)}>
                  {commands.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
                </select>
                <label htmlFor="target-user">UserId do jogador</label>
                <input id="target-user" type="number" min="1" step="1" value={targetUserId} onChange={(event) => setTargetUserId(event.target.value)} placeholder="Ex.: 12345678" required />
                {command === 'ban' && (
                  <>
                    <label htmlFor="ban-duration">Duração do banimento (segundos)</label>
                    <input id="ban-duration" type="number" min="60" max="315360000" step="1" value={durationSeconds} onChange={(event) => setDurationSeconds(event.target.value)} placeholder="Ex.: 86400" required />
                  </>
                )}
                {commands.find((item) => item.name === command)?.optional?.includes('reason') && (
                  <>
                    <label htmlFor="reason">Motivo <span className="optional-label">OPCIONAL</span></label>
                    <textarea id="reason" maxLength="300" rows="3" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Motivo informado ao jogador" />
                  </>
                )}
                <button className="primary-button" disabled={loading}>{loading ? 'Enviando…' : 'Enfileirar comando'}</button>
                <p className="form-note">O backend valida a solicitação. A execução depende do servidor Roblox conectado.</p>
              </form>
            </div>
            <div className="panel available-panel">
              <div className="panel-heading"><div><h2>Comandos disponíveis</h2><p>Comandos aceitos pela API.</p></div></div>
              <div className="command-list">{commands.map((item) => <button key={item.name} className={`command-chip ${command === item.name ? 'selected' : ''}`} onClick={() => setCommand(item.name)}>{item.name}<span>›</span></button>)}</div>
            </div>
          </section>
        )}

        {activeTab === 'Logs' && (
          <section className="content-section">
            <div className="section-heading"><div><h2>Histórico de operações</h2><p>Registro de solicitações e resultados do servidor.</p></div></div>
            <section className="panel">
              <OperationTable operations={operations} />
            </section>
          </section>
        )}
        <footer className="app-footer"><span>Drip Client</span><span>Comunicação administrativa via HTTPS</span></footer>
      </main>
    </div>
  );
}

export default App;
