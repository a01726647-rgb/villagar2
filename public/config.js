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

  // Costo aproximado de instalación (mano de obra, pesos con IVA) que se suma a la cotización.
  // Pisos y paredes: por m². Productos de baño: por pieza. Ajústalo a lo que cobran tus instaladores.
  install: {
    piso: 260,            // loseta cerámica, porcelánica o de gres
    pisoGranFormato: 360, // losetas de 60 cm o más por lado
    muro: 300,            // azulejo en pared
    m2: {                 // por categoría (si no está aquí, se usa piso o muro)
      'vinilico-spc': 150, 'vinilico-pvc': 150, laminados: 150, 'madera-ingenieria': 220, deck: 200, pavers: 220,
      malla: 450, brick: 400, 'piedra-natural': 450, 'panel-wpc': 200,
    },
    pieza: {              // por pieza
      lavabos: 900, sanitarios: 1000, asientos: 150, 'muebles-bano': 1500, botiquines: 500, espejos: 450,
      'griferia-lavabo': 600, 'griferia-regadera': 900, 'griferia-tina': 900, tinas: 3000, 'accesorios-bano': 250,
    },
    piezaDefault: 500,
  },
};
