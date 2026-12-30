## Verificação em duas etapas (2FA)

Depois da senha **ou do rosto**, o funcionário digita um código de 6 dígitos do Google Authenticator (ou de outro aplicativo compatível). Vale só para funcionários; o login do cliente não muda.

### Regras

| | Administrador | Outros perfis |
|---|---|---|
| Uso | Obrigatório a partir da data definida em **Configurações → Segurança** | Opcional |
| "Lembrar este dispositivo" | 30 dias | 60 dias |

- A migration define a data para 30 dias depois de ser aplicada. Até lá, um aviso no painel convida a ativar.
- Depois da data, o administrador sem 2FA faz o cadastro na própria tela de login. Ninguém fica trancado para fora.
- Sessões já abertas não são encerradas: a exigência vale no próximo login.
- "Lembrar" vem desmarcado. Não use em computador compartilhado, como o do caixa.
- Cinco códigos errados bloqueiam novas tentativas por 15 minutos. O mesmo código não serve duas vezes.
- Trocar a senha, desativar ou redefinir a verificação esquece todos os dispositivos.

### Como usar

- **Ativar:** menu do usuário → Meu Perfil → aba **Segurança** (no PDV, o ícone de perfil). Guarde os 10 códigos de recuperação: cada um funciona uma vez e eles não aparecem de novo.
- **Desativar, dispositivos, novos códigos e senha:** na mesma aba. O administrador só pode desativar antes da data da exigência.
- **Tornar opcional para administradores:** Configurações → Segurança.

### Perdi o celular

1. Na tela do código, clique em "Usar código de recuperação".
2. Sem os códigos, outro administrador abre Usuários → ações → "Redefinir duas etapas".
3. Se não houver outro administrador, use a chave de emergência abaixo.

### Chave de emergência

Na Vercel, crie `TWO_FACTOR_DISABLED=true` em Production e faça um novo deploy. Todos entram só com a senha ou o rosto. Os cadastros ficam guardados e voltam a valer quando a variável for removida e houver outro deploy.

### Publicar em produção

1. O responsável faz um backup e aplica a migration `add_two_factor` ([passo a passo](./bancos-de-dados.md#aplicar-uma-migration)).
2. O código vai para `main`.

A ordem inversa também é segura: sem as tabelas, o 2FA fica indisponível e o login funciona como antes.

### Detalhes técnicos

- Código em `lib/two-factor/`; o login passa por `requireSecondFactor` em `lib/auth.ts`; rotas em `/api/two-factor/**`.
- Tabelas `UserTwoFactor`, `UserRecoveryCode` e `UserTrustedDevice`. A data da exigência fica em `SystemConfig`, chave `security_2fa_admin_required_from`.
- O segredo do aplicativo é cifrado (AES-256-GCM). Códigos de recuperação e dispositivos são guardados só como hash.
- A chave de cifra vem de `TWO_FACTOR_ENCRYPTION_KEY` ou, sem ela, de `NEXTAUTH_SECRET`. **Trocar a que estiver em uso invalida os aplicativos cadastrados.** Os códigos de recuperação continuam valendo; depois é preciso redefinir e cadastrar de novo.
- Testes: `tests/two-factor.test.ts` e `tests/api/two-factor.test.ts`.
