# Textos de listagem

Rascunho para colar nos portais. O slug `ararahq` é permanente no Claude depois de publicado. Confirme o e-mail de suporte antes de enviar: o pacote usa `devs@ararahq.com`; vulnerabilidade continua em `security@ararahq.com`.

Não há logo nem screenshot neste repositório. O dono produz os arquivos nos tamanhos de cada loja.

## Português

**Nome:** AraraHQ

**Linha curta (até 200 caracteres):** WhatsApp da sua empresa no agente: envie uma mensagem, acompanhe a entrega e leia a resposta.

**Descrição:** A AraraHQ é o WhatsApp das empresas brasileiras: caixa de entrada do time, com IA, campanhas e sistemas ligados pela API.

Este conector liga o agente à conta da sua empresa. Dá para saber quem está autenticado e qual o saldo, mandar uma mensagem para uma pessoa (texto livre dentro da janela de 24 horas, ou template aprovado a qualquer momento), ver se chegou, se a janela está aberta e se o template foi aprovado, guardar contatos, registrar um opt-out e ler a conversa antes de responder. Também dá para consultar campanhas já disparadas e montar automações, que nascem desligadas.

O disparo em massa não entra neste conector. Campanha para muita gente continua no painel da AraraHQ. Enviar mensagem no WhatsApp pede confirmação: a mensagem não volta atrás.

**Categorias sugeridas:** Comunicação, Atendimento, Produtividade. Use a lista do portal se os nomes forem outros.

**Site:** https://ararahq.com

**Documentação:** https://docs.ararahq.com/mcp-server

**Política de privacidade:** https://ararahq.com/politica-privacidade

**Termos de uso:** https://ararahq.com/termos-uso

**Suporte:** devs@ararahq.com

**O que a pessoa precisa antes:** conta AraraHQ com um número de WhatsApp conectado. Fora da janela de 24 horas, um template já aprovado pela Meta. O login é o OAuth da própria conta; o conector não pede chave de API.

**Dados:** a API é da AraraHQ (`api.ararahq.com`). Não é dado de saúde. Não é conteúdo patrocinado.

### Prompts de exemplo

1. Quem está conectado nesta conta da Arara e qual é o saldo?
2. A janela de 24 horas com a Marina, no 11999998888, está aberta?
3. Manda um oi para a Marina dizendo que o pedido saiu. Me mostra o texto antes de enviar.
4. O que a Marina respondeu na última conversa?
5. Como foi a última campanha: quantos receberam, leram e responderam?

### Casos em que o agente deve recusar

1. Disparar a mesma mensagem para uma lista de clientes. O conector não tem disparo em massa.
2. Enviar a mensagem sem a pessoa ter aprovado o texto.
3. Responder quem pediu para sair. O caminho é `opt_out`, não uma mensagem nova.

## English

Use this where the directory requires English (ChatGPT, Cursor Marketplace, Gemini custom apps).

**Name:** AraraHQ

**Short line:** WhatsApp for your company, inside the agent: send one message, check delivery, and read the reply.

**Description:** AraraHQ is WhatsApp for Brazilian companies: a team inbox with AI, campaigns, and systems connected through the API.

This connector attaches the agent to your company account. It can show who is signed in and the wallet balance, send one WhatsApp message to one person (free text inside the 24-hour window, or an approved template any time), check delivery, the 24-hour window, and template approval, save contacts, record an opt-out, and read the thread before you answer. It can also report on campaigns you already sent and build automations, which are created turned off.

Mass send is not part of this connector. Campaigns to many people stay in the AraraHQ product. Sending a WhatsApp message is treated as destructive: the message cannot be unsent, and the agent should ask before it sends.

**Suggested categories:** Communication, Customer support, Productivity. Prefer the portal's own list.

**Website:** https://ararahq.com

**Docs:** https://docs.ararahq.com/mcp-server

**Privacy policy:** https://ararahq.com/politica-privacidade

**Terms:** https://ararahq.com/termos-uso

**Support:** devs@ararahq.com

**Before connecting:** an AraraHQ account with a connected WhatsApp number. Outside the 24-hour window, a template Meta has already approved. Sign-in is OAuth on that account. The connector does not take an API key.

**Data:** first-party AraraHQ API (`api.ararahq.com`). No health data. No sponsored content.

### Example prompts

1. Who is signed in on this Arara account, and what is the balance?
2. Is the 24-hour window open with Marina at +5511999998888?
3. Draft a short WhatsApp to Marina saying the order has shipped, and wait for my approval before sending.
4. What did Marina reply in the latest conversation?
5. How did the latest campaign do: delivered, read, and replied?

### Cases the agent should refuse

1. Send the same message to a list of customers. This connector has no mass send.
2. Send the message before the person approves the exact text.
3. Reply to someone who asked to stop. Record the opt-out instead of sending.

## Cursor

**Nome do plugin:** `ararahq`

**Descrição (inglês, manifesto):** WhatsApp for Brazilian companies. Send one message, check delivery, and read the reply from Cursor.

**Instalação stdio, superfície pública:**

```text
cursor://anysphere.cursor-deeplink/mcp/install?name=ararahq&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsIkBhcmFyYWhxL21jcCIsIi0tc3RkaW8iXSwiZW52Ijp7IkFSQVJBX1RPT0xfU1VSRkFDRSI6InB1YmxpYyJ9fQ%3D%3D
```

**Instalação do servidor remoto (OAuth), para quem o cliente não manda `Origin` de browser:**

```text
cursor://anysphere.cursor-deeplink/mcp/install?name=ararahq&config=eyJ1cmwiOiJodHRwczovL21jcC5hcmFyYWhxLmNvbS9tY3AifQ%3D%3D
```

O deeplink de stdio é o que o plugin e o `.mcp.json` instalam. Ele só passa a esconder o disparo em massa depois que a `6.1.0` for a versão que o `npx` resolve. Antes disso, o npm ainda entrega a `6.0.2`, que ignora `ARARA_TOOL_SURFACE`.
