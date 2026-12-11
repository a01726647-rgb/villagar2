# Worker de IA (OpenAI GPT Image)

Guarda tu clave de OpenAI en secreto y manda a OpenAI la foto del cliente con los productos elegidos.

1. Crea una clave en https://platform.openai.com/api-keys y carga saldo en Settings → Billing.
2. Crea un Worker en https://dash.cloudflare.com (Workers & Pages → Create → Hello World), pega `src/index.js` y da Deploy.
3. En el Worker: Settings → Variables and Secrets → Add → Secret `OPENAI_API_KEY` con tu clave.
4. Copia la URL (`https://villagar-ai.<tu-usuario>.workers.dev`) en `public/config.js` → `aiEndpoint`.

Opcional (variables de texto): `MODEL` (por defecto `gpt-image-2`), `QUALITY` (`low`, `medium` o `high`; por defecto `medium`), `ALLOWED_ORIGINS`.
