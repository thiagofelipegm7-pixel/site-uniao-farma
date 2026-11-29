"use client";

import LogoWhatsApp from "../../LogoWhatsApp";
import { formatBRL } from "../../nacoes-unidas/produtos/catalogo";
import { UNITS, buildWhatsAppUrl } from "../../site-config";
import SeletorLoja from "./SeletorLoja";
import {
  ESTOQUE_EXEMPLO_AVISO,
  ehExemplo,
  lojaSugerida,
  rotuloStatus,
  statusNaLoja,
  type ProdutoRascunho,
} from "./disponibilidade";
import { ROTULO_LOJA_LONGO, type LojaRascunho } from "./estoque-exemplo";
import { usarLojaRascunho } from "./usarLojaRascunho";

const LOJAS: LojaRascunho[] = ["nacoes", "fatima", "itacolomi"];

export default function RascunhoProduto({ produto }: { produto: ProdutoRascunho }) {
  const [loja, escolher] = usarLojaRascunho();
  const unit = UNITS.find((item) => item.id === loja) ?? UNITS[1];
  const status = statusNaLoja(produto, loja);
  const sugestao = lojaSugerida(produto, loja);
  const pedido = buildWhatsAppUrl(unit, `Oi, União Farma ${ROTULO_LOJA_LONGO[loja]}! Quero consultar: ${produto.nome}`, {
    campaign: "rascunho_tres_lojas",
    content: `${loja}_produto`,
  });

  return (
    <>
      <SeletorLoja loja={loja} onEscolher={escolher} />
      <article className="rascunho-produto">
        <div className="rascunho-produto-foto">
          {produto.foto ? <img src={produto.foto} alt={produto.nome} width={480} height={480} /> : <span>Sem foto</span>}
        </div>
        <div className="rascunho-produto-corpo">
          <p className="rascunho-card-lab">{produto.lab}</p>
          <h1>{produto.nome}</h1>
          <p className="rascunho-card-preco">{formatBRL(produto.preco)}</p>
          <ul className="rascunho-disp-lista">
            {LOJAS.map((id) => {
              const situacao = statusNaLoja(produto, id);
              return (
                <li key={id} className={`rascunho-status is-${situacao}`}>
                  {rotuloStatus(situacao, id)}
                  {ehExemplo(id) ? <><span> </span><span className="rascunho-exemplo">{ESTOQUE_EXEMPLO_AVISO}</span></> : null}
                </li>
              );
            })}
          </ul>
          {sugestao ? (
            <p className="rascunho-sugestao">
              Nesta loja não está disponível. {rotuloStatus("disponivel", sugestao)}
              {ehExemplo(sugestao) ? <><span> </span><span className="rascunho-exemplo">{ESTOQUE_EXEMPLO_AVISO}</span></> : null}
            </p>
          ) : null}
          <a className="button button-whatsapp" href={pedido} target="_blank" rel="noopener noreferrer">
            <LogoWhatsApp size={22} />
            Pedir no WhatsApp da {ROTULO_LOJA_LONGO[loja]}
          </a>
        </div>
      </article>
    </>
  );
}
