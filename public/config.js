// Configuración de la app.
// aiEndpoint: URL de tu Worker de Cloudflare (carpeta worker/). Vacío = sin IA: se muestra el montaje rápido.
// Ejemplo: 'https://villagar-ai.tu-usuario.workers.dev'
window.VILLAGAR_CONFIG = {
  aiEndpoint: 'https://villagar-ai.a01726647.workers.dev',
  aiModel: 'gpt-image-2',   // modelo de OpenAI para editar la foto
  aiQuality: 'low',         // low (más barato) | medium | high (mejor y más caro)

  // Presupuesto: margen de Villagar y cobro por servicio. Deben ser iguales a los de worker/src/pay.js.
  //   margin: % que se suma al precio de Gilsa en todos los productos (0 = precio de Gilsa).
  //   serviceFixed / servicePercent: servicio de Villagar por proyecto, en pesos fijos y/o % de materiales + instalación.
  pricing: { margin: 10, serviceFixed: 0, servicePercent: 0, serviceLabel: 'Servicio Villagar (diseño, visita y supervisión)' },

  // Pago en línea de la cotización con Stripe (el botón aparece cuando el Worker tiene STRIPE_SECRET_KEY).
  // depositPercent: % que se cobra en línea (anticipo). 100 = cobrar el total. Debe ser igual a DEPOSIT_PERCENT del Worker.
  // testMode: true muestra el botón de pago aunque el servidor aún no tenga Stripe, pero solo a quien abre la página
  // con ?prueba=1 al final de la dirección (ej. villagar.xyz/?prueba=1). Los clientes no lo ven.
  payments: { depositPercent: 10, testMode: true },

  // Funciones del servidor (Worker de Cloudflare villagar-ai). Ponlas en true SOLO cuando ya estén subidas y activadas
  // (ver worker/README.md). Mientras estén en false, la página no las usa y el cliente nunca ve un error:
  //   accounts: cuentas en el servidor (con false, las cuentas y proyectos se guardan en el dispositivo del cliente).
  //   payments: pago del anticipo con Stripe (con false, el botón de pago no aparece; la cotización sí).
  //   planReading: leer planos con IA en el Recorrido 3D (con false, se oculta «Crear modelo 3D»; las medidas se pueden escribir).
  server: { accounts: true, payments: true, planReading: true }, // payments true: el Worker ya tiene STRIPE_SECRET_KEY (comprobado). 'auto' lo averigua solo, pero con el Worker actual deja un aviso rojo en la consola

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
