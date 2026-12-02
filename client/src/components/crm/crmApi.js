import axios from 'axios';

// Llamadas del CRM. Cada una devuelve los datos o lanza un error con el mensaje del servidor.
const pedir = async (metodo, ruta, cuerpo) => {
  try {
    const { data } = await axios({ method: metodo, url: `/api/crm${ruta}`, data: cuerpo, params: metodo === 'get' ? cuerpo : undefined, withCredentials: true });
    return data;
  } catch (error) {
    const fallo = new Error(error.response?.data?.error || 'No se pudo conectar con el servidor.');
    fallo.datos = error.response?.data || {};
    fallo.estado = error.response?.status;
    throw fallo;
  }
};

export const crm = {
  catalogos: () => pedir('get', '/catalogos'),
  tablero: () => pedir('get', '/tablero'),
  seguimientos: () => pedir('get', '/seguimientos'),
  listar: (filtros) => pedir('get', '/oportunidades', filtros),
  ficha: (id) => pedir('get', `/oportunidades/${id}`),
  crear: (datos) => pedir('post', '/oportunidades', datos),
  editar: (id, datos) => pedir('put', `/oportunidades/${id}`, datos),
  etapa: (id, datos) => pedir('post', `/oportunidades/${id}/etapa`, datos),
  gestion: (id, datos) => pedir('post', `/oportunidades/${id}/gestiones`, datos),
  semaforo: (id, datos) => pedir('post', `/oportunidades/${id}/semaforo`, datos),
  archivar: (id, archivar) => pedir('post', `/oportunidades/${id}/archivar`, { archivar }),
  cliente: (id, datos = {}) => pedir('post', `/oportunidades/${id}/cliente`, datos),
  cotizacion: (id, quotationId) => pedir('post', `/oportunidades/${id}/cotizacion`, { quotationId })
};

// Fechas sin hora ('AAAA-MM-DD') leídas como ese día, sin corrimiento por zona horaria.
const DIA = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const MOMENTO = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Bogota' });
export const dia = (clave) => (clave ? DIA.format(new Date(`${String(clave).slice(0, 10)}T00:00:00Z`)) : '');
export const momento = (valor) => (valor ? MOMENTO.format(new Date(valor)) : '');
export const hoyBogota = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
export const dinero = (valor) => (valor === null || valor === undefined || valor === '' ? '' : new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(valor));
export const nombreDe = (lista, valor) => lista?.find((item) => item.valor === valor)?.nombre || valor || '';
