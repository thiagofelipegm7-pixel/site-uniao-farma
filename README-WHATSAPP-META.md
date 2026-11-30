# Configurar o webhook do WhatsApp Business

## 360dialog (inclui Coexistência)

O CRM aceita webhooks de mensagens, ecos enviados pelo app do celular (`smb_message_echoes`), sincronização de contatos (`smb_app_state_sync`) e lotes de histórico quando o provedor os encaminhar. O envio de respostas usa `https://waba-v2.360dialog.io/messages` e a chave secreta do canal.

No Cloudflare Worker, configure como secrets:

- `WHATSAPP_PROVIDER=360dialog`
- `WHATSAPP_360DIALOG_API_KEY_NACOES` com a API key do canal Nações Unidas (use variáveis equivalentes para outras unidades). `WHATSAPP_360DIALOG_API_KEY` pode ser usada quando houver apenas um canal.
- `WHATSAPP_360DIALOG_WEBHOOK_SECRET` com um segredo aleatório longo, criado para este webhook.
- `WHATSAPP_PHONE_ID_NACOES` com o Phone Number ID mostrado no 360dialog Hub.
- `CRM_WHATSAPP_ENABLED=on`

No 360dialog Hub, abra o canal da unidade, edite **Channel Webhook**, informe `https://xn--uniofarmasabar-8gbu.com.br/api/whatsapp/webhook` e configure o cabeçalho adicional `x-uniao-farma-webhook-secret` com o mesmo segredo. Se usar Multi-Webhook, adicione esse URL como destino e inclua o mesmo cabeçalho. Ative o envio dos eventos da conta e teste o webhook antes de conectar o número.

Não envie a API key nem o segredo pelo CRM, GitHub ou chat. A API key é específica do canal. O webhook só aceita requisições com o cabeçalho secreto configurado.

Para Coexistência, use no 360dialog o fluxo próprio **WhatsApp Business app / Coexistence**. O webhook de número recebe mensagens e ecos do celular depois que a URL estiver configurada. A documentação da 360dialog diz que clientes diretos podem precisar sincronizar/consultar o histórico pelo Hub; eventos históricos enviados ao webhook são importados sem marcar as conversas antigas como não lidas. A ativação pode desvincular dispositivos complementares do WhatsApp Business.

## Meta Cloud API direta

Use este passo a passo no painel da Meta. O endpoint público é:

`https://xn--uniofarmasabar-8gbu.com.br/api/whatsapp/webhook`

1. Acesse `developers.facebook.com`, abra o app da União Farma e entre em **WhatsApp → Configuration**. Em algumas contas o caminho aparece como **Use cases → Customize → Configuration**.
2. Em **Callback URL**, cole o endpoint acima.
3. Em **Verify token**, informe exatamente o mesmo valor usado em `WHATSAPP_VERIFY_TOKEN`.
4. Clique em **Verify and save**.
5. Em **Manage**, inscreva o campo **messages**.
6. Anote o **Phone Number ID** de cada número Cloud API e preencha:
   - `WHATSAPP_PHONE_ID_FATIMA`
   - `WHATSAPP_PHONE_ID_NACOES`
   - `WHATSAPP_PHONE_ID_ITACOLOMI`

No Cloudflare, abra **Workers & Pages → o Worker do site → Settings → Variables and Secrets → Production** e crie os cinco secrets do `.env.example`: `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET` e os três `WHATSAPP_PHONE_ID_*`. Use **Encrypt** e faça um novo deploy depois de salvar. Nunca coloque os valores no GitHub.

Como os contadores e a deduplicação são permanentes, o Worker também precisa de um binding D1 com o nome `DB`: em **Settings → Bindings → Add → D1 database**, escolha a base do site e use `DB` como variável. O deploy deve aplicar a migration que está em `drizzle/`.

O painel da Meta fornece o **App Secret** em **App settings → Basic**. Ele deve ser salvo somente como `WHATSAPP_APP_SECRET`; o webhook usa esse secret para validar `X-Hub-Signature-256`.

Para testar, envie uma mensagem real para um dos números Cloud API e abra `/interno/metricas`. O evento deve aparecer como `conversation_received`, sem texto, nome ou telefone do cliente. Clique no site é `whatsapp_click`; pedido concluído só é marcado pela loja como `order_completed`.
