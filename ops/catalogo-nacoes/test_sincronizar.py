import copy, json, os, shutil, subprocess, sys, tempfile, unittest
from datetime import datetime, timezone, timedelta
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sincronizar as S

AGORA = datetime(2026, 11, 5, 17, 0, tzinfo=timezone.utc)


def item(i, preco=10.0, estoque=3):
    return {"CodigoDeBarras": f"789{i:010d}", "Produto": f"PRODUTO {i}", "Apresentacao": "", "Laboratorio": "X", "Estoque": estoque, "Pvenda": preco, "Desconto": 0, "Classe": "PERFUMARIA"}


def origem(n=1500, **kw):
    d = {"loja": "itacolomi", "geradoEm": "2026-11-05T11:00:06", "recebidoEm": "2026-11-05T14:00:22.084Z", "itens": [item(i) for i in range(n)]}
    d.update(kw)
    return d


def catalogo(n=1000, preco=10.0):
    return {"geradoEm": "2026-10-31T20:00:04", "itens": [{"nome": f"P {i}", "lab": "", "preco": preco, "categoria": "Beleza", "isMIP": False} for i in range(n)]}


def restritos(n=100):
    mk = lambda p: [{"nome": f"{p} {i}", "lab": "", "preco": 5.0} for i in range(n)]
    return {"geradoEm": "2026-10-31T20:00:04", "receita": mk("R"), "controlados": mk("C"), "consulte": mk("Q")}


class Origem(unittest.TestCase):
    def test_valido(self):
        self.assertIsNotNone(S.validar_origem(origem(), AGORA))

    def test_recusas(self):
        casos = {
            "sem itens": {"loja": "itacolomi"},
            "loja errada": origem(loja="outra"),
            "poucos itens": origem(n=300),
            "sem geradoEm": origem(geradoEm=None),
            "geradoEm lixo": origem(geradoEm="ontem"),
            "parado há dias": origem(recebidoEm="2026-11-02T14:00:22Z"),
            "futuro": origem(geradoEm="2026-11-09T11:00:00", recebidoEm="2026-11-05T16:59:00Z"),
        }
        for nome, dados in casos.items():
            with self.subTest(nome), self.assertRaises(S.Recusa):
                S.validar_origem(dados, AGORA)

    def test_precos_zerados(self):
        d = origem()
        for it in d["itens"][:400]:
            it["Pvenda"] = 0
        with self.assertRaises(S.Recusa):
            S.validar_origem(d, AGORA)

    def test_sem_campos(self):
        d = origem()
        del d["itens"][0]["Pvenda"]
        with self.assertRaises(S.Recusa):
            S.validar_origem(d, AGORA)

    def test_zero_sem_estoque_nao_conta(self):
        d = origem()
        for it in d["itens"][:600]:
            it["Estoque"], it["Pvenda"] = 0, 0  # item parado sem preço não é motivo para recusar
        self.assertIsNotNone(S.validar_origem(d, AGORA))


class Saida(unittest.TestCase):
    def test_valido_e_queda_pequena(self):
        S.validar_saida(catalogo(), restritos(), catalogo(900), restritos(90))

    def test_queda_maior_que_20_por_cento(self):
        with self.assertRaises(S.Recusa):
            S.validar_saida(catalogo(), restritos(), catalogo(790), restritos())
        with self.assertRaises(S.Recusa):
            S.validar_saida(catalogo(), restritos(), catalogo(), restritos(70))
        S.validar_saida(catalogo(), restritos(), catalogo(790), restritos(), forcar=True)

    def test_precos_zerados_ou_ausentes_no_site(self):
        novo = catalogo()
        for i in novo["itens"][:50]:
            i["preco"] = 0
        with self.assertRaises(S.Recusa):
            S.validar_saida(catalogo(), restritos(), novo, restritos(), forcar=True)  # nem com --forcar

    def test_lista_vazia(self):
        rx = restritos()
        rx["controlados"] = []
        with self.assertRaises(S.Recusa):
            S.validar_saida(catalogo(), restritos(), catalogo(), rx, forcar=True)

    def test_preco_em_massa(self):
        with self.assertRaises(S.Recusa):
            S.validar_saida(catalogo(), restritos(), catalogo(preco=20.0), restritos())
        S.validar_saida(catalogo(), restritos(), catalogo(preco=20.0), restritos(), forcar=True)

    def test_estoque_e_codigo_de_barras_nunca_publicos(self):
        for campo in ("Estoque", "CodigoDeBarras", "ean", "token"):
            novo = catalogo()
            novo["itens"][3][campo] = "x"
            with self.subTest(campo), self.assertRaises(S.Recusa):
                S.validar_saida(catalogo(), restritos(), novo, restritos(), forcar=True)
            rx = restritos()
            rx["receita"][0][campo] = "x"
            with self.subTest(campo + " na lista"), self.assertRaises(S.Recusa):
                S.validar_saida(catalogo(), restritos(), catalogo(), rx, forcar=True)

    def test_item_sem_categoria(self):
        novo = catalogo()
        novo["itens"][0]["categoria"] = ""
        with self.assertRaises(S.Recusa):
            S.validar_saida(catalogo(), restritos(), novo, restritos())


