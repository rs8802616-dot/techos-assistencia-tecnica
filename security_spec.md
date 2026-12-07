# Especificação de Segurança — TechOS Assistência Técnica

## Arquitetura de Banco de Dados & Nuvem
- **Projeto Firebase:** `gen-lang-client-0672680374`
- **Banco Firestore Nomeado:** `ai-studio-9e85a6f9-5799-4312-8468-162bb462d926`
- Coleções pré-existentes na raiz do banco (como `barbearias`, `notificacoes`) são estritamente preservadas e isoladas.
- Nenhuma operação usa o banco `(default)`.

## Autenticação & Credenciais (`/api/auth`)
- Senhas nunca trafegam em texto puro para o Firestore e nunca ficam em coleções legíveis pelo cliente.
- Derivação criptográfica no servidor via **PBKDF2-HMAC-SHA256** (`210.000` iterações + salt de 16 bytes + `SENHA_PEPPER`).
- Política obrigatória de senha forte (`>= 8` caracteres, letras + números, bloqueio de senhas comuns).
- Proteção contra força bruta com **rate limit por IP** e **lockout persistente em `controle_login`** (bloqueio de 15 minutos após 5 tentativas inválidas).
- Sessão mantida por cookie `HttpOnly`, `SameSite=Lax`, assinado com HMAC-SHA256 (`techos_auth_session`), combinado com **Firebase Custom Tokens** contendo claims assinadas (`role`, `lojaId`, `operadorId`, `usuario`).

## Regras de Segurança Firestore (`firestore.rules`)
- Nenhuma coleção operacional do TechOS permite leitura pública (`allow read: if false` para anônimos).
- Coleções críticas de servidor (`credenciais_acesso`, `controle_login`, `config_sistema`) bloqueadas 100% para o client SDK (`allow read, write: if false`).
- Isolamento multi-tenant via `lojaId` (`belongsToLoja(lojaId)`) e RBAC por claims (`dono`, `tecnico`, `atendente`).
- Prevenção de troca de `lojaId` e privilégios indevidos em updates, além de validação tipada e limites de tamanho em documentos.

## Hardening de Frontend, Mídia & HTTP
- Validação binária por **magic bytes** e limites anti-pixel bomb em uploads de imagem (`svg+xml`, HTML e scripts bloqueados antes do canvas).
- Cabeçalhos HTTP de segurança na Vercel: `CSP`, `HSTS`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy` e `Permissions-Policy`.
