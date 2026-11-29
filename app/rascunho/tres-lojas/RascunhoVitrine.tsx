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
import { ROTULO_LOJA_LONGO } from "./estoque-exemplo";
import { usarLojaRascunho } from "./usarLojaRascunho";

export default function RascunhoVitrine({ produtos }: { produtos: ProdutoRascunho[] }) {
  const [loja, escolher] = usarLojaRascunho();
  const unit = UNITS.find((item) => item.id === loja) ?? UNITS[1];

  return (
    <>
      <SeletorLoja loja={loja} onEscolher={escolher} />
      <ul className="rascunho-grade">
        {produtos.map((produto) => {
          const status = statusNaLoja(produto, loja);
          const sugestao = lojaSugerida(produto, loja);
          const href = `/rascunho/tres-lojas/produtos/${produto.slug}`;
          const pedido = buildWhatsAppUrl(unit, `Oi, União Farma ${ROTULO_LOJA_LONGO[loja]}! Quero consultar: ${produto.nome}`, {
            campaign: "rascunho_tres_lojas",
            content: `${loja}_card`,
          });
          return (
            <li key={produto.slug} className="rascunho-card">
              <a href={href} className="rascunho-card-foto">
                {produto.foto ? (
                  <img src={produto.foto} alt={produto.nome} width={320} height={320} />
                ) : (
                  <span>Sem foto</span>
                )}
              </a>
              <div className="rascunho-card-corpo">
                <p className="rascunho-card-lab">{produto.lab}</p>
                <h2>
                  <a href={href}>{produto.nome}</a>
                </h2>
                <p className="rascunho-card-preco">{formatBRL(produto.preco)}</p>
                <p className={`rascunho-status is-${status}`}>
                  {rotuloStatus(status, loja)}
                  {ehExemplo(loja) ? <><span> </span><span className="rascunho-exemplo">{ESTOQUE_EXEMPLO_AVISO}</span></> : null}
                </p>
                {sugestao ? (
                  <p className="rascunho-sugestao">
                    {rotuloStatus("disponivel", sugestao)}
                    {ehExemplo(sugestao) ? <><span> </span><span className="rascunho-exemplo">{ESTOQUE_EXEMPLO_AVISO}</span></> : null}
                  </p>
                ) : null}
                <a className="button button-whatsapp" href={pedido} target="_blank" rel="noopener noreferrer">
                  <LogoWhatsApp size={20} />
                  Pedir no WhatsApp da {ROTULO_LOJA_LONGO[loja]}
                </a>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
