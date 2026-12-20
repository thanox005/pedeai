# Painel de administração do Pedeaí

Endereço: `https://thanox005.github.io/pedeai/admin.html` (não é linkado em nenhuma página pública e tem `noindex`).

## Como funciona a segurança
1. **Lista de administradores** (tabela `admins`): só quem está nela entra. Ninguém consegue se adicionar pelo site.
2. **2 etapas obrigatória (TOTP)**: o servidor só libera os dados com sessão `aal2`, ou seja, senha **e** código do autenticador. Só a senha não adianta.
3. **Tudo passa por funções no servidor** (`admin_*`) que checam a permissão a cada chamada. As tabelas de admin são fechadas ao público.
4. **Registro imutável** (`admin_log`): cada acesso, mudança de plano/teste e nota fica gravado; não dá para editar, apagar ou truncar.
5. **LGPD**: o painel mostra só dados agregados. Nome, telefone e endereço de clientes finais nunca aparecem.
6. Sessão encerra após 15 min sem uso. A página não abre dentro de iframe e tem CSP.

## Como virar administrador (primeira vez)
1. Crie sua conta normal em `painel.html` (e-mail e senha forte, única).
2. Peça a quem mantém o banco para rodar no SQL Editor do Supabase:
   ```sql
   insert into public.admins (user_id, note)
   select id, 'dono' from auth.users where email = 'SEU_EMAIL';
   ```
3. Abra `admin.html`, entre com e-mail e senha. Na primeira vez aparece um QR code: escaneie no Google/Microsoft Authenticator ou Authy e digite o código. Guarde a chave de texto que aparece junto (backup).
4. Nas próximas vezes: senha + código de 6 dígitos.

## Tarefas comuns (SQL Editor)
- Remover um administrador: `delete from public.admins where user_id = '...';`
- Perdeu o celular do autenticador: `delete from auth.mfa_factors where user_id = '...';` e refaça o cadastro do QR.
- Ver o registro: aba **Registro** do painel.

## Abas
- **Visão geral**: lojas, MRR estimado (pagas × R$ 59), vendas hoje/7/30 dias, gráficos, testes vencendo/vencidos, lojas sem produtos.
- **Lojas**: busca, filtro, alertas; clique na linha para trocar plano, estender teste (motivo obrigatório ao mudar plano), anotar, chamar no WhatsApp, abrir cardápio. Exporta CSV.
- **Segurança**: administradores, cadastros em 24h, telefones com muitos pedidos, ações de admin.
- **Registro**: últimas 200 ações.

## Antes de abrir ao público
- Ligar de volta **Confirm email** no Supabase Auth e configurar um SMTP gratuito (Resend/Brevo).
- Em Auth > URL Configuration: Site URL e Redirect URL = `https://thanox005.github.io/pedeai`.
- Confirmar que **MFA (TOTP)** está habilitado em Auth > Providers/Multi-Factor.