class Mudanca(unittest.TestCase):
    def test_so_a_hora_mudou_publica_a_data_nova(self):
        novo = copy.deepcopy(catalogo()); novo["geradoEm"] = "2026-10-31T23:00:00"
        rx = copy.deepcopy(restritos()); rx["geradoEm"] = novo["geradoEm"]
        self.assertTrue(S.mudou_de_verdade(catalogo(), restritos(), novo, rx))

    def test_avanco_so_da_data_da_receita_publica(self):
        cat, rx = catalogo(), restritos()
        cat["geradoEm"] = "2026-10-31T23:00:00"
        rx_nova = dict(rx, geradoEm=cat["geradoEm"])
        self.assertTrue(S.mudou_de_verdade(cat, rx, cat, rx_nova))

    def test_nada_mudou_nao_publica(self):
        self.assertFalse(S.mudou_de_verdade(catalogo(), restritos(), catalogo(), restritos()))

    def test_novo_dia_atualiza_a_data(self):
        novo = catalogo(); novo["geradoEm"] = "2026-11-01T08:00:00"
        self.assertTrue(S.mudou_de_verdade(catalogo(), restritos(), novo, restritos()))

    def test_preco_mudou_publica(self):
        novo = catalogo(); novo["itens"][5]["preco"] = 11.0
        self.assertTrue(S.mudou_de_verdade(catalogo(), restritos(), novo, restritos()))


class SoEstoque(unittest.TestCase):
    def test_troca_so_o_estoque_e_preserva_preco(self):
        antigo = {"geradoEm": "2026-11-29T12:00:00", "itens": [
            {"nome": "A", "lab": "L", "preco": 10.0, "restam": 3, "categoria": "Beleza"},
            {"nome": "B", "lab": "L", "preco": 12.0, "categoria": "Beleza"},
        ]}
        novo = {"geradoEm": "2026-11-30T12:00:00", "itens": [
            {"nome": "A", "lab": "L", "preco": 99.0, "esgotado": True},
            {"nome": "B", "lab": "L", "preco": 12.0, "restam": 2},
        ]}
        self.assertEqual(S.aplicar_estoque(antigo, novo), 2)
        a, b = antigo["itens"]
        self.assertEqual(a["preco"], 10.0)            # preço não muda nesta rotina
        self.assertEqual(a["esgotado"], True)
        self.assertNotIn("restam", a)                 # saiu do estoque baixo
        self.assertEqual(b["restam"], 2)
        self.assertEqual(a["categoria"], "Beleza")    # campos fora do estoque ficam

    def test_sem_mudanca_de_estoque_devolve_zero(self):
        antigo = {"itens": [{"nome": "A", "lab": "L", "preco": 10.0, "restam": 3}]}
        novo = {"itens": [{"nome": "A", "lab": "L", "preco": 10.0, "restam": 3}]}
        self.assertEqual(S.aplicar_estoque(antigo, novo), 0)

    def test_item_ambiguo_ou_ausente_fica_como_esta(self):
        antigo = {"itens": [{"nome": "A", "lab": "L", "restam": 3}]}
        novo = {"itens": [{"nome": "A", "lab": "L"}, {"nome": "A", "lab": "L", "restam": 1}]}
        self.assertEqual(S.aplicar_estoque(antigo, novo), 0)
        self.assertEqual(antigo["itens"][0]["restam"], 3)


