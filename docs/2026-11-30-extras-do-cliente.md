# Extras do cliente — valor combinado, serviço extra e material extra

Aprovado em 30/11/2026. Pedido do Nilmar: quando o cliente pede algo a mais, o app
precisa mostrar separado o que era o **valor combinado**, o que é **serviço extra**
acordado e o que é **material extra** comprado, para o invoice sair claro e a conta
da obra fechar certa.

## Problema

O app tinha só dois lugares para valor: o **Orçamento** da obra e o **material extra**
(compra com "valor pago" e "valor cobrado"). Não havia lugar para serviço extra, então:

- o Nilmar aumentava o orçamento e perdia a separação entre combinado e extra; ou
- encaixava o serviço no formulário de material. Exemplos na planilha:
  - 190 Pine St, Holbrook (10/07): material $715 + "instalar ceiling" $750 + "heater shut off" $100
    numa linha só, lançada como **pago** $1,565 sem cobrado — o sistema contou $1,565 de custo;
  - 148 Garden St (19/08): "Tile replacement by the door" com pago **$1** e cobrado $450,
    porque o formulário não aceita pago zero.

## Modelo

A receita da obra tem três partes:

| Parte | Onde fica | Receita | Custo |
|---|---|---|---|
| Valor combinado | coluna "Orçamento" de Cadastro de Obras | o valor | — |
| Serviço extra | aba nova **"Serviços Extras"** | valor acordado | as horas e materiais lançados na obra, como sempre |
| Material extra | aba de compras (É custo extra = Sim) | valor cobrado | valor pago |

- Receita = combinado + serviços extras + materiais extras (cobrado).
- Custo = mão de obra + reembolsos + materiais + subcontratados + custo dos materiais extras.
- Lucro = receita − custo. A tela mostra também o lucro nos materiais extras (cobrado − pago).

**Regra contra cobrança em dobro:** material já incluído no preço de um serviço extra é
lançado como compra normal, não como material extra.

**Decisões (30/11/2026):**
1. O lucro fecha no total da obra. As horas gastas num serviço extra não são separadas por
   serviço (exigiria escolher o serviço no app do funcionário).
2. Sem margem automática no material extra: o cobrado continua começando igual ao pago, e a
   tela mostra o lucro do item enquanto o Nilmar digita.
3. Os lançamentos antigos (Holbrook, Garden St, Thatcher, Berkeley) são corrigidos depois,
   com o Nilmar, já pela tela nova.
4. (30/11/2026, depois do 1º deploy) **Material extra só por Registros › Compras de Materiais**,
   pela pergunta "É um custo extra para o cliente pagar?". O botão da obra lança só serviço
   extra, para não haver dois caminhos para a mesma coisa. Com isso saiu também a opção "a compra
   já foi lançada pelo funcionário no app" (pago = 0), que só existia no modal.

## Aba "Serviços Extras"

Criada no primeiro uso. Cabeçalhos:
`Carimbo de data/hora | Endereço da Obra | Data do Acordo | Descrição | Valor Acordado ($) | Nº Joist | Observações`

Lida pelo **título** (não por palavra-chave): nenhum cabeçalho pode casar com as buscas
por palavra-chave das outras abas (ex.: "Valor do serviço" é a aba de subcontratos).

Ações em `write.js` (o projeto está no limite de 12 funções da Vercel):
`addServicoExtra`, `updateServicoExtra`, `deleteServicoExtra`. Editar e excluir conferem
se a linha ainda é da mesma obra (e, ao excluir, da mesma descrição) antes de gravar.

## Telas

- **Obra** (Controle de Obras e Obras Finalizadas):
  - botão **"+ Serviço extra"** (no card do cliente e na seção de extras) → o que vai ser feito,
    valor acordado, data do acordo, nº do Joist e observações. O modal lembra onde se lança
    material extra;
  - seção **"Extras do Cliente"**: uma lista com serviços e materiais extras — data, tipo,
    descrição, custo, cobrado e lucro (cartões no celular);
  - "Custo total para o cliente" e "Receita total" mostram as três partes;
  - o lápis do orçamento vira **"Editar valor combinado"**, com o aviso de que extra não entra ali.
- **Material extra** (só em Registros › Compras de Materiais): lucro do item ao vivo.
- **Invoice (consulta)**: valor combinado, bloco de serviços extras, bloco de materiais extras
  (sempre pelo valor cobrado, nunca o custo), resumo das três partes e total.

## Testes

`scripts/test-extras.js`: cálculo (receita, custo, lucro, sem dupla contagem), tela da obra,
invoice, modais e ações de servidor contra planilha simulada.
