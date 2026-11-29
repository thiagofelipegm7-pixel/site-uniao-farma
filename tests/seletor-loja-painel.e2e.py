"""Auditoria e2e da troca de lojas no painel interno (Vite local, sessão de demonstração)."""
from __future__ import annotations

import os
import re
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

BASE = os.environ.get("BASE_URL", "http://127.0.0.1:4178").rstrip("/")
USER = os.environ.get("STAFF_E2E_USER", "")
PASS = os.environ.get("STAFF_E2E_PASS", "")
if not USER:
    p = Path("/tmp/uf-painel-e2e-user")
    USER = p.read_text(encoding="utf-8").strip() if p.exists() else "demo"
if not PASS:
    p = Path("/tmp/uf-painel-e2e-pass")
    PASS = p.read_text(encoding="utf-8").strip() if p.exists() else "uniao-demo-local"

LOJAS = [
    {"id": "fatima", "curto": "Fátima", "whatsapp": "5531987381786", "tem_estoque": False},
    {"id": "nacoes", "curto": "Nações", "whatsapp": "5531987629909", "tem_estoque": True},
    {"id": "itacolomi", "curto": "Itacolomi", "whatsapp": "5531994936960", "tem_estoque": False},
]

TELAS = [
    ("/interno", "início"),
    ("/interno/fotos", "produtos"),
    ("/interno/revisao", "revisão"),
    ("/interno/estoque", "estoque"),
    ("/interno/catalogo", "catálogo"),
    ("/interno/publicidade", "publicidade"),
    ("/interno/vendas", "vendas"),
    ("/interno/crm", "CRM WhatsApp"),
    ("/interno/entregas", "entregas"),
    ("/interno/metricas", "métricas"),
    ("/interno/erros", "erros do site"),
    ("/interno/pedidos", "pedidos"),
    ("/interno/pre-vendas", "pré-vendas"),
    ("/interno/cestas", "cestas"),
    ("/interno/recompra", "recompra"),
    ("/interno/avaliacoes", "avaliações"),
    ("/interno/colecoes", "coleções"),
    ("/interno/galeria", "galeria"),
    ("/interno/promocoes", "promoções"),
    ("/interno/whatsapp", "whatsapp"),
]

ROTAS_ESTOQUE = {
    "/interno/fotos",
    "/interno/estoque",
    "/interno/catalogo",
    "/interno/revisao",
    "/interno/vendas",
    "/interno/crm",
    "/interno/entregas",
    "/interno/metricas",
    "/interno/pedidos",
    "/interno/pre-vendas",
    "/interno/cestas",
    "/interno/recompra",
}

APIS_ESTOQUE = (
    "/api/interno/estoque",
    "/api/interno/catalogo",
    "/api/interno/revisao",
    "/api/interno/fotos",
    "/api/interno/funil",
)

problemas: list[str] = []


def falha(msg: str) -> None:
    problemas.append(msg)
    print("FALHA:", msg, flush=True)


def ok(msg: str) -> None:
    print("OK:", msg, flush=True)


def eh_api_estoque(url: str) -> bool:
    path = url.split("?", 1)[0]
    return any(path.endswith(p) or f"{p}/" in path for p in APIS_ESTOQUE)


def anexar(page, bag: dict) -> None:
    def on_console(msg) -> None:
        if msg.type in ("error", "warning"):
            bag["console"].append({"tipo": msg.type, "texto": msg.text, "url": page.url})

    def on_pageerror(err) -> None:
        bag["page_errors"].append({"texto": str(err), "url": page.url})

    def on_response(res) -> None:
        if res.status >= 400:
            bag["http"].append({"status": res.status, "url": res.url, "page": page.url})

    def on_request(req) -> None:
        if bag.get("contar_apis") and eh_api_estoque(req.url):
            bag["apis"].append({"url": req.url, "page": page.url})

    page.on("console", on_console)
    page.on("pageerror", on_pageerror)
    page.on("response", on_response)
    page.on("request", on_request)


def esperar_pronta(page) -> None:
    page.locator('[data-loja-painel-pronta="sim"]').wait_for(timeout=15_000)


def loja_atual(page) -> str | None:
    return page.locator("[data-loja-painel-atual]").get_attribute("data-loja-painel-atual")


def escolher(page, loja_id: str) -> None:
    if page.locator(".seletor-loja-painel-menu").count() == 0:
        page.locator(".seletor-loja-painel-chip").click()
        page.locator(".seletor-loja-painel-menu").wait_for(state="visible")
    page.locator(f'[data-loja-painel="{loja_id}"]').click()
    page.locator(f'[data-loja-painel-atual="{loja_id}"]').wait_for(timeout=10_000)


def login(page) -> None:
    page.goto(f"{BASE}/interno", wait_until="domcontentloaded")
    if "/interno/entrar" not in page.url:
        esperar_pronta(page)
        return
    page.locator('input[name="user"]').fill(USER)
    page.locator('input[name="pass"]').fill(PASS)
    page.locator('button[type="submit"]').click()
    page.wait_for_url(lambda url: "/interno/entrar" not in str(url), timeout=20_000)
    esperar_pronta(page)


