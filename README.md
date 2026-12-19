# CaixaClaro

Site de controle financeiro com conversa, cadastro individual e relatório semanal. Registre vendas, gastos do negócio e despesas da casa em português.

## Como usar

- `vendi 50 Pix` registra uma entrada.
- `gastei 30 gasolina` registra um gasto do negócio.
- `gastei 20 com a casa` registra uma retirada pessoal do caixa.
- `resumo` mostra os totais da semana.
- `desfazer` remove o último lançamento.

O relatório considera a semana iniciada na segunda-feira. O valor disponível corresponde às entradas menos os gastos do negócio e as retiradas pessoais. Gastos da casa são considerados retiradas do caixa.

## Publicação no Render e Neon

1. Crie um projeto no Neon e copie a conexão PostgreSQL em **Connect**.
2. No Render, crie um **Blueprint** a partir do repositório GitHub e selecione a branch `dev`.
3. Informe a conexão do Neon na variável `DATABASE_URL` quando o Render solicitar.
4. Confirme a publicação. O servidor cria as tabelas ao iniciar.

O arquivo `render.yaml` define a publicação. O Render gera `SESSION_SECRET` e define `NODE_ENV`. A conexão do banco deve ser informada no painel do Render.

## Execução local

Instale Node.js 20 ou superior e PostgreSQL. Na pasta do projeto, execute `npm ci`. Defina `DATABASE_URL` no ambiente do terminal e execute `npm start`. Abra http://localhost:3000.

## Arquivos

- `server.js` contém o servidor e a interpretação das mensagens.
- `public/` contém a interface do site.
- `db/schema.sql` define as tabelas.
- `package.json` e `package-lock.json` definem as dependências.
- `render.yaml` configura a publicação.
