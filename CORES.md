# CORES — Paleta Oficial, Contraste e Direção Cromática

**Escopo:** todo código de interface do site público e do painel interno da União Farma (CSS, componentes React, SVGs, estados visuais e temas sazonais).  
**Prioridade:** detalha a **Direção Artística** (`CLAUDE.md`, nível 3). Em qualquer conflito, sempre vencem:
1. Limite legal (`CONFORMIDADE.md`, `R-xx`)
2. Acessibilidade WCAG 2.2 AAA (`ACCESSIBILITY.md`, `A-01`, `A-02`, `A-04`, `A-08`)
3. Conversão, Copywriting e SEO-IA (`CONVERSAO.md`, `COPYWRITING.md`, `SEO-IA.md`)

---

## 1. Paleta oficial do site público (únicas 5 cores permitidas)

| Uso autorizado | Hexadecimal | Papel |
| --- | --- | --- |
| **Verde-água da marca** | `#9FE3D6` | Exclusivo do cabeçalho (`header.shop-header`) e dos botões de adicionar à cesta (página de produto e botão `+` dos cartões) |
| **Branco puro** | `#FFFFFF` | Fundo da página, superfícies, cartões e texto sobre botão `#000000` |
| **Preto puro** | `#000000` | Todo texto, links, pílulas/botões principais, estados selecionados e único tom escuro |
| **Vermelho de erro** | `#B3261E` | Mensagens, ícones e validações de erro |
| **Amarelo de aviso** | `#FFE600` | Avisos e alertas de atenção (sempre com texto `#000000`) |

> **Estritamente proibido no site público:** qualquer tom de cinza (`#c4c8cd`, `#bdbdbd`, `#d5d9dd`, `#666`, `#999` etc.), verde fora do cabeçalho e do botão de adicionar à cesta, degradê perolado, sombra colorida, sombra com luz branca e `inset`.

---

## 2. Matriz de contraste verificada (WCAG 2.2 AAA)

Referência direta das regras `A-01` (texto normal ≥ **7:1**, texto grande ≥ **4,5:1**) e `A-02` (não texto ≥ **3:1**).

### Combinações aprovadas

| Texto / Ícone | Fundo | Razão aproximada | Nível | Regra de uso |
| --- | --- | --- | --- | --- |
| `#000000` | `#FFFFFF` | **21,0 : 1** | AAA | Padrão obrigatório para textos, títulos, preços e links |
| `#FFFFFF` | `#000000` | **21,0 : 1** | AAA | Botões principais (pílula preta), tags selecionadas e CTA |
| `#000000` | `#9FE3D6` | **14,43 : 1** | AAA | Cabeçalho e botão de adicionar à cesta (`+` / reservar) |
| `#000000` | `#FFE600` | **16,57 : 1** | AAA | Avisos, faixas de atenção e destaques de alerta |
| `#B3261E` | `#FFFFFF` | **6,54 : 1** | AA | **Proibido em texto corrido normal no site público** (não atinge 7:1 AAA). Usar `#000000` (21:1) no texto do erro e `#B3261E` apenas no ícone ou borda lateral (ou em texto grande/negrito ≥ 18,66 px) |

### Combinações proibidas

| Combinação | Razão aproximada | Motivo da proibição |
| --- | --- | --- |
| `#FFFFFF` sobre `#9FE3D6` | **1,46 : 1** | Ilegível; viola `A-01` |
| `#FFFFFF` sobre `#FFE600` | **1,27 : 1** | Ilegível; viola `A-01` |
| Qualquer cinza claro/médio em texto | < 7,0 : 1 | Viola `A-01` e `CLAUDE.md` |
| Verde-escuro/esverdeado no lugar de preto | — | Substituído por `#000000` (`tests/paleta-sobras.test.mjs`) |

---

## 3. Regras (`COR-01` a `COR-12`)

