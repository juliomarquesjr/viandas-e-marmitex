## Pré-Pedidos (tela do administrador)

Uma tela, duas visualizações do mesmo dia. Cada pessoa escolhe a sua no botão ao lado do período; a escolha fica na conta (`docs/perfil.md`).

| | Tabela | Quadro |
|---|---|---|
| Etapas | Uma faixa por etapa, só das que têm pedido. Começa pelo que pede ação: aprovação, a cobrar, em rota | Uma coluna por etapa, na ordem do fluxo, inclusive as vazias |
| Filtro por etapa | Sim, nos botões acima da lista | Não precisa: todas estão na tela |

Dentro da etapa, quem espera há mais tempo vem primeiro. **Cancelados** só aparecem quando ligados em Exibição, no último botão da barra, onde também fica a tela cheia.

### Agir e desfazer
- O botão da linha ou do cartão muda a etapa na hora. Por 8 segundos aparece **Desfazer**.
- Desfazer não recolhe a mensagem que o cliente já recebeu, mas também não manda outra. `PUT /api/pre-orders/[id]/delivery` com `{ status, undoFrom }`: `undoFrom` é a etapa que o clique deixou. Se o pedido já saiu dela, responde 409 (`STAGE_CHANGED`) e nada muda.
- Cancelar e reabrir pedem confirmação e não têm Desfazer. Aceitar, recusar e receber abrem a janela de sempre.
- Clicar no pedido abre o painel à direita, com itens, comanda, histórico e entrega. As setas passam de um pedido a outro e Esc fecha.

### O que produzir
O botão **Produzir** soma os itens dos pedidos na fila e em produção, no período e na busca atuais. Pedido aguardando aprovação não conta.

### Para desenvolvedores
Tela em `app/admin/pre-orders/page.tsx`; `StageTable`, `StageBoard` e `PreOrderDossier` (o painel) em `components/`; botões de cada etapa em `lib/stageActions.ts`. Os tamanhos seguem a largura da área, não da janela (`@container`), porque o menu lateral aberto toma 260 px. Conferida em 1366x768, 1280x720 e 1024x768.
