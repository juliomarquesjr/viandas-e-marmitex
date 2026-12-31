## Meu perfil (funcionários)

Painel lateral com o crachá da pessoa. No admin, abre pelo menu do usuário; no PDV, pelo ícone de perfil. Cada um vê e altera só o próprio perfil (`GET` e `PUT /api/profile`).

### O que cada campo faz

| Campo | Onde é usado |
|---|---|
| Como quer ser chamado | Nome do entregador no rastreio e de quem responde nas conversas do WhatsApp. Vazio, vale o nome completo |
| Celular com WhatsApp | Recebe os avisos por WhatsApp. Só a pessoa e o administrador veem |
| Função na equipe | Crachá e lista de Usuários. Não dá permissão nenhuma |
| Página que abre ao entrar | Destino depois do login, entre as opções do cargo |
| Tema e cor | Só no admin. Ficam na conta e valem em qualquer aparelho |
| Visualização dos Pré-Pedidos | Tabela ou Quadro. Escolhida na própria tela, fica na conta e vale em qualquer aparelho |
| Último acesso | Gravado a cada login |

O administrador também edita celular e função em **Usuários**.

### Senha

Em **Segurança → Senha → Alterar**, cada campo tem o botão de mostrar o que foi digitado, e a tela avisa se as duas senhas coincidem. A barra de força só orienta: a única exigência é ter 6 caracteres. Nome, e-mail, datas, sequências e palavras comuns quase não contam (`lib/profile/password-strength.ts`).

### Avisos

| Aviso | Som | WhatsApp | E-mail | Quem recebe |
|---|---|---|---|---|
| Pedido online esperando resposta | sim | sim | sim | Administrador |
| Cliente informa um pagamento | sim | sim | sim | Administrador |
| Entrada na conta em aparelho novo | não | sim | sim | O dono da conta |

- O som já vem ligado. WhatsApp e e-mail vêm desligados e dependem do WhatsApp conectado e do e-mail configurado.
- O aparelho é reconhecido por um cookie. Limpar o navegador faz o aparelho contar como novo.
- Uma falha no envio não atrapalha o login, o pedido nem o pagamento.

### Para desenvolvedores

- Regras em `lib/profile/rules.ts`, banco em `service.ts`, envio em `alerts.ts`, login em `login.ts`. Tela em `app/components/profile/`.
- Os dados ficam na tabela `UserProfile` (migration `20261231000500_add_user_profile`). A visualização dos Pré-Pedidos é a coluna `preOrdersView` (migration `20261231223000_add_profile_pre_orders_view`). Sem a tabela ou a coluna, o login e o resto do sistema continuam funcionando.
- Testes: `tests/profile-rules.test.ts` e `tests/api/profile.test.ts`.
