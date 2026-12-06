(() => {
  const URL_PADRAO = "https://xn--uniofarmasabar-8gbu.com.br/interno/separacao";
  const QTD_MENSAGENS_PADRAO = 10;
  const BTN_ID = "uf-wpp-enviar-separacao-btn";

  function codificarBase64Url(texto) {
    const bytes = new TextEncoder().encode(texto);
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function obterNomeContato() {
    const header = document.querySelector("#main header");
    if (!header) return "";
    const seletores = [
      "span[dir='auto'][title]",
      "div[role='button'] span[dir='auto']",
      "span[dir='auto']",
    ];
    for (const sel of seletores) {
      const el = header.querySelector(sel);
      const txt = el?.getAttribute("title") || el?.textContent || "";
      const limpo = txt.trim();
      if (limpo && !/^(online|digitando|visto por|clique aqui)/i.test(limpo)) {
        return limpo;
      }
    }
    return "";
  }

  function extrairTextoConversa(qtdMensagens) {
    const selecao = window.getSelection()?.toString()?.trim();
    const contato = obterNomeContato();
    const prefixo = [];
    if (contato) {
      const digitos = contato.replace(/\D/g, "");
      if (digitos.length >= 10 && digitos.length <= 13) {
        prefixo.push(`Tel: ${contato}`);
      } else {
        prefixo.push(`Cliente: ${contato}`);
      }
    }

    if (selecao && selecao.length >= 3) {
      return [...prefixo, selecao].join("\n");
    }

    const painel = document.querySelector("#main");
    if (!painel) return prefixo.join("\n");

    const blocos = Array.from(painel.querySelectorAll("[data-pre-plain-text]"));
    const linhas = [];
    for (const bloco of blocos) {
      const textoEl = bloco.querySelector("span.selectable-text") || bloco;
      const texto = (textoEl.innerText || textoEl.textContent || "").trim();
      if (texto) linhas.push(texto);
    }

    if (linhas.length === 0) {
      const fallback = Array.from(painel.querySelectorAll("span.selectable-text"))
        .map((el) => (el.innerText || el.textContent || "").trim())
        .filter(Boolean);
      linhas.push(...fallback);
    }

    const recentes = linhas.slice(-Math.max(1, Math.min(25, qtdMensagens)));
    return [...prefixo, ...recentes].join("\n").trim();
  }

  function obterConfig() {
    return new Promise((resolve) => {
      try {
        chrome.storage.sync.get(
          { urlDestino: URL_PADRAO, qtdMensagens: QTD_MENSAGENS_PADRAO },
          (res) => resolve(res || { urlDestino: URL_PADRAO, qtdMensagens: QTD_MENSAGENS_PADRAO }),
        );
      } catch {
        resolve({ urlDestino: URL_PADRAO, qtdMensagens: QTD_MENSAGENS_PADRAO });
      }
    });
  }

  async function aoClicarEnviar(botao) {
    const cfg = await obterConfig();
    const texto = extrairTextoConversa(cfg.qtdMensagens || QTD_MENSAGENS_PADRAO);
    if (!texto || texto.length < 3) {
      botao.textContent = "Sem mensagens";
      window.setTimeout(() => {
        botao.textContent = "Enviar p/ Separação";
      }, 1800);
      return;
    }
    const base = (cfg.urlDestino || URL_PADRAO).trim().replace(/\?.*$/, "");
    const payload = codificarBase64Url(texto.slice(0, 1800));
    const destino = `${base}?wpp=${payload}`;
    window.open(destino, "uf-separacao-painel");
    botao.textContent = "Enviado ✓";
    window.setTimeout(() => {
      botao.textContent = "Enviar p/ Separação";
    }, 1800);
  }

  function injetarBotaoSeNecessario() {
    const header = document.querySelector("#main header");
    if (!header) return;
    if (document.getElementById(BTN_ID)) return;

    const botao = document.createElement("button");
    botao.id = BTN_ID;
    botao.type = "button";
    botao.className = "uf-wpp-btn-separacao";
    botao.textContent = "Enviar p/ Separação";
    botao.title = "Lê as últimas mensagens (ou o texto selecionado) e abre o pedido preenchido na Separação União Farma";
    botao.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      void aoClicarEnviar(botao);
    });

    header.appendChild(botao);
  }

  const observer = new MutationObserver(() => injetarBotaoSeNecessario());
  observer.observe(document.documentElement, { childList: true, subtree: true });
  injetarBotaoSeNecessario();
})();
