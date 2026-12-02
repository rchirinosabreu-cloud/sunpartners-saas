import { describe, expect, it } from 'vitest';
import {
  bandeja, semaforo, numeros, etapaPorCotizacion, diaBogota, diasEntre, codigo, grupoDe, esEtapa
} from '../src/crm/reglas';

// Miércoles 2 de diciembre de 2026, 10:00 a. m. en Bogotá.
const AHORA = new Date('2026-12-02T15:00:00Z');
const fecha = (dia) => new Date(`${dia}T00:00:00Z`);

describe('calendario de Bogotá', () => {
  it('las 11 de la noche de Bogotá siguen siendo el mismo día aunque en UTC ya sea el siguiente', () => {
    expect(diaBogota(new Date('2026-12-03T04:00:00Z'))).toBe('2026-12-02');
    expect(diaBogota(new Date('2026-12-03T05:00:00Z'))).toBe('2026-12-03');
  });

  it('cuenta días de calendario, no bloques de 24 horas', () => {
    expect(diasEntre(new Date('2026-12-01T04:59:00Z'), new Date('2026-12-01T05:01:00Z'))).toBe(1);
    expect(diasEntre('2026-12-01', '2026-12-08')).toBe(7);
  });

  it('el código se arma con el consecutivo', () => {
    expect(codigo(7)).toBe('OP-0007');
  });
});

describe('bandeja de seguimientos', () => {
  const con = (proximoSeguimiento, etapa = 'CONTACTADO') => ({ etapa, proximoSeguimiento });

  it('separa vencidos, hoy, esta semana y sin fecha', () => {
    expect(bandeja(con(fecha('2026-12-01')), AHORA)).toBe('VENCIDO');
    expect(bandeja(con(fecha('2026-12-02')), AHORA)).toBe('HOY');
    expect(bandeja(con(fecha('2026-12-06')), AHORA)).toBe('SEMANA');
    expect(bandeja(con(fecha('2026-12-07')), AHORA)).toBe('FUTURO');
    expect(bandeja(con(null), AHORA)).toBe('SIN_FECHA');
  });

  it('una fecha de seguimiento de hoy sigue siendo hoy a las 11 de la noche de Bogotá', () => {
    expect(bandeja(con(fecha('2026-12-02')), new Date('2026-12-03T04:30:00Z'))).toBe('HOY');
  });

  it('lo ganado o cerrado no pide seguimiento; lo aprobado por formalizar sí', () => {
    expect(bandeja(con(fecha('2026-12-01'), 'GANADO'), AHORA)).toBeNull();
    expect(bandeja(con(fecha('2026-12-01'), 'PERDIDO'), AHORA)).toBeNull();
    expect(bandeja(con(fecha('2026-12-01'), 'APROBADA'), AHORA)).toBe('VENCIDO');
  });
});

describe('semáforo', () => {
  const base = { etapa: 'CONTACTADO', ingresoEn: new Date('2026-12-01T15:00:00Z') };
  const gestion = (tipo, dia) => ({ tipo, ocurrioEn: new Date(`${dia}T15:00:00Z`) });

  it('lo fijado a mano manda sobre cualquier regla', () => {
    const luz = semaforo({ ...base, etapa: 'PERDIDO', semaforoManual: 'VERDE', semaforoMotivo: 'Vuelve en enero' }, [], AHORA);
    expect(luz).toEqual({ valor: 'VERDE', modo: 'MANUAL', motivo: 'Vuelve en enero' });
  });

  it('la etapa decide primero: cerrada o sin respuesta en rojo, aprobada o ganada en verde', () => {
    expect(semaforo({ ...base, etapa: 'PERDIDO' }, [], AHORA).valor).toBe('ROJO');
    expect(semaforo({ ...base, etapa: 'SIN_RESPUESTA' }, [], AHORA).valor).toBe('ROJO');
    expect(semaforo({ ...base, etapa: 'APROBADA' }, [], AHORA).valor).toBe('VERDE');
    expect(semaforo({ ...base, etapa: 'GANADO' }, [], AHORA).valor).toBe('VERDE');
  });

  it('un seguimiento con más de 7 días de atraso la pone en rojo; con 7 todavía no', () => {
    expect(semaforo({ ...base, proximoSeguimiento: fecha('2026-11-24') }, [], AHORA).valor).toBe('ROJO');
    expect(semaforo({ ...base, proximoSeguimiento: fecha('2026-11-25') }, [], AHORA).valor).toBe('AMARILLO');
  });

  it('más de 21 días sin gestión la pone en rojo', () => {
    expect(semaforo({ etapa: 'CONTACTADO', ingresoEn: new Date('2026-11-01T15:00:00Z') }, [], AHORA).valor).toBe('ROJO');
    expect(semaforo({ etapa: 'CONTACTADO', ingresoEn: new Date('2026-11-01T15:00:00Z'), ultimaGestionEn: new Date('2026-11-30T15:00:00Z') }, [], AHORA).valor).toBe('AMARILLO');
  });

  it('tres gestiones nuestras seguidas sin respuesta la ponen en rojo; las notas internas no cuentan', () => {
    const sinRespuesta = [gestion('LLAMADA', '2026-11-28'), gestion('WHATSAPP', '2026-11-29'), gestion('NOTA', '2026-11-30'), gestion('CORREO', '2026-12-01')];
    expect(semaforo(base, sinRespuesta, AHORA).valor).toBe('ROJO');
    expect(semaforo(base, sinRespuesta.slice(1), AHORA).valor).toBe('AMARILLO');
  });

  it('una respuesta o visita en los últimos 7 días la mantiene en verde', () => {
    expect(semaforo(base, [gestion('RESPUESTA_CLIENTE', '2026-11-26'), gestion('LLAMADA', '2026-12-01')], AHORA).valor).toBe('VERDE');
    expect(semaforo(base, [gestion('RESPUESTA_CLIENTE', '2026-11-20'), gestion('LLAMADA', '2026-12-01')], AHORA).valor).toBe('AMARILLO');
  });
});