class ModosDeSincronizacao(unittest.TestCase):
    def test_estoque_e_completo_podem_usar_o_mesmo_envio(self):
        antigo, rx_antiga = catalogo(), restritos()
        envio = origem()
        novo, rx_nova = copy.deepcopy(antigo), copy.deepcopy(rx_antiga)
        novo["geradoEm"] = rx_nova["geradoEm"] = envio["geradoEm"]
        antigo["itens"][0]["restam"] = 1
        antigo["itens"][1]["esgotado"] = True
        novo["itens"][0].update(esgotado=True, preco=11.0)
        novo["itens"][1]["restam"] = 2

        validar_origem = S.validar_origem
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            dados = base / "app/nacoes-unidas/produtos/dados"
            publico = base / "public/dados/nacoes"
            scripts = base / "scripts"
            dados.mkdir(parents=True)
            publico.mkdir(parents=True)
            scripts.mkdir()
            shutil.copy2(Path(S.DADOS).parent / "imagens.ts", dados.parent)
            shutil.copy2(Path(S.DADOS).parent / "arvore-categorias.json", dados.parent)
            for nome in ("nomes-corrigidos.json", "marcas-pelo-nome.json", "palavras-busca.json", "marcas-corrigidas.json"):
                shutil.copy2(Path(S.DADOS) / nome, dados)
            shutil.copy2(Path(S.RAIZ) / "app/nome-exibicao-palavras.json", base / "app")
            shutil.copy2(Path(S.RAIZ) / "scripts/gerar-assets-catalogo.mjs", scripts)
            arquivo = base / "export.json"
            cat_path, rx_path = (dados / nome for nome in S.ARQUIVOS_META)

            def gravar(path, valor):
                path.write_text(json.dumps(valor), encoding="utf-8")

            def gerar_indice():
                subprocess.run(["node", str(scripts / "gerar-assets-catalogo.mjs")], check=True, stdout=subprocess.DEVNULL)

            def gerar(*cmd):
                if Path(cmd[1]).name == "gerar.py":
                    gravar(cat_path, novo)
                    gravar(rx_path, rx_nova)
                elif Path(cmd[1]).name == "gerar-assets-catalogo.mjs":
                    gerar_indice()

            gravar(cat_path, antigo)
            gravar(rx_path, rx_antiga)
            gravar(arquivo, envio)
            gerar_indice()
            with (
                patch.multiple(S, DADOS=str(dados), PUBLICO=str(publico), rodar=gerar),
                patch.object(S, "validar_origem", side_effect=lambda d: validar_origem(d, AGORA)),
                patch.object(S, "saida_github") as saida,
                patch.object(S, "resumo"),
            ):
                args = ["--arquivo", str(arquivo)]
                self.assertEqual(S.main(args + ["--so-estoque"]), 0)
                cat_estoque = S.ler(cat_path)
                self.assertEqual(cat_estoque["geradoEm"], envio["geradoEm"])
                self.assertTrue(cat_estoque["itens"][0]["esgotado"])
                self.assertNotIn("restam", cat_estoque["itens"][0])
                self.assertEqual(cat_estoque["itens"][1]["restam"], 2)
                self.assertNotIn("esgotado", cat_estoque["itens"][1])
                self.assertEqual(cat_estoque["itens"][0]["preco"], 10.0)
                self.assertEqual(S.ler(rx_path), rx_antiga)
                disponiveis = {i["slug"]: i for i in S.ler(publico / "catalogo-busca.json")}
                esgotados = {i["slug"] for i in S.ler(publico / "esgotados-busca.json")}
                self.assertNotIn("p-0", disponiveis)
                self.assertIn("p-0", esgotados)
                self.assertEqual(disponiveis["p-1"]["precoCentavos"], 1000)
                self.assertNotIn("p-1", esgotados)
                indice = S.ler(publico / "catalogo-index.json")
                self.assertEqual(indice["geradoEm"], envio["geradoEm"])
                grupo = next(g for g in indice["grupos"] if g["slug"] == "beleza")
                fatias = (S.ler(publico / f"catalogo/{grupo['slug']}/p{n}.json") for n in range(1, grupo["paginas"] + 1))
                itens = {i["slug"]: i for fatia in fatias for i in fatia}
                self.assertTrue(itens["p-0"]["esgotado"])
                self.assertEqual(itens["p-0"]["preco"], 10.0)
                self.assertEqual(itens["p-1"]["restam"], 2)

                # Nem mesmo o modo completo pode retroceder o estoque publicado.
                anterior = origem(geradoEm="2026-11-05T10:50:00")
                gravar(arquivo, anterior)
                self.assertEqual(S.main(args), 0)
                saida.assert_called_with("mudou", "false")
                self.assertEqual(S.ler(cat_path), cat_estoque)

                gravar(arquivo, envio)
                saida.reset_mock()
                self.assertEqual(S.main(args), 0)
                self.assertEqual(S.ler(cat_path), novo)
                self.assertEqual(S.ler(rx_path), rx_nova)
                saida.assert_any_call("mudou", "true")

                self.assertEqual(S.main(args), 0)
                saida.assert_called_with("mudou", "false")


if __name__ == "__main__":
    unittest.main()