- **COR-01 — Paleta fechada no site público:** toda cor visível em páginas públicas deve pertencer às 5 cores da Seção 1.
- **COR-02 — Zero cinzas no site público:** textos secundários, legendas, placeholders e pílulas como *Esgotado* usam `#000000` e `#FFFFFF`, nunca cinza (`tests/paleta-sobras.test.mjs`).
- **COR-03 — Escopo restrito do `#9FE3D6`:** o verde-água só pode aparecer em `header.shop-header` e nos botões de adicionar à cesta. Páginas institucionais, de bairro, ofertas, entrega e receita não usam verde de fundo nem contorno verde.
- **COR-04 — Preto e branco sem linhas nem divisores:** superfícies são cartões `#FFFFFF` sem borda (`border-color: transparent`). Exceção obrigatória de acessibilidade: campos de formulário (`input`, `select`, `textarea`) mantêm contorno `#000000` para garantir ≥ 3:1 (`A-02`).
- **COR-05 — Independência de cor (`A-04`) e erro em AAA:** erro (`#B3261E`), aviso (`#FFE600`), seleção e esgotado nunca dependem só da cor; vêm com texto claro, ícone ou mudança de forma. Para cumprir **7:1 (`A-01`)**, texto corrido de erro usa `#000000` sobre `#FFFFFF`, ficando `#B3261E` restrito a ícone, borda lateral ou título grande/negrito.
- **COR-06 — Sombras e superfícies limpas:** proibidos degradê perolado, sombra colorida, sombra com luz branca e `box-shadow: inset`. Quando houver profundidade, usar apenas sombra preta suave.
- **COR-07 — Temas sazonais (`app/tema-sazonal.ts`):** variações sazonais (ex.: Black Friday) devem manter razão ≥ 7:1 no texto e não podem reduzir contraste de CTAs, preços ou avisos sanitários.
- **COR-08 — Painel interno (`/interno` e `/interno/crm`):** por ser ferramenta operacional autenticada (`noindex`), pode usar fundos suaves e acentos semânticos (verde, âmbar, vermelho) para status, fila e alertas de SLA (ex.: `is-alert` acima de 5 min), desde que mantenham contraste acessível (`≥ 4,5:1` / `≥ 7:1` no texto principal) e foco visível.
- **COR-09 — Ícones oficiais de terceiros:** marcas oficiais (como o ícone verde do WhatsApp `#25D366` ou selo da Anvisa) são permitidas apenas dentro do próprio ícone vetorial oficial, nunca como cor de fundo de botão ou cartão do site.
- **COR-10 — Camada CSS, proibição de estilo inline e tokens legados:** overrides da direção artística ficam dentro de `@layer base-direcao` em `app/base-direcao.css` (e `app/home-direcao.css` na home). Componentes públicos não devem usar `style={{ color: ... }}` ou `style={{ background: ... }}` com cores fora da paleta. **Aviso sobre `app/tokens.css`:** variáveis legadas (`--uf-muted`, `--uf-paper`, `--uf-offer`, `--uf-green`) existem apenas por compatibilidade histórica e são **proibidas** em código novo do site público — use sempre as 5 cores da Seção 1.
- **COR-11 — Estados de foco e interação:** `:focus-visible` nunca pode ser removido (`A-08`), com contorno mínimo de `2px` em `#000000` (ou contraste ≥ 3:1 no painel interno), vencendo a regra "sem linha" da direção artística.
- **COR-12 — Integridade pelos testes:** toda alteração de cor ou CSS deve manter passando `tests/paleta-sobras.test.mjs`, `tests/a11y-static.test.mjs` e `tests/acessibilidade-auditoria.test.mjs`.

---

## 4. Gatilhos Mentais e Psicologia das Cores (`COR-13` a `COR-40`)

Toda decisão cromática voltada à conversão deve respeitar o limite legal (`R-xx`), a acessibilidade AAA (`A-xx`) e a paleta fechada de 5 cores (`COR-01`). **Cor não cria urgência falsa nem disfarça risco sanitário: ela direciona a atenção para a ação real com menor atrito cognitivo.**

### Mapa rápido: gatilho mental × cor permitida

