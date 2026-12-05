import type { Metadata } from "next";
/* eslint-disable @next/next/no-html-link-for-pages -- Native links avoid the Vinext client-navigation failure. */
import { SiteDirectoryLinks } from "../SiteDirectoryLinks";
import MarcaUniao from "../shop/MarcaUniao";

export const metadata: Metadata = {
  title: "Política de Privacidade",
  description: "Política de Privacidade e uso de cookies do site da União Farma.",
  alternates: {
    canonical: "/privacidade",
  },
};

export default function PrivacyPage() {
  return (
    <div className="legal-page">
      <div className="legal-container">
        <a className="legal-brand" href="/" aria-label="União Farma Drogaria e Perfumaria: página inicial">
          <MarcaUniao claro />
        </a>

        <p className="section-kicker">Privacidade e transparência</p>
        <h1>Política de Privacidade</h1>
        <p className="legal-updated">Última atualização: 5 de dezembro de 2026.</p>

        <section>
          <h2>1. Quem é responsável pelo site</h2>
          <p>
            O site é mantido pela União Farma, Drogaria e Perfumaria com unidades em Sabará/MG. Para
            assuntos relacionados à privacidade, você pode entrar em contato pelos telefones e
            WhatsApps informados na página de unidades.
          </p>
        </section>

        <section>
          <h2>2. Quais dados podem ser tratados</h2>
          <p>O site pode tratar as seguintes categorias de dados:</p>
          <ul>
            <li>Dados técnicos de navegação, quando você aceita cookies opcionais.</li>
            <li>Informações fornecidas voluntariamente ao iniciar uma conversa pelo WhatsApp.</li>
            <li>Dados necessários para responder consultas, pedidos e solicitações de atendimento.</li>
            <li>
              Buscas feitas no site, de forma anônima: guardamos só o texto da busca, o dia e uma contagem, sem IP, cookie ou qualquer
              identificação de quem buscou, e apagamos depois de 90 dias. O mesmo vale para a contagem de qual produto foi aberto depois de
              uma busca, que ajuda a mostrar primeiro o que as pessoas mais procuram. Termos de saúde sensível, números longos e e-mails são descartados.
            </li>
            <li>
              Lembrete de recompra, só se você marcar a caixa &quot;Quero receber lembrete pelo WhatsApp quando estiver na hora de repor meus
              produtos&quot; ao fechar a cesta (ela vem desmarcada): guardamos seu nome, seu celular, os produtos da cesta, o texto que você
              aceitou e a data. Uns 30 dias depois, alguém da equipe pode mandar uma mensagem pelo WhatsApp lembrando de produtos de uso
              contínuo que não são medicamento (fralda, higiene, dermocosmético, perfumaria, suplemento). Medicamento nunca entra no lembrete.
              Nada é enviado automaticamente. Para parar, responda SAIR: apagamos seu nome e celular e não mandamos mais. Esses dados são
              apagados em até 90 dias.
            </li>
            <li>
              Aviso de cesta esquecida, só se você marcar a caixa &quot;Se eu não terminar o pedido, a loja pode me chamar no WhatsApp com o
              link da cesta&quot; (ela vem desmarcada): guardamos seu nome, seu celular, os itens da cesta (nunca medicamento), o texto que
              você aceitou e a data. Se o pedido não for fechado em cerca de 2 horas, alguém da equipe pode mandar uma mensagem pelo
              WhatsApp com o link para retomar a cesta. Medicamento nunca entra. Nada é enviado automaticamente. O conteúdo dessa
              mensagem não é guardado. Para parar, responda SAIR. Esses dados são apagados em até 7 dias, ou antes se o pedido for
              fechado ou se a equipe descartar o aviso.
            </li>
            <li>
              Aviso de retirada, só se você escolher retirar na loja e informar seu WhatsApp nesse campo (obrigatório para enviar o pedido): usamos o número
              apenas para a equipe avisar que o pedido está pronto. A mensagem é enviada por uma pessoa da equipe, nunca automaticamente.
              O número é apagado quando o pedido é retirado e, de qualquer forma, em até 90 dias.
            </li>
            <li>
              Dados do pedido, quando você toca em &quot;Enviar pedido pelo WhatsApp&quot;: guardamos o nome, o endereço (só na entrega), o
              celular com DDD (obrigatório nos dois modos, entrega e retirada, para enviar o pedido) e a forma de pagamento que você escolheu na cesta, junto com os produtos. Usamos apenas para a equipe separar
              e entregar ou retirar esse pedido. Esses dados são apagados quando o pedido é concluído e, de qualquer forma, em até 90 dias. Pedidos cancelados ficam guardados na área da equipe (aba Cancelados) até esse prazo.
            </li>
            <li>
              Pedido de avaliação no Google, só se você marcar a caixa &quot;Depois da retirada ou da entrega, a loja pode me chamar no
              WhatsApp pedindo uma avaliação no Google&quot; (ela vem desmarcada): guardamos seu nome, seu celular, o texto que você
              aceitou e a data, ligados ao pedido. Um dia depois de a venda ser marcada como concluída (retirada ou entrega), alguém da
              equipe pode mandar uma mensagem pelo WhatsApp com o link para avaliar a loja certa no Google. A mensagem fala só de
              atendimento, retirada e entrega: nunca cita produto, remédio ou saúde, e não oferece desconto ou vantagem em troca da
              avaliação. Nada é enviado automaticamente. O conteúdo dessa mensagem não é guardado. Para parar, responda SAIR. Esses
              dados são apagados em até 7 dias, ou antes se a equipe descartar o aviso.
            </li>
          </ul>
          <p>
            A busca por voz, quando você toca no microfone, usa o reconhecimento de fala do seu navegador: o áudio é tratado pelo serviço do
            próprio navegador, sob as regras dele. Este site recebe apenas o texto da busca e não guarda nem envia áudio.
          </p>
          <p>
            Leitura de receita (página Ler receita): primeiro o seu próprio aparelho tenta ler o texto da foto ou do PDF, sem enviar
            nada. Se não conseguir, a imagem é enviada a um serviço de leitura automática por inteligência artificial (Google Gemini
            ou Cloudflare Workers AI) só para identificar os nomes e as doses dos remédios. A receita é dado de saúde: este site não
            grava a foto nem o PDF, não os guarda em cache e não os registra em log. Para limitar abusos, guarda apenas um resumo
            irreversível do endereço de internet e a contagem de leituras por período. O tratamento pelo serviço de leitura também
            segue as regras do Google ou da Cloudflare. Se preferir, envie a receita direto ao farmacêutico pelo WhatsApp.
          </p>
          <p>
            O conteúdo das mensagens enviadas pelo WhatsApp não é armazenado diretamente por este
            site. O tratamento também está sujeito às regras da plataforma WhatsApp/Meta.
          </p>
        </section>

        <section>
          <h2>3. Finalidades</h2>
          <ul>
            <li>Direcionar você para a unidade escolhida.</li>
            <li>Responder consultas sobre preço, estoque, entrega e serviços.</li>
            <li>Lembrar você de repor produtos que não são medicamento, só quando você pede (consentimento, que pode ser retirado a qualquer momento respondendo SAIR).</li>
            <li>Pedir uma avaliação no Google sobre o atendimento, a retirada ou a entrega, só quando você pede (consentimento, que pode ser retirado a qualquer momento respondendo SAIR).</li>
            <li>Medir o desempenho do site e das campanhas, quando houver consentimento.</li>
            <li>Melhorar a navegação e a experiência de atendimento. Quando uma busca no site não encontra produto, guardamos só o texto da busca (sem acento), o dia e uma contagem, de forma anônima: sem IP, sem cookie e sem identificar quem digitou, e sem termos de saúde sensível. Usamos para saber quais produtos e palavras faltam, e apagamos depois de 90 dias.</li>
          </ul>
        </section>

        <section>
          <h2>4. Cookies e ferramentas de análise</h2>
          <p>
            Google Analytics, Meta Pixel e Microsoft Clarity (mapa de calor e gravação da visita) são
            opcionais e somente são carregados após sua autorização no banner de cookies. No Clarity,
            a busca, o nome, o telefone, o endereço e as telas de pedido ficam mascarados; o painel
            interno da equipe não é medido. Você pode rejeitar esses cookies e continuar usando o
            site normalmente.
          </p>
          <p>
            A preferência fica salva no seu navegador. O botão “Cookies”, exibido no canto da tela,
            permite reabrir as opções.
          </p>
        </section>

        <section>
          <h2>5. Compartilhamento</h2>
          <p>
            Os dados podem ser tratados por fornecedores necessários ao funcionamento do site e do
            atendimento, como hospedagem, Google, Meta, Microsoft Clarity e WhatsApp, respeitando as finalidades
            informadas e as configurações escolhidas pelo usuário.
          </p>
        </section>

        <section>
          <h2>6. Seus direitos</h2>
          <p>
            Você pode solicitar informações, correção, atualização, exclusão ou esclarecimentos
            sobre o tratamento de seus dados, observadas as obrigações legais aplicáveis. Entre em
            contato pelos canais das unidades para registrar a solicitação.
          </p>
        </section>

        <section>
          <h2>7. Segurança e retenção</h2>
          <p>
            São adotadas medidas razoáveis para proteger os dados e limitar o tratamento ao período
            necessário para atendimento, cumprimento de obrigações e defesa de direitos.
          </p>
        </section>

        <section>
          <h2>8. Alterações nesta política</h2>
          <p>
            Esta política pode ser atualizada para refletir mudanças no site, nos serviços ou nas
            regras aplicáveis. A data da versão mais recente será informada no início da página.
          </p>
        </section>

        <div className="legal-actions">
          <a className="button button-whatsapp compact-button" href="/ofertas">
            Ver ofertas
          </a>
          <a className="button button-whatsapp compact-button" href="/#unidades-rapidas">
            Ver canais de atendimento
          </a>
          <a className="button button-call compact-button" href="/termos">
            Ler Termos de Uso
          </a>
        </div>

        <nav className="legal-site-map" aria-label="Navegação do site">
          <SiteDirectoryLinks />
        </nav>
      </div>
    </div>
  );
}
