# Worker de IA (OpenAI GPT Image)

Guarda tu clave de OpenAI en secreto y manda a OpenAI la foto del cliente con los productos elegidos.

1. Crea una clave en https://platform.openai.com/api-keys y carga saldo en Settings → Billing.
2. Crea un Worker en https://dash.cloudflare.com (Workers & Pages → Create → Hello World), pega `src/index.js` y da Deploy.
3. En el Worker: Settings → Variables and Secrets → Add → Secret `OPENAI_API_KEY` con tu clave.
4. Copia la URL (`https://villagar-ai.<tu-usuario>.workers.dev`) en `public/config.js` → `aiEndpoint`.

Opcional (variables de texto): `MODEL` (por defecto `gpt-image-2`), `QUALITY` (`low`, `medium` o `high`; por defecto `medium`), `ALLOWED_ORIGINS`.

## Cuentas de clientes y "Mis proyectos"

La página ya trae "Iniciar sesión", "Crear cuenta" y "Guardar proyecto". Mientras las cuentas no estén activadas,
los proyectos se guardan solo en el dispositivo del cliente. Para activarlas (gratis en el plan de Cloudflare):

1. Crea el almacén: `npx wrangler kv namespace create DB` (o en el panel: Storage & Databases → KV → Create, nombre `villagar-db`).
2. En `wrangler.toml` quita el `#` de las 3 líneas de `[[kv_namespaces]]` y pega el `id` que te dieron.
   (En el panel: Worker → Settings → Bindings → Add → KV namespace, nombre de variable `DB`.)
3. Vuelve a publicar el Worker: `npx wrangler deploy` (sube `src/index.js` **y** `src/accounts.js`).

Listo: la página lo detecta sola. Las contraseñas se guardan cifradas (PBKDF2); cada proyecto guarda la foto,
los productos, las medidas y la imagen final. Límite: 30 proyectos por cliente.
