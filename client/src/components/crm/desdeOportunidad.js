import { crm } from './crmApi';

// Puente entre el CRM y el constructor de cotizaciones: «Crear cotización» en la ficha abre
// /cotizaciones/nueva?oportunidad=<id> y aquí se leen los datos para no volver a escribirlos.
const oportunidadId = () => new URLSearchParams(window.location.search).get('oportunidad');

// Lo que ya se sabe de la oportunidad, con los nombres de campo del formulario de cotización. null si no aplica.
export const datosDeLaOportunidad = async (clientes = []) => {
  const id = oportunidadId();
  if (!id) return null;
  try {
    const op = await crm.ficha(id);
    const cliente = clientes.find((c) => c.id === op.clientId);
    if (!cliente) return null;
    const contacto = cliente.contacts?.find((c) => c.isPrimary) || cliente.contacts?.[0];
    return {
      clientId: cliente.id,
      clientContactId: contacto?.id || '',
      contactName: contacto?.name || op.contacto || '',
      contactEmail: contacto?.email || op.email || '',
      contactPhone: contacto?.phone || op.telefono || '',
      razon_social: cliente.razon_social,
      responsable: contacto?.name || cliente.responsable || '',
      direccion_fiscal: cliente.direccion_fiscal || '',
      email: contacto?.email || cliente.email || '',
      telefono: contacto?.phone || cliente.telefono || '',
      ciudad: cliente.ciudad || '',
      evento_nombre: [op.tipoEvento, op.nombre].filter(Boolean).join(' · '),
      evento_venue: op.lugar || ''
    };
  } catch {
    return null; // Sin permiso de CRM o la oportunidad ya no existe: la cotización se arma como siempre.
  }
};

// Al guardar la cotización nueva queda enlazada a la oportunidad. Un fallo aquí no impide cotizar.
export const enlazarConLaOportunidad = async (quotationId) => {
  const id = oportunidadId();
  if (id && quotationId) await crm.cotizacion(id, quotationId).catch(() => {});
};
