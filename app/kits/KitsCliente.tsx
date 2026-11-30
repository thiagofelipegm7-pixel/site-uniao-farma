"use client";

import { useState } from "react";
import type { KitPronto, PromocaoLeveMaisPublica } from "../kits-nao-medicamentos";
import { adicionar, atualizarReserva, formatarCentavos } from "../reserva/reserva-store";

export default function KitsCliente({
  kits,
  leveMais,
}: {
  kits: KitPronto[];
  leveMais: PromocaoLeveMaisPublica[];
}) {
  const [adicionado, setAdicionado] = useState<string | null>(null);

  function adicionarKit(kit: KitPronto) {
    atualizarReserva((estado) => {
      let proximo = estado;
      for (const item of kit.itens) {
        proximo = adicionar(
          proximo,
          {
            unitId: "nacoes",
            nome: item.nome,
            precoCentavos: item.precoCentavos,
            foto: item.foto,
            slug: item.slug,
          },
          1,
        );
      }
      return proximo;
    });
    setAdicionado(kit.id);
  }

  return (
    <main className="kits-pagina">
      <header className="kits-cabeca">
        <p className="kits-eyebrow">Higiene, infantil e cuidado diário</p>
        <h1>Kits prontos e leve mais</h1>
        <p className="kits-lead">
          Combinações práticas do nosso estoque com o preço publicado de cada item. Medicamentos (inclusive isentos de
          prescrição) e itens abrangidos pela NBCAL não participam de combos nem de regras “leve mais”.
        </p>
      </header>

      <section aria-labelledby="kits-prontos-titulo">
        <h2 id="kits-prontos-titulo" className="kits-secao-titulo">Kits de não medicamentos</h2>
        {kits.length === 0 ? (
          <p className="kits-vazio">Nenhum kit disponível no estoque atual. Confira o catálogo completo da loja.</p>
        ) : (
          <div className="kits-grade">
            {kits.map((kit) => (
              <article key={kit.id} id={kit.id} className="kit-card">
                <header>
                  <h3>{kit.titulo}</h3>
                  <p>{kit.subtitulo}</p>
                </header>
                <ul className="kit-itens">
                  {kit.itens.map((item) => (
                    <li key={item.slug}>
                      <a href={`/nacoes-unidas/produtos/${item.slug}`} className="kit-item-link">
                        <img src={item.foto} alt="" width={48} height={48} loading="lazy" />
                        <span className="kit-item-nome">{item.nome}</span>
                        <strong className="kit-item-preco">{formatarCentavos(item.precoCentavos)}</strong>
                      </a>
                    </li>
                  ))}
                </ul>
                <footer className="kit-rodape">
                  <div className="kit-total">
                    <span>Total dos {kit.itens.length} itens</span>
                    <strong>{formatarCentavos(kit.totalCentavos)}</strong>
                  </div>
                  <div className="kit-acoes">
                    <button type="button" className="kit-botao" onClick={() => adicionarKit(kit)}>
                      {adicionado === kit.id ? "Kit adicionado à cesta" : "Adicionar kit à cesta"}
                    </button>
                    {adicionado === kit.id ? (
                      <a href="/reserva" className="kit-ver-cesta">Ver cesta →</a>
                    ) : null}
                  </div>
                </footer>
              </article>
            ))}
          </div>
        )}
      </section>

      {leveMais.length > 0 ? (
        <section className="kits-leve-mais" aria-labelledby="leve-mais-titulo">
          <h2 id="leve-mais-titulo" className="kits-secao-titulo">Leve mais e economize (não medicamentos)</h2>
          <div className="kits-leve-grade">
            {leveMais.map((promo) => (
              <a key={promo.slug} href={`/nacoes-unidas/produtos/${promo.slug}`} className="leve-card">
                {promo.foto ? <img src={promo.foto} alt="" width={56} height={56} loading="lazy" /> : null}
                <div>
                  <strong>{promo.nome}</strong>
                  <p className="leve-faixas">
                    {promo.faixas
                      .map((f) => `Leve ${f.quantidade} por ${formatarCentavos(f.precoUnitarioCentavos)}/un`)
                      .join(" · ")}
                  </p>
                </div>
              </a>
            ))}
          </div>
        </section>
      ) : null}
    </main>
  );
}
