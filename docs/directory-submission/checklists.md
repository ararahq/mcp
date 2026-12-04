# Checklists por diretório

Fontes conferidas em 4 de dezembro de 2026: guia de publicação do MCP Registry (schema `2025-12-11`), autenticação do registry (DNS no apex, HTTP em `/.well-known/mcp-registry-auth`, GitHub org via Actions ou PAT), submissão de conectores do Claude, revisão de app remoto da OpenAI, plugins e deeplink do Cursor, e o fluxo do cursor.directory (`.mcp.json` na raiz). Gemini e Copilot continuam no caminho longo descrito no relatório de 3 de dezembro de 2026; nada disso foi submetido.

## 1. Recorte público

Já está no código. Antes de qualquer loja que escaneia a URL ao vivo:

- [ ] Merge só quando for aceitável publicar a `6.1.0` no npm e, se o token da Cloudflare existir, fazer deploy do Worker.
- [ ] Conferir `GET https://mcp.ararahq.com/health` na versão `6.1.0`.
- [ ] No MCP Inspector ou num conector personalizado, `tools/list` não traz `broadcast` nem `create_api_key`, e `send_whatsapp` vem com `title`, `destructiveHint: true` e `openWorldHint: true`.

## 2. MCP Registry

Arquivos prontos: `server.json` e `mcpName` em `package.json` (`com.ararahq/mcp`). O nome de domínio exige prova de posse de `ararahq.com`. O registry não verifica se você controla a URL remota.

Não rode `mcp-publisher publish` daqui. Não gere chave neste repositório e não faça commit de `key.pem` nem da chave privada.

