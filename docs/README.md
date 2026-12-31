## Documentação do Projeto

Este diretório centraliza a documentação funcional e técnica do sistema de pedidos e PDV para restaurantes (viandas/marmitas).

### Índice
- Requisitos do Produto: `docs/requisitos.md`
- Arquitetura: `docs/arquitetura.md`
- Modelagem de Dados: `docs/modelagem-dados.md`
- RBAC (Perfis e Permissões): `docs/rbac.md`
- Mapa de Rotas (quem acessa o quê): `docs/rotas.md`
- Área do Cliente: `docs/area-cliente.md`
- Especificação de APIs: `docs/api.md`
- UX do PDV: `docs/ux-pdv.md`
- Relatórios: `docs/relatorios.md`
- Setup de Desenvolvimento: `docs/setup-dev.md`
- **Bancos de dados (qual é produção, qual é teste)**: `docs/bancos-de-dados.md`
- Verificação em duas etapas (2FA): `docs/dois-fatores.md`
- Meu perfil (funcionários): `docs/perfil.md`
- Indexação em buscadores (bloqueada): `docs/indexacao.md`
- Fuso horário e "o dia" do negócio: `docs/fuso-horario.md`
- Pedido online (o cliente pede pela área dele): `docs/pedido-online.md`
- Pré-Pedidos (tabela por etapa, quadro e painel do pedido): `docs/pre-pedidos.md`
- Cardápio diário (o admin publica, o cliente consulta): `docs/cardapio-diario.md`
- WhatsApp do estabelecimento (Evolution API): `docs/whatsapp.md`
- Conversas do WhatsApp com clientes (menu WhatsApp): `docs/whatsapp-conversas.md`
- Mensagens enviadas ao cliente (modelos editáveis, histórico, senha de acesso): `docs/mensagens.md`

### Convenções Gerais
- Frontend em Next.js (App Router), UI com shadcn/ui + Radix UI, axios para HTTP.
- Banco: Postgres (via Docker Compose).
- Padrões de acessibilidade e componentes seguindo shadcn/ui e utilitário `cn`.
- Evitar duplicação de código e manter arquivos abaixo de 200-300 linhas quando possível.

### Glossário
- PDV: Ponto de Venda (tela otimizada para fluxo de atendimento, full-screen).
- Backoffice/Admin: Área de gerenciamento (cadastros, relatórios, configurações).


