const URL_PROD = "https://xn--uniofarmasabar-8gbu.com.br/interno/separacao";
const URL_LOCAL = "http://localhost:5174/interno/separacao";

const urlInput = document.getElementById("urlDestino");
const qtdInput = document.getElementById("qtdMensagens");
const statusEl = document.getElementById("status");

chrome.storage.sync.get({ urlDestino: URL_PROD, qtdMensagens: 10 }, (cfg) => {
  urlInput.value = cfg.urlDestino || URL_PROD;
  qtdInput.value = String(cfg.qtdMensagens || 10);
});

document.getElementById("presetProd").addEventListener("click", () => {
  urlInput.value = URL_PROD;
});

document.getElementById("presetLocal").addEventListener("click", () => {
  urlInput.value = URL_LOCAL;
});

document.getElementById("salvar").addEventListener("click", () => {
  const urlDestino = urlInput.value.trim() || URL_PROD;
  const qtdMensagens = Math.max(1, Math.min(25, Number.parseInt(qtdInput.value, 10) || 10));
  chrome.storage.sync.set({ urlDestino, qtdMensagens }, () => {
    statusEl.textContent = "✓ Configurações salvas!";
    window.setTimeout(() => { statusEl.textContent = ""; }, 2000);
  });
});