describe('números del tablero', () => {
  it('cuenta por grupo, por semáforo, el embudo y los valores', () => {
    const lista = [
      { etapa: 'POR_GESTIONAR', origen: 'INSTAGRAM', ingresoEn: AHORA, valorEstimado: 100 },
      { etapa: 'COTIZACION_ENVIADA', origen: 'INSTAGRAM', ingresoEn: new Date('2026-11-30T15:00:00Z'), primerContactoEn: new Date('2026-12-02T15:00:00Z'), cotizacionEnviadaEn: AHORA, valorEstimado: 250, proximoSeguimiento: fecha('2026-12-02') },
      { etapa: 'GANADO', origen: 'REFERIDO', ingresoEn: AHORA, primerContactoEn: AHORA, valorEstimado: 400, gestiones: [{ tipo: 'CAMBIO_ETAPA', etapaNueva: 'COTIZACION_ENVIADA', ocurrioEn: AHORA }] },
      { etapa: 'PERDIDO', origen: 'OTRO', ingresoEn: AHORA, valorEstimado: 900 }
    ];
    const n = numeros(lista, AHORA);
    expect(n).toMatchObject({ total: 4, abiertas: 2, aprobadas: 0, ganadas: 1, cerradas: 1, valorAbierto: 350, valorGanado: 400 });
    expect(n.porSemaforo).toEqual({ VERDE: 1, AMARILLO: 2, ROJO: 1 });
    expect(n.porOrigen).toEqual({ INSTAGRAM: 2, REFERIDO: 1, OTRO: 1 });
    expect(n.seguimientos).toEqual({ VENCIDO: 0, HOY: 1, SEMANA: 0, SIN_FECHA: 1 });
    expect(n.embudo.cantidades).toEqual({ ingresadas: 4, contactadas: 2, cotizadas: 2, ganadas: 1 });
    expect(n.embudo.tasas.ganadas).toBe(0.25);
    expect(n.diasHastaPrimerContacto).toBe(1);
  });

  it('sin oportunidades no divide por cero', () => {
    const n = numeros([], AHORA);
    expect(n.total).toBe(0);
    expect(n.embudo.tasas.ganadas).toBeNull();
    expect(n.diasHastaPrimerContacto).toBeNull();
  });
});

describe('la cotización enlazada mueve la oportunidad', () => {
  it('solo hacia adelante', () => {
    expect(etapaPorCotizacion('CONTACTADO', 'ENVIADA')).toBe('COTIZACION_ENVIADA');
    expect(etapaPorCotizacion('NEGOCIACION', 'ENVIADA')).toBeNull();
    expect(etapaPorCotizacion('NEGOCIACION', 'APROBADA')).toBe('APROBADA');
    expect(etapaPorCotizacion('APROBADA', 'CONFIRMED')).toBe('GANADO');
    expect(etapaPorCotizacion('SIN_RESPUESTA', 'ACCEPTED_PENDING_OC')).toBe('APROBADA');
  });

  it('no reabre lo cerrado ni reacciona a estados que no significan avance', () => {
    expect(etapaPorCotizacion('PERDIDO', 'APROBADA')).toBeNull();
    expect(etapaPorCotizacion('GANADO', 'ENVIADA')).toBeNull();
    expect(etapaPorCotizacion('CONTACTADO', 'BORRADOR')).toBeNull();
    expect(etapaPorCotizacion('CONTACTADO', 'RECHAZADA')).toBeNull();
  });

  it('los catálogos reconocen sus valores', () => {
    expect(esEtapa('VISITA')).toBe(true);
    expect(esEtapa('OTRA')).toBe(false);
    expect(grupoDe('DESCARTADO')).toBe('CERRADA');
  });
});