| Gatilho mental | Cor permitida | Aplicação autorizada | Proibição rígida |
| --- | --- | --- | --- |
| **Efeito Von Restorff (isolamento)** | `#9FE3D6` ou `#000000` | 1 único CTA dominante por cartão ou dobra (`C-03`) | Dois botões concorrentes na mesma cor de destaque |
| **Confiança clínica e higiene** | `#FFFFFF` (≥ 75% da tela) | Fundo limpo em `/receita`, produto, cesta e checkout | Poluição visual, bordas múltiplas ou fundos escuros |
| **Autoridade e decisão firme** | `#000000` com texto `#FFFFFF` | Pílula principal de fechar pedido, confirmar ou chamar loja | Texto apagado, cinza ou botão secundário com mesmo peso |
| **Interrupção e bloqueio real** | `#B3261E` | Erro de validação, falha de rede ou impedimento legal (Portaria 344/98) | Usar vermelho para promoção, escassez falsa ou botão comum |
| **Atenção seletiva e freio** | `#FFE600` com texto `#000000` | Máximo 1 aviso importante por dobra (ex.: horário ou retenção) | Mais de 1 bloco amarelo visível ou texto branco sobre amarelo |
| **Seleção e polaridade clara** | `#000000` ↔ `#FFFFFF` | Chip ativo, aba selecionada, variação escolhida (`A-04`) | Indicar seleção apenas trocando tom de cinza |
| **Alívio pós-ação** | `#FFFFFF` + `#000000` (ou `#9FE3D6` no `+`) | Toast discreto, confirmação de cesta sem bloquear o fluxo | Modal agressivo ou banner piscante |
| **Urgência operacional (CRM)** | Semântico (`#B43428` / `#9A5200` no `/interno`) | Apenas quando fila real passa de `5 min` sem resposta (`C-14`) | Alerta permanente sem métrica real |
| **Proteção contra Dark Patterns** | `#000000` e `#FFFFFF` (21:1) | Botões de aceitar e recusar (cookies, lembretes) com mesmo peso visual | Esconder "Recusar" em tom fraco ou menor contraste (`R-11`, `L-4`) |

### Regras rígidas (`COR-13` a `COR-40`)

