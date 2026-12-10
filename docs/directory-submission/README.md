# Submissão do conector AraraHQ aos diretórios

Este diretório prepara a listagem. Nada aqui publica no npm, no MCP Registry, na Cloudflare ou em qualquer loja. O merge na `main` é que dispara o que já está no repositório: o workflow de npm publica a `6.1.0` se ela ainda não existir, e o workflow de deploy roda `wrangler deploy` se `CLOUDFLARE_API_TOKEN` estiver configurado. Faça o merge só quando esses dois efeitos forem desejados.

Ordem recomendada, depois que o servidor hospedado no ar for esta versão:

1. Recorte público de tools (este código).
2. MCP Registry e Cursor.
3. Diretório de conectores do Claude.
4. Diretório de plugins do ChatGPT.
5. Gemini e Copilot, só depois do acesso e da certificação de cada um.

Textos prontos para colar: [listing.md](listing.md). Checklist por loja: [checklists.md](checklists.md).

## O que o conector público expõe

Superfície `public`, usada pelo Worker (`ARARA_TOOL_SURFACE=public` no `wrangler.jsonc`; se a variável faltar, o transporte hospedado cai no mesmo recorte):

- Entram: `whoami`, `send_whatsapp`, `campaign_report`, `check_status`, `create_template`, `save_contacts`, `opt_out`, `read_conversation` e as nove tools de automação.
- Ficam de fora: `broadcast` e as tools de operador (chave de API, crédito, saldo administrativo, apagar template).
- O prompt `plan_broadcast` e o painel de disparo só aparecem quando `broadcast` está ligado.

O stdio local, sem a variável, continua na superfície `full` (a lista da 6.0.2, com `broadcast` e com as tools de operador ainda barradas pela allowlist de e-mail). Quem já tem o bloco antigo no `mcp.json` não perde tool.

Para religar só o disparo em massa, em qualquer superfície:

```bash
ARARA_ENABLE_BROADCAST=true
```

Para registrar de novo as tools de operador no conector público (a allowlist continua valendo):

```bash
ARARA_ENABLE_OPERATOR_TOOLS=true
```

Para voltar a lista inteira de uma vez: `ARARA_TOOL_SURFACE=full`.

`send_whatsapp` envia mensagem de verdade. A anotação é `readOnlyHint: false`, `destructiveHint: true`, `idempotentHint: false`, `openWorldHint: true`. Leitura da conta fica com `openWorldHint: false`.

## O que este repositório não muda

- Allowlist de `Origin`. Continua `https://claude.ai` e `https://chatgpt.com`. Cliente sem `Origin` (stdio, app nativo, teste que não é browser) passa. Não entrou origem do Gemini nem do Copilot: o nome exato do header ainda não está confirmado, e acrescentar um chute não destrava o login. Quando a submissão daquela loja começar, inclua a origem documentada por ela. A mudança é segura no sentido de que o OAuth continua obrigatório; o risco é liberar a origem errada ou uma origem ampla demais.
- Parâmetro `resource` (RFC 8707), `scopes_supported` e os redirect URIs do Google. Isso mora no authorization server (`api.ararahq.com`), não neste pacote. O metadata do recurso protegido segue com `scopes_supported` vazio até a API declarar os escopos.
- CSP dos painéis MCP Apps. Os painéis não carregam URL externa, mas o campo de CSP não foi adicionado para não mudar o que Claude e ChatGPT já renderizam. A revisão da OpenAI pode pedir o CSP na hora de escanear a UI.
- Tools de automação que misturam prévia e efeito no mesmo nome (`set_automation_active`, `delete_automation`, `manage_automation_hook`, e `broadcast` quando religado), via `dryRun`. A Anthropic recusa tool que junta operação segura e insegura. Separar prévia e execução mudaria o contrato de quem já usa essas tools. Ficou de fora de propósito. Se a revisão do Claude travar nisso, o corte seguinte é tirar essas três do conector público ou dividi-las.
- Conta de teste, logo, screenshots e verificação de empresa. Só o dono faz. Lista em [checklists.md](checklists.md).

## Versão

A `6.1.0` existe porque o `server.json` precisa da mesma versão que o pacote npm que vai ser publicado, e a `6.0.2` já está no npm sem `mcpName`. Não publique da máquina. O workflow da `main` publica sozinho quando a versão é nova.
