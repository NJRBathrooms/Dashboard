# Entrada de inquilino no app de aluguéis (POP-ALU-03 no app)

Aprovado em 19/12/2026. Pedido: o fluxo de novo inquilino do POP-ALU-03 entra no app
de casas de aluguel, na aba **Cadastros / Gestão** (antes "Cadastros"). Um formulário
gera os mesmos documentos que o kit feito à mão, o app guarda tudo no Drive, espera os
documentos voltarem assinados e coloca o inquilino na casa no dia do início.

> Este arquivo é servido pelo site, como tudo fora de `api/`: sem nomes, endereços,
> telefones ou valores reais.

## Fluxo

1. **Cadastros / Gestão → Entradas → Novo inquilino** (ou "Novo inquilino" na linha da
   casa / no cartão da casa vaga no painel). Casa existente ou nova (entra como Vacância).
2. O formulário pede casa (rua, cidade, ZIP, cômodos, ano de construção, item 34, óleo,
   dados da Welcome Letter), inquilino (nome, telefone, e-mail, endereço atual, documento
   com foto) e contrato (datas, aluguel, depósito, último aluguel, observações).
   A parte da casa fica guardada na coluna **Ficha da Casa** (aba Casas) e volta
   preenchida no próximo inquilino.
3. **Salvar e gerar documentos**: o navegador gera os PDFs (pdf-lib) e sobe cada um na
   pasta do inquilino no Drive. Depois: **Baixar (ZIP)**, **Compartilhar** (celular),
   **Enviar por e-mail** ou **Documentos** (abrir um a um).
4. O cartão da entrada mostra a checklist do POP com os prazos (E-15 … E+30). Cada passo
   aceita anexo (foto ou PDF do assinado, comprovante), data e nota.
5. Com os passos "de antes" feitos, a entrada fica **Entrada agendada**. No dia do início
   (horário de Massachusetts) o cron diário coloca o inquilino na casa; o anterior vai
   para o histórico. O botão **Confirmar entrada** faz o mesmo na hora.

Status: Rascunho → Aguardando documentos → Entrada agendada → Concluída (ou Cancelada).
A entrada concluída continua na lista até fechar os passos depois de E (vistoria,
chaves, RH161, banco).

## Documentos (os mesmos do kit manual)

| # | Documento | Para |
|---|---|---|
| 00 | Ficha de Entrada (NJR) | uso interno |
| 01 | Rental Application | assinar |
| 02 | Lease RH201 (AcroForm) | assinar |
| 03 | Mold Addendum RH237 | assinar |
| 04 | No-Smoking Addendum RH250 | assinar |
| 05 | Tenant Lead Law Notification | assinar (só casa de antes de 1978 ou sem ano) |
| 06 | Recibo do depósito RHA151 | assinar |
| 07 | Vistoria RH161 | dia da entrada |
| 08 | Welcome Letter | assinar |

O ZIP e o e-mail levam os documentos "para assinar"; a vistoria vai no dia E.
Os carimbos dos GBREB usam as mesmas posições do gerador local
(`POPs e PGPs NJR/_fonte/preencher-entrada.mjs`). As posições dos formulários da NJR
ficam em `api/_modelos/campos.json`, medidas por `POPs e PGPs NJR/_fonte/modelos-app.mjs`.

## Correção (gerar de novo)

- Cada documento guarda um hash dos dados que o preenchem mais a versão do modelo.
- **Corrigir dados** compara com o kit atual e mostra o que muda, o que continua igual
  e o que já estava assinado e vai precisar de nova assinatura. Só gera de novo o que mudou.
- A versão anterior vai para `1 - Entrada/_Versões anteriores` com "(vN)" no nome.
- Passo da checklist já marcado cujo documento mudou volta para "não feito", com a nota
  "Corrigido na vN: assinar de novo".
- O servidor recalcula o plano e recusa registrar um kit em cima de versão desatualizada.

## E-mail

Sai da conta admin pelo Gmail (mesma integração dos outros avisos), com os PDFs em
anexo, assunto e mensagem em português e inglês, editáveis. Cada envio fica registrado
na entrada (data, para, cópia, versão, documentos).

## Lembretes (cron diário)

3 dias antes de E com passos pendentes, passo atrasado, RH161 (E+10) e banco (E+30):
e-mail para quem cuida dos aluguéis e notificação no celular ("Entrada de inquilino").
Cada aviso sai uma vez (registrado na aba Alertas).

## Privacidade

- A pasta do inquilino **nunca** é aberta por link (tem documento pessoal). O app abre
  cada arquivo pela ação `entradaArquivo`, só para quem está logado, e só arquivos da
  própria entrada.
- Os modelos ficam em `api/_modelos/` (fora da parte pública) e saem só pela ação
  `entradaModelo`, depois do login.
- Os dados do proprietário (LESSOR) ficam no servidor (`api/_entradas.js`), não em
  `assets/kit-entrada.js`; o navegador os recebe junto com as posições dos campos.
- Não se guarda CPF nem nome dos pais.

## Técnica

- `assets/kit-entrada.js` (navegador e Node): documentos, checklist, prazos, validação
  (lei de MA: depósito e último aluguel até um aluguel), geração, ZIP.
- `api/_entradas.js`: ações `entrada*` dentro de `rentals-write.js` (limite de 12
  funções do plano Hobby), aba **Entradas** na planilha, pastas no Drive.
- Upload em partes de 2,5 MB (sessão resumable do Drive) e download em partes, por
  causa do limite de 4,5 MB por requisição na Vercel.
- `vercel.json`: `includeFiles: "api/_modelos/**"` em `rentals-write.js`.

## Testes

`scripts/test-entradas-api.js` (Google simulado em `scripts/_mock-google.js`, dados
fictícios): validação, casa nova, pastas sem link, kit de 9 documentos, download em
partes, correção com versão 2, e-mail, lembretes, entrada automática, histórico e
cancelamento. Faz parte de `npm test`.
