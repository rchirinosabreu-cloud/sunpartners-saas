const { aprenderGastosFijos, salidaFijaMensual, impuestoRecaudado } = require('../src/tesoreria/autonomia');

// Una línea de gasto de administración de un tercero en un mes.
const gasto = (mes, terceroId, valor, cuenta = '5105') => ({ fecha: `${mes}-15`, cuenta, terceroId, debito: valor, credito: 0, tipo: 'FC', tipoImputacion: 'estructura', tercero: terceroId });

describe('salida fija aprendida de los datos', () => {
  const meses = ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07'];
  // El arriendo aparece todos los meses menos mayo; la papelería, una sola vez; el impuesto no cuenta.
  const lineas = [
    ...meses.filter((m) => m !== '2026-05').map((m) => gasto(m, 'arriendo', 1000)),
    ...meses.map((m) => gasto(m, 'contador', 400)),
    gasto('2026-03', 'papeleria', 50),
    { ...gasto('2026-04', 'dian', 900), tercero: 'DIAN' },
    { fecha: '2026-02-10', cuenta: '1345', terceroId: 'dueno', debito: 300, credito: 0, tipo: 'DIV', tercero: 'Dueño' },
    { fecha: '2026-02-11', cuenta: '1345', terceroId: 'dueno', debito: 999, credito: 0, tipo: 'CI', tercero: 'Dueño' },
    gasto('2026-08', 'arriendo', 5000)
  ];
  const aprendido = aprenderGastosFijos(lineas, '2026-07');

  it('reconoce como fijo lo que se repite casi todos los meses, con su valor típico', () => {
    expect(aprendido.fijos.map((f) => [f.terceroId, f.tipico])).toEqual([['arriendo', 1000], ['contador', 400]]);
    expect(aprendido.fijos[0].faltantes).toEqual(['2026-05']);
  });

  it('un mes donde falta un gasto fijo importante queda incompleto y no entra al promedio', () => {
    expect(aprendido.meses.map((m) => m.estado)).toEqual(['completo', 'completo', 'completo', 'completo', 'incompleto', 'completo', 'completo']);
    expect(aprendido.meses[1]).toMatchObject({ mes: '2026-02', admin: 1400, dueno: 300, salida: 1700 });
    expect(aprendido.meses[3].admin).toBe(1400);
    const salida = salidaFijaMensual(aprendido);
    expect(salida.usados.map((m) => m.mes)).toEqual(['2026-01', '2026-02', '2026-03', '2026-04', '2026-06', '2026-07']);
    expect(salida.valor).toBe(1458.33);
    expect(salida.incompletos.map((m) => m.mes)).toEqual(['2026-05']);
  });

  it('con menos de tres meses completos no hay salida fija', () => {
    const corto = aprenderGastosFijos(lineas.filter((l) => l.fecha < '2026-03'), '2026-02');
    expect(salidaFijaMensual(corto).valor).toBeNull();
  });
});

describe('impuesto recaudado que sigue en las cuentas del negocio', () => {
  // Evento A: facturado 1.190 (IVA 190), cobrado la mitad en el banco del negocio. Evento B: cobrado en cuenta personal.
  const documentos = [
    { tipo: 'FV', orden: 'A', iva: 190, total: 1190 },
    { tipo: 'FV', orden: 'B', iva: 190, total: 1190 },
    { tipo: 'NC', orden: 'B', iva: 19, total: 119 },
    { tipo: 'FV', orden: null, iva: 500, total: 3000 }
  ];
  const lineas = [
    { tipo: 'CI', orden: 'A', cuenta: '111003', debito: 595, credito: 0 },
    { tipo: 'CI', orden: 'B', cuenta: '111001', debito: 1071, credito: 0 },
    { tipo: 'OT', orden: null, cuenta: '2408', debito: 40, credito: 0 },
    { tipo: 'CE', orden: null, cuenta: '2365', debito: 0, credito: 30 }
  ];
  it('toma el IVA de cada evento en la proporción cobrada en cuentas del negocio y resta lo ya pagado', () => {
    expect(impuestoRecaudado(documentos, lineas, ['111003'])).toEqual({ iva: 55, ivaRecaudado: 95, pagosIva: 40, retenciones: 30, total: 85 });
  });
  it('si se pagó más IVA del cobrado, no queda impuesto negativo', () => {
    expect(impuestoRecaudado(documentos, [...lineas, { tipo: 'OT', orden: null, cuenta: '2408', debito: 500, credito: 0 }], ['111003']).iva).toBe(0);
  });
});
