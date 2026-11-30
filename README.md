# União Farma — Sabará/MG

Site institucional e catálogo de ofertas da **União Farma**, rede de drogarias e perfumarias com três unidades em Sabará/MG (Nossa Senhora de Fátima, Nações Unidas e Itacolomi).

Construído com Next.js 16 + React 19 + TypeScript (strict) + Tailwind CSS 4, compilado via [Vinext](https://github.com/cloudflare/vinext) e publicado em Cloudflare Workers.

---

## Pré-requisitos

- **Node.js**: `>= 22.13.0`
- **npm**: `>= 10.0.0`

---

## Início Rápido

```bash
# 1. Instalar dependências
npm install

# 2. Iniciar servidor de desenvolvimento
npm run dev

# 3. Gerar build de produção
npm run build
```

---

## Scripts Disponíveis

| Script | Comando | Descrição |
|---|---|---|
| `npm run dev` | `vite` | Inicia o servidor local de desenvolvimento com HMR. |
| `npm run build` | `vinext build && node scripts/normalize-cloudflare-config.mjs` | Compila o projeto com Vinext para Cloudflare Workers. |
| `npm run start` | `vinext start` | Executa o servidor de produção localmente. |
| `npm test` | `node --test tests/...` | Executa a suíte de testes unitários rápidos (a11y, ofertas, novidades, auth, rotas). |
| `npm run test:html` | `npm run build && node --test tests/rendered-html.test.mjs` | Compila e testa o HTML renderizado pelo Worker (SEO, schema.org, acessibilidade). |
| `npm run lint` | `eslint app tests scripts worker db ...` | Valida regras de lint e boas práticas do React/Next. |
| `npm run typecheck` | `tsc --noEmit -p tsconfig.app.json` | Checagem rigorosa de tipos TypeScript sem emitir arquivos. |
| `npm run verificar` | `tsc --noEmit && node --test ...` | Gate obrigatório antes do deploy (TypeScript + testes críticos). |

---

## Rotas Principais

### Páginas Públicas
- `/` — Página inicial com seleção de unidade, destaques e mapa
- `/ofertas` — Catálogo de ofertas aprovadas com integração direta ao WhatsApp
- `/kits` — Kits prontos e regras "leve mais" exclusivos de não medicamentos (higiene, infantil, beleza)
- `/encarte` — Versão encarte digital para consulta rápida de produtos
- `/receita` — Envio prático de receitas médicas para a unidade mais próxima
- `/novidades` — Central de novidades, comunicados e artigos de saúde
- `/perguntas` — Perguntas frequentes (FAQ) sobre atendimento, entrega e horários

### Páginas das Lojas
- `/fatima` — Loja 1: Rua Cláudio, 902 — Nossa Senhora de Fátima
- `/nacoes-unidas` — Loja 2: Rua Inglaterra, 162 — Nações Unidas
- `/itacolomi` — Loja 3: Av. Joaquim Ferreira Madureira, 489 — Itacolomi

### Campanhas e SEO Local
- `/farmacia-em-sabara` — Landing page de SEO local
- `/entrega-de-medicamentos-em-sabara` — Landing page focada em tele-entrega
- `/perfumaria-em-sabara` — Landing page de perfumaria e cuidados pessoais

### Institucional e Legal
- `/institucional` — Dados da empresa, responsáveis técnicos e licenças
- `/privacidade` — Política de privacidade e conformidade LGPD
- `/termos` — Termos de uso do site

---

## Variáveis de Ambiente

Copie o arquivo `.env.example` para `.env` para desenvolvimento local:

```bash
cp .env.example .env
```

### Variáveis de Autenticação (Servidor)
- `STAFF_USER`: Nome de usuário da área interna da equipe (padrão: `uniao`).
- `STAFF_PASSWORD`: Senha de acesso para operadores.
- `STAFF_SECRET`: Chave secreta para assinatura criptográfica da sessão HMAC.
- `CATALOGO_READ_TOKEN` (opcional no Worker do site): mesmo token de leitura do `dmaster-catalogo`, para o painel mostrar o batimento do PC. Sem ele o painel usa só a data do conteúdo publicado.
- `GITHUB_DISPATCH_TOKEN` (opcional): token fino do GitHub (só este repositório, permissão *Actions: Read and write*) que liga o botão "Forçar atualização" do painel `/interno/catalogo`. Sem ele o botão fica desligado. Configure com `wrangler secret put GITHUB_DISPATCH_TOKEN` (nunca no repositório).

### Catálogo da loja e painel interno
- O PC da loja (TERMINAL02) a cada **10 min** manda `heartbeat` (sem mudança) ou `delta` (preço/estoque) ao Worker `dmaster-catalogo`. Upload completo só manual (`sync.ps1 -Completo`). O workflow `catalogo-sync.yml` roda a cada ~10 min, regenera o site só se o conteúdo mudou, com as mesmas validações.
- `/interno/catalogo` (mesma sessão da equipe de `/interno`, noindex) mostra idade e fonte dos dados, últimas sincronizações com o motivo de cada recusa, uso da IA (só contagens, tabela D1 `ia_uso`) e o botão "Forçar atualização".
- `catalogo-monitor.yml` abre/atualiza a issue "Estoque do site desatualizado" quando o **batimento** do PC passa de 45 min (seg-sáb, 8h-21h) ou a sincronização falha; uma issue por incidente. Conteúdo parado sem mudança de preço/estoque não gera alerta.
- `ops/pc-terminal02/` tem o script que endurece a tarefa agendada do PC da loja.

### Variáveis da Meta / WhatsApp Business API
- `WHATSAPP_VERIFY_TOKEN`: Token de verificação do webhook da Meta.
- `WHATSAPP_APP_SECRET`: Segredo do app Meta para validar assinaturas.
- `WHATSAPP_ACCESS_TOKEN`: Token de acesso para envio de mensagens via Cloud API.
- `WHATSAPP_PHONE_ID_FATIMA`: ID do número de WhatsApp da loja de Fátima.
- `WHATSAPP_PHONE_ID_NACOES`: ID do número de WhatsApp da loja Nações Unidas.
- `WHATSAPP_PHONE_ID_ITACOLOMI`: ID do número de WhatsApp da loja Itacolomi.
- `WHATSAPP_AUTO_REPLY`: Liga/desliga auto-resposta (`on` ou `off`).

### CRM de WhatsApp

Abra `/interno/crm` com o login da equipe. O painel reúne as conversas de Fátima, Nações Unidas e Itacolomi, com fila, status, histórico e notas internas.

Para testar localmente, rode `node scripts/crm-demo.mjs` e abra [CRM de WhatsApp](http://localhost:4177/interno/crm). Entre com usuário `demo` e senha `uniao-demo-local`. Para testar transferências, o segundo login é `demo2` com senha `uniao-demo-local-2`. A demonstração usa um D1 local separado em `.wrangler/crm-local`, com conversas fictícias e respostas simuladas. Busque o pedido fictício de Nações Unidas pelo código `UF01`.

Para ativar no Worker, configure o binding D1 `DB` com a migração existente de métricas em `drizzle/0000_vengeful_eternals.sql`, as variáveis da Meta acima e `CRM_WHATSAPP_ENABLED=on`. No aplicativo Meta, aponte o webhook para `/api/whatsapp/webhook` no domínio do site e assine o campo `messages`. O CRM recebe mensagens a partir da ativação. O painel `/interno/whatsapp` mostra quais configurações estão presentes.

O painel envia texto livre até 24 horas depois da última mensagem do cliente. Os anexos recebidos aparecem pelo tipo de mídia. A fila exibe até 500 conversas recentes, e cada histórico exibe os 200 itens mais recentes. Mensagens anteriores a 90 dias e conversas sem atualização nesse período são removidas do CRM. As notas ficam visíveis à equipe no painel.

- **Coexistência.** Com o número ativado pela Meta, assine também o campo `smb_message_echoes` no webhook do app. O CRM exibe as novas respostas do WhatsApp Business no histórico. O webhook de novas mensagens e o de respostas do celular usam o mesmo endpoint. [Guia da Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users/#step-3-mirror-new-whatsapp-business-app-messages)
- **Responsável pela conversa.** Cadastre os logins individuais no segredo `STAFF_ACCOUNTS_JSON`, como uma lista de objetos com `usuario`, `nome`, `senha` individual de pelo menos 12 caracteres e `papel` (`atendente`, `gerente` ou `admin`). Atendentes respondem e organizam conversas. Gerentes e administradores também podem editar contatos e respostas rápidas e consultar desempenho e auditoria. A conta compartilhada existente permanece administradora. Cada pessoa entra com a própria conta. Use um `STAFF_SECRET` estável no Worker.
- **Contatos e respostas rápidas.** Na aba **Clientes**, a gerência cadastra nome, WhatsApp, unidade e observações. Contatos sem histórico permanecem no cadastro, sem abrir uma conversa ou habilitar envio por conta própria. Na aba **Respostas rápidas**, gerentes editam os textos usados pela equipe. O atendente revisa a mensagem antes de enviar.
- **Desempenho e auditoria.** Gerentes veem conversas movimentadas, mensagens recebidas e respondidas, encerramentos e tempo médio da primeira resposta nos últimos 7 ou 30 dias. A auditoria registra as ações feitas na conversa, com operador e horário, sem guardar o conteúdo enviado.
- **Busca no histórico.** A busca localiza conversas por nome, telefone e texto das mensagens dentro da retenção do CRM.
- **Fila e pedidos.** A fila começa nas conversas que precisam de resposta, das mais antigas para as mais recentes. Marcar como lida não muda essa prioridade. Use os estados **Aguardando cliente** e **Aguardando loja** e vincule pré-vendas pelo código de quatro caracteres da mesma unidade.

### Variáveis Públicas de Rastreamento e SEO (Cliente)
- `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION`: Token de verificação do Google Search Console.
- `NEXT_PUBLIC_GTM_CONTAINER_ID`: ID do contêiner do Google Tag Manager (ex: `GTM-M8BXJCHB`).
- `NEXT_PUBLIC_GA_MEASUREMENT_ID`: ID da propriedade do Google Analytics 4 (ex: `G-1N8E5G39KF`).
- `NEXT_PUBLIC_GOOGLE_ADS_ID`: ID de conversão do Google Ads.
- `NEXT_PUBLIC_GOOGLE_ADS_WHATSAPP_LABEL`: Rótulo de conversão para cliques no WhatsApp.
- `NEXT_PUBLIC_GOOGLE_ADS_PHONE_LABEL`: Rótulo de conversão para chamadas telefônicas.
- `NEXT_PUBLIC_GOOGLE_ADS_DELIVERY_LABEL`: Rótulo de conversão para consultas de entrega.

---

## Arquitetura de Estilos (CSS)

O projeto adota uma estrutura modular em **8 camadas semânticas** utilizando Tailwind CSS 4 e `@layer`:

```
app/
├── tokens.css          # Variáveis de design tokens (cores, espaçamentos, tipografia)
├── globals.css         # Configurações globais, reset base e utilitários
├── typography.css      # @layer typography (fontes, kerning, motion, escalas)
├── layout-system.css   # @layer layout (grid, containers, CWV, ajustes responsivos)
├── components.css      # @layer components (cards, cabeçalho, rodapé, carrosséis)
├── theme.css           # @layer theme (esquema de cores, contraste acessível WCAG)
├── a11y.css            # Regras estritas de acessibilidade (foco, skip-links, tap targets)
└── overrides.css       # @layer overrides (polimentos específicos e compatibilidade)
```

Estilos exclusivos de componentes (como `encarte.css`, `offers-polish.css` e `whatsapp-fab.css`) permanecem encapsulados nos seus respectivos módulos.

---

## Integração Contínua e Deploy (CI/CD)

O deploy é automatizado via GitHub Actions (`.github/workflows/deploy-cloudflare.yml`):

1. **Lint** (`npm run lint`) — zero tolerância para erros de lint.
2. **Typecheck** (`npm run typecheck`) — checagem estrita de tipos TypeScript.
3. **Testes unitários** (`npm test`) — 12 testes validando regras de negócio, SEO e acessibilidade.
4. **Build** (`npm run build`) — compilação do bundle para Cloudflare Workers.
5. **Testes de HTML renderizado** (`node --test tests/rendered-html.test.mjs`) — validação ponta a ponta do HTML final gerado pelo Worker.
6. **Deploy** — publicação automática no Cloudflare Workers após aprovação de todos os gates de qualidade.

---

## Mapa Operacional da Equipe (`/interno`)

A área interna é organizada em **6 módulos oficiais** a partir de `/interno`:

1. **Produtos** (`/interno/fotos`) — fotos, nomes, descrições, categorias e estoque/revisão.
2. **Publicidade** (`/interno/publicidade`) — banners, vitrine e promoções.
3. **Vendas** (`/interno/vendas`) — abas unificadas de **Pré-vendas**, **Separação**, **Pedidos**, **Recompra**, **Cestas esquecidas** e **Avaliações**.
4. **CRM WhatsApp** (`/interno/crm`) — atendimento e histórico de conversas.
5. **Entregas** (`/interno/entregas`) — cotação lado a lado (Lalamove, Uber Direct, Motoboys BH), comparativo de frete, ocorrências e taxas editáveis por bairro.
6. **WebDecisor** (`/interno/webdecisor`) — vendas 12 meses, clientes e SNGPC.

**Fluxo padrão do pedido:** Site/WhatsApp → Pré-venda → Separação e Etiqueta 80mm/A4 (`/interno/vendas?aba=separacao`) → Despacho em `/interno/entregas` ou Retirada no balcão → Recompra (`/interno/vendas?aba=recompra`).

**Deploy seguro:** antes de publicar no `main`, o workflow `.github/workflows/publicar-site-agora.yml` executa `npm run verificar` (`tsc --noEmit` + testes críticos de expedição, entregas, pré-vendas, kits e painel interno).

<!-- Teste de build de visualização (rascunho): 2026-11-15 -->
