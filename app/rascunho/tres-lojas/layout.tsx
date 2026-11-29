import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./rascunho-tres-lojas.css";

export const metadata: Metadata = {
  title: { absolute: "Rascunho: um site com 3 lojas" },
  description: "Prévia de como o site funcionaria com estoque das três lojas. Fátima e Itacolomi usam dados de exemplo.",
  robots: { index: false, follow: false },
};

export default function RascunhoTresLojasLayout({ children }: { children: ReactNode }) {
  return (
    <div className="rascunho-tres-lojas">
      <p className="rascunho-faixa" role="note">
        Isto é um rascunho. A Nações Unidas usa estoque real. Fátima e Itacolomi usam dados de exemplo.
      </p>
      <header className="rascunho-topo">
        <p>
          União Farma
          <span>Sabará · rascunho</span>
        </p>
      </header>
      {children}
    </div>
  );
}
