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

4. En `public/config.js` cambia `server: { accounts: false … }` a `accounts: true`.

Listo. Las contraseñas se guardan cifradas (PBKDF2); cada proyecto guarda la foto,
los productos, las medidas y la imagen final. Límite: 30 proyectos por cliente.

> **Regla para que el cliente nunca vea un error:** cada función del servidor tiene un interruptor en
> `public/config.js` → `server: { accounts, payments, planReading }`. Ponlo en `true` solo después de subir y probar
> esa función en Cloudflare (lectura de planos: subir `src/plan.js` → `planReading: true`).

## Pago en línea con Stripe (anticipo)

En el paso 3 aparece "Pagar anticipo (10 %)" cuando el Worker tiene la clave de Stripe. El Worker recalcula el monto
con el catálogo (`src/pay.js`) y crea una sesión de Stripe Checkout; el dinero llega a tu saldo de Stripe y de ahí a tu CLABE.

1. Stripe → Desarrolladores → Claves de API → copia la **clave secreta** (`sk_test_…` para pruebas, `sk_live_…` para cobrar de verdad).
2. Cloudflare → Worker → Settings → Variables and Secrets → Add → **Secret** `STRIPE_SECRET_KEY`.
3. Sube `src/index.js`, `src/accounts.js` **y** `src/pay.js` y da Deploy.
4. En `public/config.js` cambia `payments: false` a `payments: true` dentro de `server`.
Opcional: variable `DEPOSIT_PERCENT` (10 por defecto; 100 = cobrar el total; igual que `payments.depositPercent` en `public/config.js`).
Tarjeta de prueba: 4242 4242 4242 4242, cualquier fecha futura y CVC.

**Cita:** en la misma página de pago de Stripe el cliente elige el día (lunes a sábado, desde 2 días después) y el horario
(mañana o tarde) de su visita. Lo ves en Stripe → Pagos → el pago → "Campos personalizados".

**Margen y servicio:** `PRICING` en `src/pay.js` (igual que `pricing` en `public/config.js`): `margin` (% sobre el precio
de Gilsa), `serviceFixed` (pesos por proyecto) y `servicePercent` (% de materiales + instalación).


## Recorrido 3D: leer planos con IA

La página `recorrido.html` funciona sola con el departamento de ejemplo. Para que el cliente suba **su plano y fotos** y la IA arme el modelo:

1. En Cloudflare → Workers → villagar-ai → Edit code, agrega el archivo `plan.js` (copia `worker/src/plan.js`).
2. Reemplaza `index.js` por la versión nueva (ya importa `handlePlan` y atiende `POST /plano`).
3. Usa el mismo secreto `OPENAI_API_KEY`. Opcional: variables `PLAN_MODEL` (por defecto `gpt-5.4-mini`) y `PLAN_EFFORT` (`low`).

Costo aproximado: ~US$0.015 por plano (unos 12 segundos).
