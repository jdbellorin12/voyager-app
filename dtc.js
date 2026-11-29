// Códigos de avería más comunes, explicados en castellano llano.
// Pensado para el Grand Voyager 2.5 CRD (motor diésel VM). Si un código no está, se da la familia.
const DTC = (() => {
  const CODES = {
    P0016: ['Desajuste entre cigüeñal y árbol de levas', 'Puede ser la correa de distribución o un sensor. Revisar pronto.', 'alta'],
    P0087: ['Presión de gasoil demasiado baja', 'Filtro de gasoil sucio, bomba o fugas. Puede dejar el coche sin fuerza.', 'alta'],
    P0088: ['Presión de gasoil demasiado alta', 'Regulador de presión o sensor del rail.', 'alta'],
    P0089: ['Fallo del regulador de presión de gasoil', 'Suele dar tirones o pérdida de potencia.', 'media'],
    P0093: ['Fuga grande de gasoil detectada', 'Parar y revisar: posible fuga en tuberías o inyectores.', 'alta'],
    P0100: ['Fallo del caudalímetro (medidor de aire)', 'Pérdida de fuerza y humo. Muy habitual en diésel con muchos km.', 'media'],
    P0101: ['Caudalímetro con lecturas raras', 'Suciedad, manguito roto o caudalímetro gastado.', 'media'],
    P0102: ['Caudalímetro: señal baja', 'Conector o caudalímetro.', 'media'],
    P0103: ['Caudalímetro: señal alta', 'Conector o caudalímetro.', 'media'],
    P0105: ['Fallo del sensor de presión de admisión', 'Afecta al turbo y al consumo.', 'media'],
    P0110: ['Sensor de temperatura del aire de admisión', 'Leve; puede afectar al arranque en frío.', 'baja'],
    P0115: ['Sensor de temperatura del motor', 'El ventilador o el arranque pueden fallar. Revisar.', 'media'],
    P0116: ['Sensor de temperatura del motor con valores raros', 'Puede ser el termostato.', 'media'],
    P0117: ['Sensor de temperatura del motor: señal baja', 'Conector o sensor.', 'media'],
    P0118: ['Sensor de temperatura del motor: señal alta', 'Conector o sensor.', 'media'],
    P0128: ['El motor tarda mucho en calentarse', 'Casi siempre el termostato abierto. Más consumo.', 'baja'],
    P0180: ['Sensor de temperatura del gasoil', 'Leve.', 'baja'],
    P0190: ['Sensor de presión del rail (gasoil)', 'Puede dar pérdida de potencia o que no arranque.', 'alta'],
    P0191: ['Sensor de presión del rail con valores raros', 'Sensor, regulador o filtro de gasoil.', 'alta'],
    P0201: ['Inyector 1: fallo eléctrico', 'Tirones, humo o motor tembloroso.', 'alta'],
    P0202: ['Inyector 2: fallo eléctrico', 'Tirones, humo o motor tembloroso.', 'alta'],
    P0203: ['Inyector 3: fallo eléctrico', 'Tirones, humo o motor tembloroso.', 'alta'],
    P0204: ['Inyector 4: fallo eléctrico', 'Tirones, humo o motor tembloroso.', 'alta'],
    P0234: ['Exceso de presión del turbo', 'Válvula o actuador del turbo. Riesgo para el motor.', 'alta'],
    P0235: ['Sensor de presión del turbo', 'Pérdida de potencia (modo emergencia).', 'media'],
    P0299: ['Falta presión de turbo', 'Manguito roto, intercooler o turbo. Coche sin fuerza.', 'media'],
    P0335: ['Sensor del cigüeñal', 'Puede calarse o no arrancar. Revisar pronto.', 'alta'],
    P0340: ['Sensor del árbol de levas', 'Arranque difícil.', 'media'],
    P0380: ['Fallo de los calentadores (bujías de precalentamiento)', 'Arranque difícil en frío. Puede afectar a la ITV si hay humo.', 'media'],
    P0381: ['Testigo de calentadores', 'Leve.', 'baja'],
    P0400: ['Fallo de la válvula EGR', 'Humo negro y pérdida de fuerza. Afecta a la prueba de humos de la ITV.', 'media'],
    P0401: ['EGR: poco caudal', 'Válvula EGR sucia. Afecta a la ITV.', 'media'],
    P0403: ['EGR: fallo eléctrico', 'Conector o válvula.', 'media'],
    P0500: ['Sensor de velocidad del coche', 'Velocímetro o cambio automático pueden fallar.', 'media'],
    P0560: ['Tensión de la batería anormal', 'Batería o alternador.', 'media'],
    P0562: ['Tensión de la batería baja', 'Batería o alternador. Revisar carga.', 'media'],
    P0563: ['Tensión de la batería alta', 'Regulador del alternador.', 'media'],
    P0600: ['Fallo de comunicación de la centralita', 'Llevar al taller.', 'alta'],
    P0601: ['Fallo interno de la centralita', 'Llevar al taller.', 'alta'],
    P0700: ['El cambio automático tiene una avería guardada', 'Raro en un coche con cambio manual: puede ser un sensor. Enséñaselo al mecánico.', 'alta'],
    P0705: ['Sensor de posición de la palanca de cambios', 'Puede no arrancar en P/N o marcar mal la marcha.', 'media'],
    P0715: ['Sensor de velocidad de entrada del cambio', 'Cambios bruscos o modo emergencia (se queda en 2.ª).', 'alta'],
    P0720: ['Sensor de velocidad de salida del cambio', 'Cambios bruscos o modo emergencia.', 'alta'],
    P0731: ['El cambio patina en 1.ª', 'Nivel o estado del aceite del cambio. Revisar.', 'alta'],
    P0732: ['El cambio patina en 2.ª', 'Nivel o estado del aceite del cambio. Revisar.', 'alta'],
    P0733: ['El cambio patina en 3.ª', 'Nivel o estado del aceite del cambio. Revisar.', 'alta'],
    P0734: ['El cambio patina en 4.ª', 'Nivel o estado del aceite del cambio. Revisar.', 'alta'],
    P0740: ['Embrague del convertidor del cambio', 'Más consumo y temperatura del cambio.', 'media'],
    P0750: ['Electroválvula del cambio', 'Cambios raros o modo emergencia.', 'alta'],
    P1680: ['Fallo de memoria de la centralita (Chrysler)', 'Llevar al taller.', 'media'],
    P1684: ['La batería se ha desconectado recientemente', 'Normal si se ha cambiado o desconectado la batería. Se borra solo.', 'baja'],
    P1687: ['Sin comunicación con el cuadro de instrumentos', 'Conectores o cuadro.', 'media'],
    P1693: ['Hay una avería en otra centralita', 'Leer el resto de códigos.', 'media'],
    P1694: ['Fallo de comunicación entre centralitas', 'Cableado o conector.', 'media'],
    P2263: ['Problema con la presión del turbo', 'Manguitos, intercooler o turbo.', 'media'],
    P2264: ['Sensor de agua en el gasoil', 'Purgar el filtro de gasoil.', 'media'],
  };

  const FAMILY = [
    [/^P00/, 'Medición de aire, combustible o emisiones'],
    [/^P01/, 'Medición de aire o combustible (sensores)'],
    [/^P02/, 'Inyectores o turbo'],
    [/^P03/, 'Encendido / calentadores / sensores de giro'],
    [/^P04/, 'Control de emisiones (EGR, etc.)'],
    [/^P05/, 'Velocidad, ralentí o sistema eléctrico'],
    [/^P06/, 'Centralita del motor'],
    [/^P07|^P08|^P09/, 'Cambio de marchas'],
    [/^P1/, 'Código propio de Chrysler (motor)'],
    [/^P2/, 'Motor / emisiones (código genérico ampliado)'],
    [/^P3/, 'Motor (código ampliado)'],
    [/^C/, 'Chasis (frenos, ABS, suspensión)'],
    [/^B/, 'Carrocería (airbag, cierre, luces…)'],
    [/^U/, 'Comunicación entre centralitas'],
  ];

  function describe(code) {
    const c = (code || '').toUpperCase().trim();
    if (CODES[c]) {
      const [title, advice, level] = CODES[c];
      return { code: c, title, advice, level, known: true };
    }
    const fam = FAMILY.find(([re]) => re.test(c));
    return {
      code: c,
      title: fam ? fam[1] : 'Código no reconocido',
      advice: 'No lo tengo en la lista. Apúntalo y enséñaselo a Javi.',
      level: 'media',
      known: false,
    };
  }

  return { describe, CODES };
})();
