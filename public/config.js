// Configuración de la app.
// aiEndpoint: URL de tu Worker de Cloudflare (carpeta worker/). Vacío = sin IA: se muestra el montaje rápido.
// Ejemplo: 'https://villagar-ai.tu-usuario.workers.dev'
window.VILLAGAR_CONFIG = {
  aiEndpoint: 'https://villagar-ai.a01726647.workers.dev',
  aiModel: 'gpt-image-2',   // modelo de OpenAI para editar la foto
  aiQuality: 'medium',      // low (más barato) | medium | high (mejor y más caro)

  // Datos de contacto que aparecen en el pie de página. Los campos vacíos no se muestran.
  company: {
    email: 'servicioalcliente@gilsa.com',
    phone: '',              // ej. '+52 81 1234 5678'
    whatsapp: '528119990000',       // número con lada de país (52 + 10 dígitos)
    whatsappLabel: '811 999 0000',  // cómo se muestra el número
    city: '',               // ej. 'Monterrey, Nuevo León'
    hours: '',              // ej. 'Lunes a viernes · 9:00 a 18:00'
  },
};