def main() -> int:
    with sync_playwright() as p:
        browser = p.firefox.launch(headless=True)
        context = browser.new_context(viewport={"width": 1280, "height": 800})
        page = context.new_page()
        bag = {"console": [], "page_errors": [], "http": [], "apis": []}
        anexar(page, bag)
        try:
            login(page)
            ok(f"login local em {page.url}")

            escolher(page, "fatima")
            salvo = page.evaluate("() => localStorage.getItem('painel-loja')")
            if salvo != "fatima":
                falha(f"localStorage não gravou Fátima (foi {salvo!r})")
            page.reload(wait_until="domcontentloaded")
            esperar_pronta(page)
            if loja_atual(page) != "fatima":
                falha("depois do reload, a loja não permaneceu Fátima")
            else:
                ok("persiste Fátima depois do reload")

            page.evaluate("() => localStorage.setItem('painel-loja', 'fatima')")
            flashes: list[str] = []
            page.expose_function("__ufFlash", lambda t: flashes.append(t))
            page.evaluate(
                """() => {
                  const obs = new MutationObserver(() => {
                    const body = document.body?.innerText || "";
                    if (/acabaram|vão acabar|estoque baixo|enviando o estoque/.test(body)
                        && !/Estoque desta loja ainda não está integrado/.test(body)) {
                      window.__ufFlash?.(body.slice(0, 200));
                    }
                  });
                  obs.observe(document.documentElement, { subtree: true, childList: true, characterData: true });
                }"""
            )
            page.reload(wait_until="domcontentloaded")
            esperar_pronta(page)
            if flashes:
                falha(f"piscada de conteúdo da Nações com Fátima salva: {flashes[0]}")
            else:
                ok("sem piscada de números da Nações ao recarregar na Fátima")

            page.evaluate("() => localStorage.setItem('painel-loja', 'loja-inventada')")
            page.reload(wait_until="domcontentloaded")
            esperar_pronta(page)
            if loja_atual(page) != "nacoes":
                falha("valor inválido no localStorage não caiu na Nações")
            else:
                ok("valor inválido cai na Nações")

            page.locator(".seletor-loja-painel-chip").focus()
            page.keyboard.press("Enter")
            page.locator(".seletor-loja-painel-menu").wait_for(state="visible")
            ativo = page.evaluate("() => document.activeElement?.getAttribute('data-loja-painel')")
            if not ativo:
                falha("ao abrir o menu, o foco não foi para um item")
            else:
                ok(f"foco no item {ativo} ao abrir o menu")
            page.keyboard.press("ArrowDown")
            depois = page.evaluate("() => document.activeElement?.getAttribute('data-loja-painel')")
            if not depois or depois == ativo:
                falha("ArrowDown não moveu o foco no menu")
            else:
                ok(f"ArrowDown foi de {ativo} para {depois}")
            outline = page.evaluate(
                """() => {
                  const el = document.activeElement;
                  if (!el) return "";
                  const s = getComputedStyle(el);
                  return `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}`;
                }"""
            )
            if "solid" not in (outline or "") or "0px" in (outline or ""):
                falha(f"foco visível ausente no item do menu ({outline})")
            else:
                ok(f"foco visível no menu: {outline}")
            page.keyboard.press("Escape")
            if page.locator(".seletor-loja-painel-menu").count():
                falha("Escape não fechou o menu")
            else:
                ok("Escape fecha o menu e devolve o foco ao chip")
            if not page.evaluate("() => document.activeElement?.classList.contains('seletor-loja-painel-chip')"):
                falha("depois do Escape, o foco não voltou ao chip")
            page.locator(".seletor-loja-painel-chip").click()
            page.locator(".seletor-loja-painel-menu").wait_for(state="visible")
            page.mouse.click(900, 200)
            page.wait_for_timeout(250)
            if page.locator(".seletor-loja-painel-menu").count():
                falha("clique fora não fechou o menu")
            else:
                ok("clique fora fecha o menu")

            bag2 = {"console": [], "page_errors": [], "http": [], "apis": []}
            page2 = context.new_page()
            anexar(page2, bag2)
            page2.goto(f"{BASE}/interno", wait_until="domcontentloaded")
            esperar_pronta(page2)
            escolher(page, "itacolomi")
            try:
                page2.locator('[data-loja-painel-atual="itacolomi"]').wait_for(timeout=8_000)
                ok("a outra aba acompanhou a troca (Itacolomi)")
            except Exception:
                falha("a outra aba não atualizou quando a loja mudou")
            page2.close()

            for path, nome in TELAS:
                bag["apis"].clear()
                page.goto(f"{BASE}{path}", wait_until="domcontentloaded")
                esperar_pronta(page)
                if page.locator(".seletor-loja-painel").count() == 0:
                    falha(f"seletor ausente em {nome} ({path})")
                    continue
                for loja in LOJAS:
                    bag["apis"].clear()
                    bag["contar_apis"] = False
                    escolher(page, loja["id"])
                    page.wait_for_timeout(50)
                    bag["apis"].clear()
                    bag["contar_apis"] = True
                    page.wait_for_timeout(400)
                    if loja_atual(page) != loja["id"]:
                        falha(f"{nome}: a troca para {loja['id']} não atualizou a tela")
                        continue
                    try:
                        texto = page.locator(".interno-corpo, .painel-inicio").first.inner_text()
                    except Exception:
                        texto = page.locator("body").inner_text()
                    if loja["tem_estoque"]:
                        if "Estoque desta loja ainda não está integrado" in texto and path in ROTAS_ESTOQUE:
                            falha(f"{nome}: Nações mostrou o aviso de estoque não integrado")
                    elif path in ROTAS_ESTOQUE:
                        if "Estoque desta loja ainda não está integrado" not in texto:
                            falha(f"{nome}: {loja['curto']} não mostrou o aviso de estoque")
                        if re.search(r"acabaram ·|vão acabar|estoque baixo", texto):
                            falha(f"{nome}: {loja['curto']} mostrou números de estoque da Nações")
                        if bag["apis"]:
                            urls = ", ".join(a["url"] for a in bag["apis"])
                            falha(f"{nome}: {loja['curto']} chamou API de estoque da Nações: {urls}")
                    if path == "/interno" and (loja["tem_estoque"] or "Abrir o WhatsApp" in texto):
                        link = page.locator('a.pi-acao[href*="wa.me"]')
                        if link.count():
                            href = link.get_attribute("href") or ""
                            if loja["whatsapp"] not in href:
                                falha(f"início: WhatsApp de {loja['curto']} era {href}")
                            else:
                                ok(f"WhatsApp de {loja['curto']} aponta para {loja['whatsapp']}")
                if loja_atual(page) != "itacolomi":
                    falha(f"{nome}: a loja não ficou em Itacolomi ao terminar as trocas")
                ok(f"telas ok: {nome}")

            escolher(page, "fatima")
            page.goto(f"{BASE}/interno/publicidade", wait_until="domcontentloaded")
            esperar_pronta(page)
            if loja_atual(page) != "fatima":
                falha("ao ir para Publicidade, a loja não permaneceu Fátima")
            else:
                ok("a loja permanece ao navegar entre telas")

            recolher = page.locator(".nav-interna-recolher")
            if recolher.count():
                recolher.click()
                if page.locator(".nav-interna--recolhida").count() == 0:
                    falha("o botão Recolher não recolheu o menu")
                else:
                    escolher(page, "nacoes")
                    if loja_atual(page) != "nacoes":
                        falha("a troca falhou com o menu recolhido")
                    else:
                        ok("troca funciona com o menu recolhido")
                    recolher.click()

            page.set_viewport_size({"width": 390, "height": 844})
            page.goto(f"{BASE}/interno", wait_until="domcontentloaded")
            esperar_pronta(page)
            abrir = page.locator(".nav-interna-abrir")
            if abrir.count() and abrir.is_visible():
                abrir.click()
                page.locator(".nav-interna--mobile-aberta").wait_for(timeout=5_000)
            page.locator(".seletor-loja-painel-chip").scroll_into_view_if_needed()
            escolher(page, "fatima")
            if loja_atual(page) != "fatima":
                falha("a troca falhou no celular")
            else:
                ok("troca funciona no celular")

            hidrata = [e for e in bag["console"] + bag["page_errors"] if re.search(r"hydrat", e.get("texto") or "", re.I)]
            if hidrata:
                falha("aviso de hidratação: " + " | ".join(e["texto"] for e in hidrata))
            else:
                ok("sem avisos de hidratação")
            if bag["page_errors"]:
                falha("erro de página: " + " | ".join(e["texto"] for e in bag["page_errors"][:6]))
            def ruido_dev(texto: str) -> bool:
                return bool(re.search(
                    r"eval\(\) is not supported in this environment|unsafe-eval|React will never use eval\(\) in production",
                    texto or "",
                    re.I,
                ))
            erros_js = [
                e
                for e in bag["console"]
                if e["tipo"] == "error"
                and not re.search(r"favicon|Failed to load resource.*painel-inicio-", e["texto"] or "")
                and "404" not in (e["texto"] or "")
                and not ruido_dev(e["texto"] or "")
            ]
            if erros_js:
                falha("erros de console: " + " | ".join(e["texto"] for e in erros_js[:8]))
            else:
                ok("sem erros de script no console")
            falhas5 = [h for h in bag["http"] if h["status"] >= 500]
            if falhas5:
                print("HTTP 5xx (podem ser dados locais ausentes):", falhas5[:12], flush=True)
        except Exception as erro:
            falha(repr(erro))
        finally:
            browser.close()

    if problemas:
        print(f"\n{len(problemas)} problema(s) na troca de lojas.", flush=True)
        return 1
    print("\nTroca de lojas: auditoria e2e passou.", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
