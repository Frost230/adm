# Drip Client

Backend HTTPS, dashboard administrativo e integração de servidor Roblox para encaminhar comandos sem usar o chat do jogo.

## Arquitetura e segurança

- O dashboard autentica com `ADMIN_API_TOKEN` e cria operações na fila.
- O servidor Roblox publica um heartbeat com os UserIds conectados e reclama apenas operações destinadas àquela instância ou a jogadores presentes nela; em seguida valida novamente a autorização e executa o comando no jogo.
- O painel LuaU existente pode enviar pedidos por `RemoteEvent`; o script do servidor verifica a allowlist antes de os encaminhar.
- O cliente LuaU não recebe segredos. Guarde `DripBackendSecret` em **Creator Dashboard → Secrets** e acesse-o somente com `HttpService:GetSecret()` no script de servidor.
- O PostgreSQL mantém operações, idempotência, nonces anti-replay e heartbeat entre reinícios e instâncias.

O token do dashboard é uma credencial de administrador compartilhada, não uma conta individual. Mantenha-o privado e não o inclua em código público.

## Requisitos

- Node.js 20+
- PostgreSQL acessível pelo backend
- Uma experiência Roblox publicada com `HttpService` habilitado

## Executar localmente

1. Crie um banco PostgreSQL e copie `backend/.env.example` para `backend/.env`.
2. Gere dois segredos distintos (cada um com pelo menos 32 caracteres aleatórios) para `ADMIN_API_TOKEN` e `ROBLOX_SHARED_SECRET`. Defina `CORS_ORIGIN` para a URL local do frontend.
3. Configure `DATABASE_URL` e, se necessário, `DATABASE_SSL=true`.
4. Instale e execute o backend:

   ```sh
   cd backend
   npm install
   npm run dev
   ```

5. Em outro terminal, instale e execute o frontend:

   ```sh
   cd frontend
   npm install
   npm run dev
   ```

6. Abra o endereço do Vite e informe `ADMIN_API_TOKEN`. A API fica em `http://localhost:3000`; use `VITE_API_URL` se a URL for diferente.

O schema é criado automaticamente na inicialização. Para produção, use HTTPS provido pelo Render ou proxy equivalente; não exponha o servidor diretamente em HTTP.

## Implantar no Render

O `render.yaml` descreve um Web Service Node e um Static Site Vite. Conecte o repositório ao Render e crie os dois serviços a partir do Blueprint. Configure no Web Service:

- `ADMIN_API_TOKEN`: segredo forte e privado.
- `ROBLOX_SHARED_SECRET`: outro segredo forte, distinto do token administrativo.
- `CORS_ORIGIN`: URL HTTPS do Static Site, sem barra final.
- `DATABASE_SSL`: `true` para banco PostgreSQL externo que exija TLS.

O Blueprint provisiona PostgreSQL e conecta `DATABASE_URL`. Após o deploy, configure `VITE_API_URL` no Static Site para a URL HTTPS do Web Service e faça um novo deploy do frontend.

No Roblox Creator Dashboard, habilite **Allow HTTP Requests**. Em **Secrets**, crie `DripBackendSecret` com o mesmo valor de `ROBLOX_SHARED_SECRET`. No script abaixo, substitua `BACKEND_URL` e `ADMIN_USER_IDS`; não coloque o segredo no código. Use o mesmo conjunto de IDs de administradores no servidor e no painel existente.

## Comandos

Todos recebem `targetUserId` (ID numérico Roblox). `ban` também exige `durationSeconds` (de 60 segundos a 10 anos). `reason` é opcional para `kick` e `ban`.

| Comando | Comportamento de referência |
|---|---|
| `kick` | Remove o jogador da sessão |
| `ban` | Usa `Players:BanAsync` para banimento da experiência |
| `kill` | Define a vida do Humanoid como zero |
| `killplus` | Exige handler específico do jogo |
| `fling` | Aplica impulso ao personagem |
| `backrooms` | Exige handler e destino específicos do jogo |
| `freeze` / `unfreeze` | Ancora/desancora o HumanoidRootPart |
| `jail` / `unjail` | Exigem handler específico do jogo |
| `verifique` | Confirma se o jogador está na sessão atual |

