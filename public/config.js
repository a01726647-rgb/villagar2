// Configuración de la app.
// aiEndpoint: URL de tu Worker de Cloudflare (carpeta worker/). Vacío = sin IA: se muestra el montaje rápido.
// Ejemplo: 'https://villagar-ai.tu-usuario.workers.dev'
window.VILLAGAR_CONFIG = {
  aiEndpoint: 'https://villagar-ai.a01726647.workers.dev',
  aiModel: 'gpt-image-2',   // modelo de OpenAI para editar la foto
  aiQuality: 'medium',      // low (más barato) | medium | high (mejor y más caro)

  // Datos de contacto que aparecen en el pie de página. Los campos vacíos no se muestran.
  company: {
    email: '',              // ej. 'hola@villagar.mx'
    phone: '',              // ej. '+52 81 1234 5678'
    whatsapp: '',           // número con lada, ej. '5218112345678'
    city: '',               // ej. 'Monterrey, Nuevo León'
    hours: '',              // ej. 'Lunes a viernes · 9:00 a 18:00'
  },
};
