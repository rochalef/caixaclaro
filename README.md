# CaixaClaro

Aplicativo web de controle de caixa para MEI, com tela de conversa. O MEI escreve ou fala o que vendeu, gastou e retirou, e vê quanto sobrou para retirar na semana.

Tecnologias: Node.js (Express), PostgreSQL, front-end em HTML/CSS/JS puro. Senhas com bcrypt e sessão por cookie seguro guardada no banco.

## Estrutura
- `server.js`: servidor e API (cadastro, login, conversa, resumo)
- `db/schema.sql`: tabelas (criadas sozinhas ao iniciar)
- `public/`: telas (index.html, style.css, app.js)
- `Dockerfile` e `docker-compose.yml`: rodar tudo no seu computador
- `render.yaml`: publicação no Render

## 1. Testar no seu computador (opcional, 5 minutos)
Precisa do Docker Desktop instalado. Na pasta do projeto, rode:

    docker compose up --build

Abra http://localhost:3000, crie uma conta e use. Para parar, Ctrl+C. O banco fica guardado no volume do Docker.

## 2. Colocar online (grátis)
Você vai usar três serviços gratuitos: GitHub (guarda o código), Neon (banco PostgreSQL) e Render (hospeda o site). Confira sempre os limites atuais nos sites.

### 2.1 Enviar o código para o GitHub
1. Crie uma conta em https://github.com e um repositório novo e vazio chamado `caixaclaro` (pode ser privado).
2. Na pasta `Documentos/caixaclaro`, abra o terminal e rode:

       git init
       git add .
       git commit -m "CaixaClaro"
       git branch -M main
       git remote add origin https://github.com/SEU_USUARIO/caixaclaro.git
       git push -u origin main

   Não existe arquivo `.env` no projeto de propósito. Nunca envie senhas ao GitHub.

### 2.2 Criar o banco no Neon
1. Crie uma conta em https://neon.tech e um projeto novo (escolha a região mais próxima).
2. Na tela do projeto, clique em **Connect** e copie a **connection string** (começa com `postgresql://`). Ela é a sua `DATABASE_URL`.
3. Você não precisa criar tabelas: o servidor cria sozinho na primeira execução.

Alternativa: o Render também oferece PostgreSQL gratuito, mas, segundo a documentação deles, o banco gratuito expira 30 dias após a criação. Para manter os dados, prefira o Neon ou outro serviço sem expiração.

### 2.3 Publicar no Render
1. Crie uma conta em https://render.com e conecte seu GitHub.
2. Clique em **New > Blueprint** e escolha o repositório `caixaclaro` (ele lê o `render.yaml`). Se preferir, use **New > Web Service** com Build Command `npm ci`, Start Command `node server.js` e plano **Free**.
3. Quando pedir, preencha a variável **DATABASE_URL** com a string copiada do Neon. `SESSION_SECRET` e `NODE_ENV` já vêm no `render.yaml`.
4. Clique em **Deploy**. Em alguns minutos o Render mostra o endereço, algo como `https://caixaclaro.onrender.com`, já com HTTPS.
5. Abra o endereço, crie sua conta e teste.

Se aparecer erro de conexão com o banco, adicione a variável `DATABASE_SSL` com valor `true` e faça novo deploy.

## 3. O que esperar do plano gratuito
- O site "dorme" após 15 minutos sem acesso e leva cerca de 1 minuto para acordar. Abra o endereço alguns minutos antes de apresentar.
- Os planos gratuitos podem mudar. Confira os limites antes de depender deles.

## 4. Segurança e privacidade
- Senhas guardadas com bcrypt, nunca em texto puro. Mínimo de 8 caracteres.
- Cookie de sessão `httpOnly`, `secure` (em produção) e `sameSite`; limite de tentativas de login e verificação de origem nas requisições.
- O app guarda nome, e-mail e os valores registrados. Se usar com pessoas reais, informe o que é guardado. O botão "Limpar tudo" apaga registros e mensagens.
- Não há recuperação de senha por e-mail nesta versão.

## 5. Próximos passos sugeridos
Recuperação de senha, resumo por mês, exportar para planilha, lembretes.
