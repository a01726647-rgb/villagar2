// Configuración de la app.
// aiEndpoint: URL de tu Worker de Cloudflare (carpeta worker/). Vacío = sin IA: se muestra el montaje rápido.
// Ejemplo: 'https://villagar-ai.tu-usuario.workers.dev'
window.VILLAGAR_CONFIG = {
  aiEndpoint: 'https://villagar-ai.a01726647.workers.dev',
  aiModel: 'gpt-image-2',   // modelo de OpenAI para editar la foto
  aiQuality: 'medium',      // low (más barato) | medium | high (mejor y más caro)
};
