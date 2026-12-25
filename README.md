# Rádio Flashback 80

Aplicativo de **rádio web dos anos 80** simples, tranquilo e fácil de usar, construído com **Cloudflare Workers**, **Workers Static Assets**, **Cloudflare D1** e publicado ao vivo no **GitHub Pages**.

**Acesse ao vivo (Cloudflare Workers + D1):** https://radio-flashback-80.paulorasec46.workers.dev
**Espelho estático (GitHub Pages):** https://paulorasec46-ctrl.github.io/radio-flashback-80/

## Recursos

- **Sintonizador FM retrô anos 80** com agulha deslizante, visor de frequência e medidor VU animado.
- **8 estações ao vivo verificadas** (Antena 1 Flashback, 80s80s Hits, Love, Classic Rock, New Wave, Italo Disco, Lite 80s e Awesome 80s).
- **Contas de ouvintes (Cadastro e Login)** com senhas protegidas por PBKDF2-SHA256 (Web Crypto) e sessões em cookie `HttpOnly` persistidas no Cloudflare D1.
- **Estações favoritas** e **estações personalizadas** salvas na conta de cada ouvinte.
- **Timer para dormir** (15, 30 ou 60 minutos).
- **Mural dos Ouvintes** para trocar saudações enquanto curte a rádio.

## Rodar localmente

```bash
npm install
npm run db:migrate:local
npm run dev
```

## Publicar no Cloudflare Workers

1. Crie o banco D1 na sua conta Cloudflare:
   ```bash
   npx wrangler d1 create radio-flashback-80-db
   ```
2. Copie o `database_id` retornado para o campo `d1_databases[0].database_id` em `wrangler.jsonc`.
3. Aplique as migrações no banco remoto e publique:
   ```bash
   npm run db:migrate:remote
   npm run deploy
   ```

### Deploy automático via GitHub Actions

O repositório já inclui `.github/workflows/deploy.yml`. Basta configurar dois segredos em **Settings → Secrets and variables → Actions** no GitHub:
- `CLOUDFLARE_API_TOKEN` (com permissões de *Workers Scripts: Edit* e *D1: Edit*)
- `CLOUDFLARE_ACCOUNT_ID` (`264f912f2aff61bc247cc7180c9b5c3b`)