- **COR-13 — Efeito Von Restorff (1 único foco dominante):** em cada dobra de tela ou cartão de produto, **no máximo 1 ação** pode receber preenchimento dominante (`#9FE3D6` para adicionar à cesta ou pílula `#000000` para avançar/chamar). Ações secundárias ficam em texto `#000000` ou contorno simples, nunca competindo em igualdade cromática (`C-03`).
- **COR-14 — Proporção clínica 75 / 15 / 10:** em qualquer página pública, no mínimo **75%** da área visível deve permanecer em `#FFFFFF` (sensação de farmácia limpa e calma), cerca de **15%** em `#000000` (tipografia, ícones e CTA de fechamento) e no máximo **10%** em `#9FE3D6` (cabeçalho e ação de cesta). Acima de 10%, o verde-água perde efeito de contraste psicológico.
- **COR-15 — Autoridade de fechamento em `#000000`:** ações de decisão final (*Concluir pedido*, *Enviar no WhatsApp*, *Escolher loja*) usam pílula `#000000` com texto `#FFFFFF` (21:1), comunicando firmeza e clareza sem apelo promocional.
- **COR-16 — Orçamento rígido do `#B3261E` (fadiga de alerta):** o vermelho só pode aparecer em **erro de formulário/rede** ou **restrição sanitária real** (ex.: item não vendido no site). É proibido usar `#B3261E` em etiquetas de preço, botões de compra ou banners decorativos — o excesso dessensibiliza o usuário para avisos de saúde.
- **COR-17 — Proibição absoluta de escassez/urgência cromática falsa:** nunca usar `#B3261E` ou `#FFE600` para simular *"Últimas unidades"*, *"Resta N"*, *"Só hoje"* falso ou cronômetro regressivo (`L-1`, `L-2`). Toda cor de alerta deve corresponder a um fato verificável.
- **COR-18 — Blindagem sanitária em medicamentos (`R-06`, `R-07`, `R-10`):** em páginas, listas ou buscas de medicamentos sob prescrição, controlados (Portaria 344/98) e antimicrobianos, é **proibido** aplicar `#FFE600` promocional, destaque de oferta ou botão `+` em `#9FE3D6`. Esses itens usam apenas `#FFFFFF` e `#000000` (e `#B3261E` apenas no aviso legal de retenção/não venda online, quando aplicável).
- **COR-19 — Dose única de `#FFE600`:** no máximo **1 elemento amarelo por dobra** visível. O texto sobre `#FFE600` é obrigatoriamente `#000000` (16,57:1), acompanhado de ícone ou palavra-chave explícita (`A-04`). Dois blocos amarelos na mesma tela anulam o gatilho de atenção seletiva.
- **COR-20 — Ancoragem visual de preço sem cinza nem vermelho:** em ofertas permitidas (higiene, beleza, perfumaria e cuidado diário), o preço atual e o preço anterior/economia são diferenciados por **tamanho e peso tipográfico em `#000000` sobre `#FFFFFF`** (`COR-02`, `COR-23`), nunca por cinza apagado (ilegal pela `A-01`) nem vermelho apelativo (`COR-16`).
- **COR-21 — Neutralização da dor do pagamento (`/reserva`):** na etapa final da cesta, o resumo de valores e o reforço *"nada é cobrado no site — pague só na entrega ou retirada"* devem ficar em superfície `#FFFFFF` limpa, sem `#B3261E` ou `#FFE600` ao redor do total, evitando associação subconsciente de perigo/perda ao momento do fechamento.
- **COR-22 — Memória procedural (consistência rígida):** `#9FE3D6` significa sempre *"marca no topo ou colocar item na cesta"*; `#000000` sólido significa *"avançar/confirmar"*; `#B3261E` significa *"erro/impedimento"*; `#FFE600` significa *"atenção"*. Nunca inverter esses papéis entre páginas (ex.: usar `#9FE3D6` para aviso de erro ou `#B3261E` para botão de ação).
- **COR-23 — Hierarquia de 3 níveis sem cinza:** como cinzas são proibidos (`COR-02`), a prioridade psicológica da informação vem exclusivamente de **tamanho (`clamp`), peso (`700` vs `400`), espaçamento e inversão `#000000`/`#FFFFFF`**, preservando 21:1 até nas legendas secundárias (suporte ao público 65+ e baixa visão).
- **COR-24 — Acolhimento sem julgamento em saúde (`/receita`):** na tela de envio de receita e no modal `LerReceita`, nunca exibir `#B3261E` antes de uma falha real de leitura ou envio. O estado inicial deve ser inteiramente calmo (`#FFFFFF` + `#000000`) para reduzir ansiedade em prescrições sensíveis.
- **COR-25 — Zona de respiro ao redor do gatilho:** todo botão dominante (`#9FE3D6` ou `#000000`) e todo preço principal deve ter respiro limpo em `#FFFFFF` ao redor (sem colar em outro bloco colorido ou texto longo), multiplicando a visibilidade do alvo sem precisar aumentar ruído visual.
- **COR-26 — Polaridade binária para seleção ativa:** filtros selecionados, abas ativas e opções de entrega escolhidas invertem para fundo `#000000` com texto `#FFFFFF` (ou borda `#000000` espessa + ícone `✓`), reforçados por `aria-pressed`/`aria-selected` (`A-04`). Nunca usar variação sutil de tom para indicar escolha.
- **COR-27 — Alívio pós-ação sem bloqueio:** confirmações de sucesso (*item adicionado*, *copiado*, *salvo*) devem aparecer em superfície limpa com texto `#000000` (`role="status"`), sem `#B3261E`/`#FFE600` e sem travar a tela, mantendo a fluidez até o envio no WhatsApp.
- **COR-28 — Gatilho de SLA real no painel e CRM (`/interno`):** acentos visuais de alerta (`.is-alert` em `#FFF9F0` / `#9A5200` / `#B43428`) só podem acender quando uma métrica operacional real ultrapassar o limite (ex.: conversa aguardando resposta há mais de **5 minutos**, conforme `C-14` e `P-20`). Em estado normal, o painel permanece neutro e calmo.
- **COR-29 — Proibição de Dark Patterns cromáticos (`R-11`, `L-4`):** em banners de cookies, caixas de consentimento (LGPD) e opções de recusa/saída, é **estritamente proibido** dar destaque cromático apenas ao botão *"Aceitar"* enquanto rebaixa *"Recusar"* ou *"Configurar"* com baixo contraste. Ambos devem ter contraste pleno e área de toque `≥ 48 px` (`A-10`).
- **COR-30 — Teste dos 3 filtros antes de pintar:** antes de aplicar `#9FE3D6`, `#FFE600` ou `#B3261E` a qualquer novo elemento, o código deve passar nos 3 filtros:
  1. **Legal:** não promove medicamento nem induz compra impulsiva (`R-06`, `R-07`, `R-10`)?
  2. **Acessível:** atinge `≥ 7:1` (texto) ou `≥ 3:1` (não texto) e funciona em escala de cinza (`A-01`, `A-04`)?
  3. **Psicológico:** existe apenas 1 foco dominante na dobra e o significado da cor bate com `COR-22`?