Os handlers específicos do jogo estão deliberadamente desativados até serem configurados em `roblox/server-integration.lua`; não é seguro inventar destinos ou mecânicas do seu jogo. Substitua cada entrada `notConfigured(...)` em `customHandlers` por uma função que receba `(targetPlayer, targetCharacter, operation)` e retorne uma mensagem. Enquanto não configurados, a operação retorna `failed` nos logs.

## Integração do painel LuaU existente

O servidor cria `ReplicatedStorage.DripClientCommand`. No código do painel existente, após sua própria validação de entrada, solicite um comando assim:

```lua
local ReplicatedStorage = game:GetService("ReplicatedStorage")
ReplicatedStorage:WaitForChild("DripClientCommand"):FireServer(
    "kick",
    targetPlayer.UserId,
    { reason = "Regra do jogo" }
)
```

O `client-integration.lua` contém o mesmo exemplo de referência. Nunca execute ações administrativas ou tome decisões de permissão no LocalScript. A allowlist no script do servidor é obrigatória.

## API

Rotas administrativas usam `Authorization: Bearer <ADMIN_API_TOKEN>`. Rotas Roblox usam `x-drip-secret`, `x-drip-timestamp` (Unix em segundos) e `x-drip-nonce` (UUID novo para cada requisição). O middleware rejeita timestamps fora de 60 segundos e nonces repetidos.

### Dashboard

- `GET /health` — estado do processo e banco.
- `GET /api/commands` — lista de comandos e parâmetros.
- `POST /api/commands` — enfileira `{ "command": "kick", "targetUserId": 123, "reason": "..." , "idempotencyKey": "<UUID>" }`.
- `GET /api/commands/status` — contagens e heartbeat Roblox.
- `GET /api/logs?limit=50&offset=0` — operações recentes, máximo 100 por página.

### Servidor Roblox

- `POST /api/roblox/commands` — enfileira pedido do RemoteEvent já autorizado pelo servidor do jogo; corpo: `{ "command", "targetUserId", "requestedBy", "serverId", "reason?", "durationSeconds?", "idempotencyKey" }`.
- `GET /api/roblox/commands/next?serverId=<JobId>` — reclama atomicamente a próxima operação.
- `POST /api/roblox/commands/:id/result` — reporta `{ "serverId", "status": "succeeded"|"failed", "message" }`.
- `POST /api/roblox/heartbeat` — atualiza a última comunicação e a lista de UserIds conectados; corpo: `{ "serverId", "playerUserIds": [123] }`.

As respostas são JSON. As operações de comando usam `queued`, `processing`, `succeeded` ou `failed`. Repita pedidos com a mesma chave de idempotência e os mesmos parâmetros para obter a operação original, sem duplicar a ação; reutilizar a chave com parâmetros diferentes retorna conflito. Operações em processamento há mais de dois minutos falham com resultado desconhecido e exigem revisão manual, sem execução automática duplicada. Comandos diferentes de `ban` para alvos que não aparecem em nenhum heartbeat expiram após cinco minutos.

O dashboard informa um UserId Roblox. Para comandos que exigem jogador online, o backend roteia a operação à instância cujo heartbeat inclui esse ID; o heartbeat é publicado a cada 15 segundos. `ban` pode ser processado por qualquer instância ativa.

## Limites conhecidos

- A interface usa um único token administrativo; não há gestão de usuários ou cargos.
- `killplus`, `backrooms`, `jail` e `unjail` requerem lógica específica da experiência antes do uso.
- O dashboard exibe IDs Roblox como destino; resolva nomes para IDs no painel ou no seu fluxo existente, sem confiar em nomes fornecidos pelo cliente.