- [ ] Publicar `@ararahq/mcp@6.1.0` no npm (o workflow da `main` faz isso). O registry só aceita o pacote depois que o `mcpName` está na versão publicada.
- [ ] Validar sem publicar: `mcp-publisher validate`.
- [ ] Provar o namespace `com.ararahq`. O caminho de DNS pede um TXT no apex `ararahq.com` (não num seletor `_mcp-registry`). O caminho HTTP pede `https://ararahq.com/.well-known/mcp-registry-auth` com status 200, sem redirect, corpo `v=MCPv1; ...`. Os dois dependem de uma chave que só o dono cria. Instruções: https://modelcontextprotocol.io/registry/authentication
- [ ] Alternativa, se a prova de DNS atrasar: namespace `io.github.ararahq/mcp`. O `mcp-publisher login github` interativo não prova cargo na organização (issue do registry #1468). Use GitHub Actions com OIDC ou um PAT clássico com `read:org` (ou fine-grained com Members read-only) de um owner da org `ararahq`. Se mudar o namespace, o `name` do `server.json` e o `mcpName` do `package.json` mudam juntos, e o pacote npm precisa ser publicado de novo com esse `mcpName`.
- [ ] Publicar, na máquina do dono: `mcp-publisher publish`.
- [ ] Confirmar: `curl "https://registry.modelcontextprotocol.io/v0.1/servers?search=com.ararahq/mcp"`

O `server.json` declara o pacote npm (stdio, `ARARA_TOOL_SURFACE` com default `public`) e o remoto `https://mcp.ararahq.com/mcp`. Quem instala pelo registry e aplica esse default cai no conector público. Quem configura o stdio à mão, sem a variável, continua na lista completa.

## 3. Cursor

Arquivos prontos, sem submissão:

- `.mcp.json` na raiz, para o cursor.directory detectar o MCP.
- `.cursor-plugin/plugin.json` e `mcp.json` na raiz, para o Marketplace do Cursor.
- Deeplinks em [listing.md](listing.md).

Os dois configs instalam stdio com `ARARA_TOOL_SURFACE=public`. Não foi preciso mudar a allowlist de Origin para esse caminho.

- [ ] Só submeter depois que a `6.1.0` estiver no npm. Antes disso o `npx` instala a `6.0.2` e ignora a variável.
- [ ] cursor.directory: entrar em https://cursor.directory/plugins/new, colar `https://github.com/ararahq/mcp` e publicar. A varredura é automática. Não é pull request.
- [ ] Marketplace oficial: https://cursor.com/marketplace/publish. O repositório já é público e MIT. A revisão é manual. O nome do plugin é `ararahq`.

## 4. Claude

Portal: https://claude.ai/directory/manage, tipo MCP connector. URL: `https://mcp.ararahq.com/mcp`.

O servidor já é HTTPS, Streamable HTTP, e responde 401 com o metadata de recurso protegido. O cliente usa o primeiro item de `authorization_servers`, que é `https://api.ararahq.com/api`, com DCR. Não coloque client id nem segredo no portal.

- [ ] Testar cada tool do recorte público como conector personalizado no claude.ai, ou no MCP Inspector, antes de marcar o passo de teste.
- [ ] Colar nome, linha curta, descrição, categorias, docs, política de privacidade, suporte e slug `ararahq`. Textos em [listing.md](listing.md).
- [ ] Ícone. O portal pede um. Não está neste repositório.
- [ ] Três prompts ou mais. Os cinco do listing servem.
- [ ] Se for enviar os painéis como MCP App: 3 a 5 PNG com pelo menos 1000 px de largura, só a resposta do app, sem o prompt na imagem. Painéis que existem no conector público: relatório de campanha, status e conversa. O painel de disparo em massa não está no conector público.
- [ ] Conta de teste com dados de exemplo, se a listagem for para revisão Verified. A Anthropic pede o acesso por e-mail. Não coloque senha no portal.
- [ ] Sete confirmações da política no último passo. Escalação: mcp-review@anthropic.com.
- [ ] Entrada típica: Community, depois da varredura automática. Verified só se a Anthropic escalar. Listagem com URL diferente por cliente só publica com o selo Verified. Esta submissão é uma URL só.

Risco conhecido: `set_automation_active`, `delete_automation` e `manage_automation_hook` misturam prévia e execução. Se o portal recusar, tire essas três do recorte público ou separe a prévia. Não foi feito agora para não mudar o contrato de quem já as usa.

## 5. ChatGPT

Portal de plugins da OpenAI. Servidor remoto estável, a mesma URL.

- [ ] Verificação business da organização na OpenAI Platform, no nome AraraHQ. Sem isso a revisão recusa publicação em nome da empresa. Permissão `api.apps.write`.
- [ ] Logo quadrado, pelo menos 48×48, PNG, JPEG, WebP ou SVG, no máximo 5 MiB. `logo` e, para o pacote Codex, `composerIcon`. Não estão neste repositório.
- [ ] Conta de demonstração completa, com dados de exemplo, sem MFA, sem código por SMS ou e-mail, sem magic link e sem rede privada. O revisor precisa entrar e exercitar cada tool.
- [ ] Cinco casos positivos e três negativos. Os prompts e as recusas de [listing.md](listing.md) são o rascunho; complete até cinco positivos.
- [ ] Gravação de demonstração acessível ao revisor (`review.demo_recording_url`).
- [ ] Política, termos, site e suporte: as quatro URLs do listing em inglês ou português, todas HTTPS.
- [ ] Se a UI dos painéis for com o pacote, a OpenAI exige CSP com os domínios exatos. Os painéis não chamam rede externa; o metadado de CSP ainda não foi declarado. Confirme no scan do portal e só então acrescente o CSP, para não quebrar painel que já funciona.
- [ ] O eco do parâmetro `resource` (RFC 8707) é exigido no fluxo de OAuth e não está neste repositório. Confirme na API antes de submeter. Se a API não ecoar `resource`, a revisão de autenticação pode falhar mesmo com o MCP pronto.
- [ ] Uma versão publicada por integração e uma em revisão por vez. Depois da primeira publicação, mudança no servidor é relida; mudança de metadados pede pacote novo.

## 6. Gemini e Copilot (não agora)

**Gemini (Connected Apps Platform).** Preview com acesso em fases. Pedir acesso, verificar o domínio, cadastrar os redirect URIs `https://oauth-redirect.googleusercontent.com/r/*` (e as variantes sandbox/test) no authorization server, e só então acrescentar a Origin do Gemini no Worker. Logo SVG quadrado, aparência circular, pelo menos 500×500. App personalizado colado pelo usuário final não substitui a listagem e tem restrições de país e idioma.

**Copilot Studio.** Um tenant pode apontar para a URL com OAuth, se o cliente não mandar `Origin` ou se a Origin da Microsoft for incluída quando estiver documentada. Listagem pública é certificação no Partner Center: publisher verificado, pacote de conector Power Platform (OpenAPI, ícones, `intro.md`) e credencial de teste para a Microsoft. É o caminho mais longo. Não há pacote OpenAPI neste PR.

## Só o dono consegue fazer

- Prova de DNS ou HTTP do namespace `com.ararahq`, e a chave privada dessa prova, fora do git.
- Merge na `main` (npm e, se o token existir, deploy).
- Login no cursor.directory e envio em cursor.com/marketplace/publish.
- Submissão no portal do Claude e no portal da OpenAI.
- Verificação business na OpenAI Platform.
- Conta de demonstração sem segundo fator, com contatos, template aprovado e uma conversa de exemplo.
- Logo, ícone e screenshots.
- Redirect URIs do Google e, mais tarde, a Origin do Gemini ou do Copilot.
- Confirmar se a API ecoa `resource` e quais escopos o authorization server anuncia.
- Decidir se as três tools de automação que misturam prévia e efeito saem do conector público antes da revisão do Claude.
- Decidir se `broadcast` volta, via `ARARA_ENABLE_BROADCAST=true`, sem outro deploy de código.
