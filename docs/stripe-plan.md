# Villagar · Plan de integración con Stripe (Payments + Connect)

Generado con `stripe_implementation_planner` (MCP de Stripe) sobre la cuenta de prueba "Entorno de prueba de Villagar".
Todo en **modo de prueba** hasta que se apruebe pasar a producción.

## Modelo de negocio (lo que se le dijo al planificador)

- El cliente sube su foto, elige productos Gilsa y recibe una cotización (materiales + instalación aproximada), en MXN con IVA.
- El cliente **paga en línea** la cotización (anticipo y/o total).
- Villagar es un **marketplace**: los instaladores/contratistas que hacen la obra reciben su parte y Villagar se queda con una comisión.
- Todos (cliente, Villagar e instaladores) están en **México**.
- Infraestructura: sitio estático (Vercel / GitHub Pages) + **Cloudflare Worker** como único backend.

## Decisiones recomendadas

| Tema | Decisión | Por qué |
|---|---|---|
| Cobro | **Stripe Checkout alojado** (`ui_mode: hosted_page`, `mode: payment`) | El sitio es estático; Checkout trae tarjetas, Link, métodos dinámicos y Adaptive Pricing sin construir formulario. |
| Métodos de pago | Métodos dinámicos (activar en el Dashboard), incluir **transferencia SPEI** (`customer_balance` / MX bank transfers) | Remodelaciones = montos altos y poco frecuentes; SPEI tiene comisión menor y casi sin contracargos. |
| Tipo de Connect | **Marketplace** (Villagar es el comercio que cobra) | El cliente compra a través de Villagar; Villagar cobra comisión por obra. |
| Tipo de cargo | **Separate charges and transfers** | Retener el dinero y pagarle al instalador **cuando termina la obra** (o en partes: anticipo / finiquito). |
| Comisión | Transferir al instalador **menos** la comisión de Villagar | Así se cobra la comisión con separate charges and transfers. |
| Cuentas conectadas (instaladores) | **API v2 de Accounts** con `configuration.recipient` (transferencias), sin el parámetro `type` heredado | Recomendación de Stripe para marketplaces nuevos. |
| Onboarding / KYC | **Onboarding embebido** (Connect embedded components) | Stripe pide y valida los datos; no construir onboarding por API. |
| Panel del instalador | **Express Dashboard** + login link, o componentes embebidos | Por defecto para marketplaces. |
| Riesgo y pérdidas | Villagar asume pérdidas y fraude (Radar) | Obligatorio con separate charges and transfers. |
| Antes de transferir | Verificar `configuration.recipient.capabilities` del instalador | Que la cuenta pueda recibir transferencias. |

## Flujo propuesto

1. **Cotización → pago**: el botón "Pagar anticipo" en el paso 3 llama al Worker (`POST /checkout`), que:
   - recalcula el monto en el servidor con el catálogo (nunca confiar en el monto del navegador);
   - guarda la orden (estado `pendiente`) con un id propio y llave de idempotencia;
   - crea la Checkout Session (`metadata.order_id`, `success_url`, `cancel_url`) y **redirige** (HTTP 303) a `session.url`.
2. **Webhook** (`POST /stripe/webhook` en el Worker):
   - verifica la firma con el secreto del webhook sobre el cuerpo crudo;
   - en `checkout.session.completed` / `checkout.session.async_payment_succeeded` (SPEI) vuelve a leer la sesión en Stripe, compara monto y orden, y marca la orden `pagada`;
   - idempotente: guarda los eventos procesados.
3. **Obra terminada** (acción del administrador): `POST /v1/transfers` al instalador por (monto de mano de obra − comisión), con `source_transaction` del cargo y `transfer_group` = id de la orden.
4. **Instaladores**: página de alta con onboarding embebido; el Worker crea la cuenta (v2, recipient) y la Account Session.

## Lo que se necesita del lado técnico

- **Secretos en Cloudflare** (Worker → Settings → Variables and Secrets, tipo *Secret*): `STRIPE_SECRET_KEY` (sk_test_…), `STRIPE_WEBHOOK_SECRET` (whsec_…). Nunca en el código ni en la página.
- **Base de datos** para órdenes, instaladores y eventos: Cloudflare **D1** (o KV).
- **Webhook** registrado en el Dashboard apuntando a `https://villagar-ai.a01726647.workers.dev/stripe/webhook`.
- La clave publicable (`pk_test_…`) solo si se usan componentes embebidos en el navegador.

## Requisitos de producción (de Stripe)

Idempotencia en cada llamada, estado durable antes de llamar a Stripe, webhooks verificados y tolerantes a duplicados / desorden, estado tomado del objeto de Stripe leído de nuevo, y pruebas con Stripe simulado (reintentos, webhook duplicado, webhook viejo después de uno nuevo).

## Pendiente de decidir (negocio)

1. ¿Se cobra **anticipo** (qué %) y luego finiquito, o el **total** de una vez?
2. **Comisión** de Villagar (% o monto fijo por obra).
3. ¿Quién recibe el dinero de los **materiales**? (¿Villagar los compra a Gilsa, o Gilsa sería otra cuenta conectada?)
4. ¿Cómo se asigna un **instalador** a cada obra, y quién marca la obra como terminada?