- **COR-31 — Controle cromático de fotos e banners:** fotos de produto ficam sempre sobre fundo `#FFFFFF` limpo, com **zero** selo ou badge colorido sobre a imagem. Texto sobre banner usa faixa sólida (`#000000` com `#FFFFFF` ou `#FFFFFF` com `#000000`) garantindo ≥ 7:1 (`A-01`), nunca texto solto sobre fotografia colorida.
- **COR-32 — Curva cromática do funil (desaceleração intencional):** o estímulo de cor diminui conforme o cliente avança para o fechamento:
  - *Descoberta (Home/Busca):* `#9FE3D6` no cabeçalho e no `+` para estimular ação rápida.
  - *Decisão (Produto):* `#9FE3D6` concentrado no botão da cesta; restante em `#FFFFFF` + `#000000`.
  - *Fechamento (`/reserva`) e Saúde (`/receita`):* silêncio cromático (`#FFFFFF` + `#000000`) para reduzir ansiedade e transmitir seriedade clínica.
- **COR-33 — Estado desabilitado sem cinza:** como cinza é proibido (`COR-02`), botão `disabled` no site público usa fundo `#FFFFFF`, texto `#000000` (21:1) e contorno tracejado `#000000` (sem `opacity` reduzida que viole `A-01`), sempre acompanhado de texto claro indicando o que falta preencher ou escolher.
- **COR-34 — Teste de legibilidade 65+, daltonismo e uso ao ar livre:** toda tela pública deve permanecer 100% compreensível em **escala de cinza** (validando `A-04`) e legível sob brilho baixo ou luz solar direta na rua (validando 21:1 / ≥ 7:1 de `A-01`).
- **COR-35 — Teto anti-inflação cromática no celular (390 px):** em qualquer dobra visível sem rolagem no celular, é proibido ultrapassar **1 bloco `#FFE600`**, **1 aviso `#B3261E`** e **0 selos coloridos sobre fotos** de cartão.
- **COR-36 — Modo claro fixo e Alto Contraste do sistema (`forced-colors: active`):** o site público declara `color-scheme: light` (`app/layout.tsx`) para impedir que o modo escuro automático do navegador quebre a paleta clínica. Em `@media (forced-colors: active)` (Alto Contraste do Windows/Android), botões, cartões interativos e `:focus-visible` mantêm contorno explícito (`ButtonText` e `Highlight`) para não desaparecerem quando o sistema remove sombras e fundos.
- **COR-37 — Contrato fixo por componente (zero ambiguidade):** todo componente público deve obedecer exatamente à tabela abaixo:

| Componente | Fundo | Texto / Ícone | Borda | Foco (`:focus-visible`) |
| --- | --- | --- | --- | --- |
| Cabeçalho (`header.shop-header`) | `#9FE3D6` | `#000000` | `0` | `3px solid #000000` |
| Botão `+` / Adicionar à cesta | `#9FE3D6` | `#000000` | `0` | `3px solid #000000` |
| CTA Principal (fechar/chamar) | `#000000` | `#FFFFFF` | `0` | `3px solid #000000` (offset `2px`) |
| Botão Secundário | `#FFFFFF` | `#000000` | `2px solid #000000` | `3px solid #000000` |
| Botão Desabilitado (`:disabled`) | `#FFFFFF` | `#000000` (`opacity: 1`) | `2px dashed #000000` | — |
| Campo de Formulário (`input`/`select`/`textarea`) | `#FFFFFF` | `#000000` | `1–2px solid #000000` | `3px solid #000000` |
| Cartão de Produto / Medicamento | `#FFFFFF` | `#000000` | `0` (`transparent`) | `3px solid #000000` |
| Mensagem de Erro | `#FFFFFF` | `#000000` + ícone/borda `#B3261E` | `4px` lateral `#B3261E` (opcional) | — |
| Aviso de Atenção (máx. 1/dobra) | `#FFE600` | `#000000` | `0` | — |

