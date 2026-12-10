# Worker de IA (Nano Banana / Gemini)

Guarda tu clave de Gemini en secreto y reenvía a Google las peticiones de la app.

1. Crea una clave en https://aistudio.google.com (Get API key) y activa la facturación con un límite de gasto.
2. En esta carpeta:

   ```bash
   npm install
   npx wrangler login
   npx wrangler secret put GEMINI_API_KEY
   npx wrangler deploy
   ```

3. Copia la URL que te da (`https://villagar-ai.<tu-usuario>.workers.dev`) en `public/config.js` → `aiEndpoint`, y sube el cambio.

- `MODEL` en `wrangler.toml`: ID del modelo de imagen (verifícalo en AI Studio).
- `ALLOWED_ORIGINS`: sitios que pueden usar el Worker.
- Límite: 6 fotos por minuto por IP (sección `ratelimits`).