- **COR-38 — Proibição de `opacity < 1` em texto e botões públicos:** reduzir `opacity` (ex.: `0.9`, `0.7`, `0.5`) transforma `#000000` em cinza disfarçado, violando `COR-02` e `A-01`. Todo texto e botão público usa `opacity: 1` (exceção apenas para animações transitórias respeitando `prefers-reduced-motion: reduce`).
- **COR-39 — Limite numérico exato de sombra:** quando permitida (`COR-06`), `box-shadow` usa estritamente `rgba(0, 0, 0, alpha)` com `0.06 <= alpha <= 0.22`, nunca `inset` e nunca RGB diferente de `0, 0, 0`.
- **COR-40 — Travamento matemático no CI (`tests/cores.test.mjs`):** as razões de contraste das 5 cores oficiais são recalculadas por luminância relativa WCAG 2.2 em cada execução de `npm test`, e os 30 arquivos públicos são auditados automaticamente contra cores inline fora da paleta, `opacity < 1` e tokens legados (`--uf-muted`, `--uf-paper`, `--uf-offer`, `--uf-green`, `--color-teal-`).

---

## 5. Exceções registradas

| ID | Onde | Regra afetada | Motivo | Garantia |
| --- | --- | --- | --- | --- |
| `EC-01` | Banner de cookies (`AnalyticsConsent.tsx` / `base-direcao.css`) | `COR-01` (paleta de 5 cores) | Usa `#04564f` e `#086f66` travados por `tests/cookies-banner.test.mjs` | Contraste > 8,9:1 (AAA), alvos ≥ 48 px (`A-10`) e botão de recusa com o mesmo destaque (`COR-29`) |
| `EC-02` | Ícone oficial do WhatsApp (`#25D366`) e selo da Anvisa | `COR-01` / `COR-09` | Identidade visual oficial de terceiros | Restrito ao SVG do ícone; nunca usado como fundo de botão ou cartão |
| `EC-03` | Tema sazonal Black Friday (`app/tema-black-friday.css`) | `COR-01` / `COR-07` | Destaque dourado `#FFC400` sobre `#000000` aprovado pelo proprietário em 27/11/2026 e travado por `tests/tema-black-friday.test.mjs` | Contraste 12,9:1 (AAA), sem vermelho e sem alteração de layout (CLS 0) |

---

## 6. Verificação e checklist final

Antes de concluir qualquer alteração visual ou de CSS:

```powershell
node --experimental-strip-types --import ./tests/ts-resolve-hook.mjs --test tests/cores.test.mjs tests/paleta-sobras.test.mjs tests/a11y-static.test.mjs tests/acessibilidade-auditoria.test.mjs
```

- [ ] Há alguma cor fora de `#9FE3D6`, `#FFFFFF`, `#000000`, `#B3261E`, `#FFE600` no site público (salvo `EC-01`/`EC-02`)?
- [ ] Existe algum cinza, degradê perolado, sombra colorida, `inset` ou uso de token legado (`--uf-muted`, `--uf-paper`, `--uf-offer`)?
- [ ] `#9FE3D6` está restrito ao cabeçalho e aos botões de adicionar à cesta (≤ 10% da dobra, `COR-03`, `COR-14`)?
- [ ] Cada dobra/cartão tem no máximo 1 CTA dominante (Von Restorff, `COR-13`)?
- [ ] Medicamentos com receita, controlados e antimicrobianos estão 100% livres de `#FFE600` promocional e de `#9FE3D6` (`COR-18`)?
- [ ] `#B3261E` e `#FFE600` estão restritos a erro/restrição real, com texto do erro em `#000000` (21:1) e no máximo 1 aviso por dobra no celular 390 px (`COR-05`, `COR-16`, `COR-17`, `COR-19`, `COR-35`)?
- [ ] Fotos de produto têm fundo `#FFFFFF` limpo sem selos coloridos em cima, e banners têm faixa sólida ≥ 7:1 (`COR-31`)?
- [ ] Botões desabilitados evitam cinza/opacidade baixa e mantêm texto legível (`COR-33`)?
- [ ] Consentimentos e recusas (cookies/LGPD) têm contraste igual sem dark pattern (`COR-29`)?
- [ ] A tela continua clara em escala de cinza, sob luz solar e em `forced-colors: active` (`COR-34`, `COR-36`)?
- [ ] Os testes de paleta, cores e acessibilidade passaram sem afrouxar asserções?
