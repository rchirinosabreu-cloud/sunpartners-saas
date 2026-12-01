import { useState, useEffect } from 'react';
import axios from 'axios';
import { useParams } from 'react-router-dom';
import { calculateLineTotal, calculateTotals } from '../utils/quotationUtils';
import Modal from '../components/ui/Modal';
import { useDialogDismiss, useBackdropClose } from '../components/ui/Dialog';

const PublicQuotation = () => {
  const { hash } = useParams();
  const [quotation, setQuotation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showApproveModal, setShowApproveModal] = useState(false);
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const closeApprove = () => setShowApproveModal(false);
  const closeReject = () => setShowRejectModal(false);
  const closeUpload = () => { setShowUploadModal(false); setOcFile(null); };
  useDialogDismiss(showApproveModal, closeApprove);
  useDialogDismiss(showRejectModal, closeReject);
  useDialogDismiss(showUploadModal, closeUpload);
  const approveBackdrop = useBackdropClose(closeApprove);
  const rejectBackdrop = useBackdropClose(closeReject);
  const uploadBackdrop = useBackdropClose(closeUpload);
  const [ocFile, setOcFile] = useState(null);
  // v41.0: Support for sending OC later via email
  const [sendByEmail, setSendByEmail] = useState(false);
  const [rejection, setRejection] = useState({ type: 'CANTIDADES', reason: '' });
  const [processing, setProcessing] = useState(false);
  const [finished, setFinished] = useState(false);
  const [uiModal, setUiModal] = useState({ isOpen: false, title: '', content: '', type: 'info' });

  useEffect(() => {
    const fetchQuotation = async () => {
      try {
        const res = await axios.get(`/api/quotations/public/${hash}`, { timeout: 10000 });
        setQuotation(res.data);
      } catch (err) {
        setError(err.response?.data?.error || 'No se pudo cargar la propuesta digital. Verifica tu conexión.');
      } finally {
        setLoading(false);
      }
    };
    fetchQuotation();
  }, [hash]);

  const handleApprove = async () => {
    setShowApproveModal(false);
    setShowUploadModal(true);
  };

  const handleFormalize = async () => {
    if (!ocFile && !sendByEmail) {
      setUiModal({ isOpen: true, title: 'Atención', content: 'Por favor, selecciona el archivo de tu Orden de Compra o confirma el envío por correo.', type: 'warning' });
      return;
    }

    setProcessing(true);
    const formData = new FormData();
    if (ocFile) formData.append('purchaseOrder', ocFile);
    formData.append('sendByEmail', sendByEmail);

    try {
      await axios.post(`/api/quotations/public/${hash}/formalize`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 20000
      });
      setFinished(true);
      setShowUploadModal(false);
    } catch (err) {
      setUiModal({
        isOpen: true,
        title: 'Error de Carga',
        content: err.response?.data?.error || 'No se pudo cargar la Orden de Compra. Inténtalo de nuevo.',
        type: 'error'
      });
    } finally {
      setProcessing(false);
    }
  };

  const handleReject = async () => {
    if (!rejection.reason && rejection.type === 'OTRO') {
      setUiModal({ isOpen: true, title: 'Atención', content: 'Por favor, especifica el motivo del ajuste.', type: 'warning' });
      return;
    }
    setProcessing(true);
    try {
      await axios.post(`/api/quotations/public/${hash}/reject`, {
        rejectionType: rejection.type,
        rejectionReason: rejection.reason
      }, { timeout: 10000 });
      setFinished(true);
      setShowRejectModal(false);
    } catch (err) {
      setUiModal({ isOpen: true, title: 'Error', content: 'Error al enviar la solicitud de revisión.', type: 'error' });
    } finally {
      setProcessing(false);
    }
  };

  if (loading || !quotation) return <div className="min-h-screen bg-white flex flex-col items-center justify-center font-body text-zinc-500">
    <div className="size-12 border border-primary/10 border-t-primary rounded-full animate-spin mb-4"></div>
    <span className="text-xs font-semibold  tracking-wide">Sincronizando Propuesta Digital...</span>
  </div>;

  if (error) return (
    <div className="min-h-screen bg-background-light flex items-center justify-center p-8 font-body">
      <div className="bg-white border border-red-100 p-6 rounded-lg text-center shadow-sm">
        <span className="material-symbols-outlined text-red-500 text-5xl mb-6">cloud_off</span>
        <h2 className="text-xl font-semibold  text-zinc-900 mb-2">Error de Conexión</h2>
        <p className="text-zinc-500 font-bold  text-xs tracking-wide">{error}</p>
      </div>
    </div>
  );

  if (finished) {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center font-body p-8 text-center">
         <div className="size-24 rounded-full bg-primary/10 flex items-center justify-center mb-8 border border-primary/20 shadow-md">
            <span className="material-symbols-outlined text-primary text-[48px] font-semibold">check_circle</span>
         </div>
         <h2 className="text-zinc-900 text-2xl font-semibold  tracking-tighter mb-4">Gestión Finalizada</h2>
         <p className="text-zinc-500 max-w-md mx-auto font-bold  text-xs tracking-widest leading-relaxed">Su respuesta ha sido procesada por nuestro motor de negocio. Un ejecutivo de Sunpartners se pondrá en contacto con usted en breve.</p>
         <div className="mt-20 text-xs font-semibold text-zinc-200  tracking-wide">Sunpartners Premium System • Excellence as Standard</div>
      </div>
    );
  }

  const { subtotal, iva, total } = calculateTotals(quotation?.items, quotation?.services, quotation?.client?.isTaxExempt);

  // v60.7: Fallback logic for client contact information
  const primaryContact = quotation?.clientContact || quotation?.client?.contacts?.find(c => c.isPrimary) || quotation?.client?.contacts?.[0];
  const displayEmail = quotation?.contactEmail || primaryContact?.email || quotation?.client?.email || 'PENDIENTE';
  const displayPhone = quotation?.contactPhone || primaryContact?.phone || quotation?.client?.telefono || 'PENDIENTE';

  const formatPublicDate = (dateString) => {
    if (!dateString) return 'PENDIENTE';
    return new Intl.DateTimeFormat('es-CO', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      hour12: true
    }).format(new Date(dateString));
  };

  return (
    <div className="min-h-screen bg-background-light font-body py-6 px-4 md:px-8 lg:px-5">
      <Modal isOpen={uiModal.isOpen} onClose={() => setUiModal({ ...uiModal, isOpen: false })} title={uiModal.title} type={uiModal.type}>
        {uiModal.content}
      </Modal>

      <div className="max-w-6xl mx-auto bg-white border border-zinc-200 rounded-lg shadow-sm overflow-hidden relative">
        {/* Aesthetic Stripe */}
        <div className="absolute top-0 left-0 w-full h-1.5 bg-primary shadow-[0_2px_10px_rgba(0,60,86,0.25)]"></div>

        {/* Public Header - Institutional Symmetry (v26.0: Seamless Transition) */}
        <div className="p-6 md:p-8 pb-0 md:pb-0 grid grid-cols-1 md:grid-cols-2 gap-12 items-start">
           <div>
              <div className="flex items-center gap-6 mb-6 min-h-[60px]">
                 {quotation.client?.documentType !== 'CC' ? (
                   <img src="/logo_sp.png" alt="Sun Partners" className="w-[240px] h-auto object-contain" />
                 ) : (
                   <div className="flex flex-col">
                      <h3 className="text-2xl font-semibold text-zinc-900 uppercase tracking-widest leading-none">Evelyn Pérez</h3>
                      <p className="text-sm font-bold text-zinc-900 mt-2">NIT: 22.793.894-1</p>
                      <p className="text-sm font-bold text-zinc-900">+57 301 400 4743</p>
                   </div>
                 )}
              </div>
              <div className="space-y-3 pt-6 border-t border-zinc-50 max-w-xs">
                 <div className="flex items-center gap-3">
                    <h2 className="text-2xl font-semibold tracking-tighter text-zinc-900 leading-none">COTIZACIÓN</h2>
                    <span className={`px-2 py-0.5 rounded text-xs font-semibold tracking-wide uppercase ${
                        quotation.estado === 'REVISION_SOLICITADA' ? 'bg-red-50 text-red-600' :
                        quotation.estado === 'ACCEPTED_PENDING_OC' ? 'bg-amber-50 text-amber-600' :
                        quotation.estado === 'APROBADA' ? 'bg-green-100 text-green-700' :
                        'bg-blue-50 text-blue-600'
                    }`}>
                        {
                            quotation.estado === 'REVISION_SOLICITADA' ? 'CAMBIOS SOLICITADOS' :
                            quotation.estado === 'ACCEPTED_PENDING_OC' ? 'PENDIENTE OC' :
                            quotation.estado.replace('_', ' ')
                        }
                    </span>
                 </div>
                 <div className="flex flex-col gap-0.5">
                    <span className="text-xs font-semibold text-zinc-500 tracking-widest uppercase">
                      REF: {quotation?.consecutivo ? `SP-${quotation.consecutivo}` : `#Q-${(quotation?.id || 'REF').substring(0,6).toUpperCase()}`}
                    </span>
                    <span className="text-xs font-medium text-zinc-400">EMISIÓN: {new Date().toLocaleDateString('es-CO')}</span>
                 </div>
              </div>
           </div>
           <div className="flex flex-col items-start md:items-end gap-2 text-left md:text-right">
              {quotation.client?.documentType !== 'CC' ? (
                <>
                  <p className="text-xs font-semibold text-zinc-500 tracking-wide uppercase">SUN PARTNERS GLOBAL LOGISTIC S.A.S. | NIT: 901480536-2</p>
                  <p className="text-xs font-medium text-zinc-500">Cra. 15 No. 15-25, local 2, Cartagena de Indias.</p>
                  <p className="text-xs font-medium text-zinc-500">Cel: +57 301 400 4743 | sunpartnersco@gmail.com</p>
                  <p className="text-xs font-medium text-zinc-500">@sunpartners | www.sunpartners.com.co</p>
                </>
              ) : (
                <div className="flex flex-col items-start md:items-end gap-1.5 md:pt-1">
                   <p className="text-xs font-semibold text-zinc-900 tracking-widest uppercase">Propuesta de Servicios</p>
                   <p className="text-xs font-bold text-zinc-500">Documento privado de carácter comercial</p>
                </div>
              )}
           </div>
        </div>
           <div className="p-6 md:p-8 pt-10 md:pt-10 grid grid-cols-1 md:grid-cols-2 gap-12 items-start">
              <div className="text-left space-y-4">
                 <span className="text-xs font-semibold text-zinc-500  tracking-widest block border-b border-zinc-100 pb-2 uppercase">Cliente</span>
                 <p className="text-xl font-semibold text-zinc-900  tracking-tight">{quotation.client.razon_social}</p>
                 <div className="text-xs font-bold text-zinc-500 space-y-1">
                    <p>{quotation.client.documentType || 'NIT'}: {quotation.client.nit_id || 'PENDIENTE'}</p>
                    <p className="flex items-center gap-1">
                       {quotation.client.direccion_fiscal || 'DIRECCIÓN POR REGISTRAR'}
                    </p>
                    <p className="text-xs text-zinc-500">{quotation.client.ciudad || 'Ciudad no especificada'}</p>
                    <div className="pt-2 border-t border-zinc-50 space-y-1">
                       <p className="text-xs text-zinc-500"><span className="font-semibold uppercase tracking-tight">Email:</span> <span className="font-medium text-zinc-500">{displayEmail}</span></p>
                       <p className="text-xs text-zinc-500"><span className="font-semibold uppercase tracking-tight">Teléfono:</span> <span className="font-medium text-zinc-500">{displayPhone}</span></p>
                    </div>
                 </div>
              </div>
              <div className="text-left md:text-right">
                 <span className="text-xs font-semibold text-zinc-500 tracking-widest block border-b border-zinc-100 pb-2 mb-6 uppercase">DATOS DEL EVENTO</span>
                 <div className="space-y-6">
                    <div>
                       <p className="text-xs font-semibold text-zinc-400 mb-0.5 tracking-wider">Nombre del evento</p>
                       <p className="text-sm font-semibold text-zinc-900 leading-tight">{quotation.nombre_evento}</p>
                    </div>
                    <div>
                       <p className="text-xs font-semibold text-zinc-400 mb-0.5 tracking-wider">Lugar evento</p>
                       <p className="text-xs font-semibold text-zinc-900 leading-tight">{quotation.ubicacion || 'POR DEFINIR'}</p>
                    </div>
                    {/* v26.0: Horizontal Date Grid (Flexbox) */}
                    <div className="flex flex-col md:flex-row md:items-center md:justify-end gap-6 lg:gap-14 pt-6 border-t border-zinc-50">
                       <div className="text-left md:text-right">
                          <p className="text-xs font-semibold text-zinc-400 tracking-widest uppercase mb-1">Inicio montaje:</p>
                          <p className="text-xs font-semibold text-zinc-800 whitespace-nowrap">{formatPublicDate(quotation.montaje_inicio)}</p>
                       </div>
                       <div className="text-left md:text-right">
                          <p className="text-xs font-semibold text-zinc-400 tracking-widest uppercase mb-1">Inicio Evento</p>
                          <p className="text-xs font-semibold text-zinc-800 whitespace-nowrap">{formatPublicDate(quotation.evento_inicio)}</p>
                       </div>
                       <div className="text-left md:text-right">
                          <p className="text-xs font-semibold text-zinc-400 tracking-widest uppercase mb-1">Fin Desmontaje</p>
                          <p className="text-xs font-semibold text-zinc-800 whitespace-nowrap">{formatPublicDate(quotation.desmontaje_fin)}</p>
                       </div>
                    </div>
                 </div>
              </div>
           </div>

        {/* Breakdown Table */}
        <div className="px-5 md:px-5 py-10">
           <h3 className="text-xs font-semibold  tracking-wide text-zinc-500 mb-6 border-l-2 border-primary pl-6">Desglose de Equipamiento y Logística</h3>
           <table className="w-full text-left">
              <thead>
                <tr className="border-b-2 border-zinc-100">
                  <th className="pb-6 text-xs font-semibold  tracking-widest text-zinc-900 uppercase">Detalles del servicio</th>
                  <th className="pb-6 text-xs font-semibold  tracking-widest text-zinc-900 text-center uppercase">Cant.</th>
                  <th className="pb-6 text-xs font-semibold  tracking-widest text-zinc-900 text-center">Días.</th>
                  <th className="pb-6 text-xs font-semibold  tracking-widest text-zinc-900 text-right">Inversión Un.</th>
                  <th className="pb-6 text-xs font-semibold  tracking-widest text-zinc-900 text-right">Subtotal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {(quotation.items || []).map((item, idx) => (
                  <tr key={idx} className="group">
                    <td className="py-8">
                       <p className="font-semibold text-base text-zinc-900  tracking-tight group-hover:text-primary transition-colors">{item.customName || item.inventory?.nombre_comercial || 'Ítem no identificado'}</p>
                       <span className="text-xs font-bold text-zinc-500  mt-0.5">({item.cantidad} UNIDADES X {item.dias} DÍAS)</span>
                       {/* Composition breakdown (v49.3: Priority to description field) */}
                       {(item.description || item.compositions?.length > 0 || item.inventory?.compositions?.length > 0) && (
                          <span className="text-xs text-zinc-500 font-medium italic mt-1 block max-w-md">
                            ({item.description || `Incluye: ${(item.compositions || item.inventory.compositions).map(c => `${c.quantity} ${c.componentCatalogItem?.nombre_comercial || c.warehouseItem?.nombre || c.nombre || 'Ítem'}`).join(', ')}`})
                          </span>
                       )}
                    </td>
                    <td className="py-8 text-center font-semibold text-zinc-600">{item.cantidad}</td>
                    <td className="py-8 text-center font-semibold text-zinc-600">{item.dias}</td>
                    <td className="py-8 text-right font-bold text-zinc-500 text-xs ">
                       <div className="flex flex-col">
                          <span>VR. 1ER DÍA: $ {item.precio_pactado.toLocaleString()}</span>
                          {item.dias > 1 && <span className="text-primary font-semibold">VR. ADIC: $ {item.precio_dia_adicional.toLocaleString()}</span>}
                       </div>
                    </td>
                    <td className="py-8 text-right font-semibold text-lg text-zinc-900 tracking-tighter">$ {calculateLineTotal(item).toLocaleString()}</td>
                  </tr>
                ))}
                {(quotation.services || []).map((svc, idx) => (
                  <tr key={idx}>
                    <td className="py-8 border-l-2 border-primary/20 pl-4 bg-primary/5">
                       <p className="font-semibold text-base text-zinc-900  tracking-tight">{svc.descripcion.replace('Transporte Especializado', 'Transporte').trim()}</p>
                       <span className="text-xs font-bold text-zinc-500  mt-0.5">({svc.cantidad} UNIDADES X {svc.dias} DÍAS)</span>
                       <span className="text-xs font-semibold text-primary  tracking-widest mt-1 block">{svc.tipo.replace('Transporte Especializado', 'Transporte').trim()} {svc.tipo.includes('Transporte') ? '' : 'Especializado'}</span>
                    </td>
                    <td className="py-8 text-center font-semibold text-zinc-600 bg-primary/5">{svc.cantidad}</td>
                    <td className="py-8 text-center font-semibold text-zinc-600 bg-primary/5">{svc.dias}</td>
                    <td className="py-8 text-right font-bold text-zinc-500 bg-primary/5 text-xs ">
                       <div className="flex flex-col">
                          <span>VR. 1ER DÍA: $ {svc.precio_pactado.toLocaleString()}</span>
                          {svc.dias > 1 && <span className="text-primary font-semibold">VR. ADIC: $ {svc.precio_dia_adicional.toLocaleString()}</span>}
                       </div>
                    </td>
                    <td className="py-8 text-right font-semibold text-lg text-zinc-900 tracking-tighter bg-primary/5">$ {calculateLineTotal(svc).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
           </table>
        </div>

        {/* Totals & Legal Block - Sunpartners Premium Style */}
        <div className="bg-zinc-50 p-6 md:p-8 flex flex-col lg:flex-row justify-between gap-16 border-t border-zinc-100">
           <div className="max-w-2xl">
              <div className="mb-6 bg-white border border-zinc-200 rounded-lg p-6 shadow-sm inline-block">
                <p className="text-sm font-semibold text-zinc-900 tracking-tight">FORMA DE PAGO: <span className="text-primary">{quotation.pago_metodo || 'CONTADO'}</span></p>
              </div>

              <h4 className="text-xs font-semibold  tracking-wide text-primary mb-8 border-b border-zinc-200 pb-4">Términos y Condiciones Legales</h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-4">
                {[
                  "La reserva de equipos se confirma únicamente con el pago del 70% del valor total.",
                  "Esta cotización tiene una vigencia de 24 horas a partir de su emisión.",
                  "Precios sujetos a disponibilidad al momento de la formalización del pago.",
                  "El cliente es responsable por cualquier daño, pérdida o robo de los equipos.",
                  quotation.client?.documentType === 'CC' ? "No se hace responsable por fallas eléctricas externas." : "Sunpartners no se hace responsable por fallas eléctricas externas.",
                  "Cancelaciones con menos de 48 horas incurren en penalidad del 50%.",
                  "Los horarios de montaje y desmontaje deben cumplirse estrictamente.",
                  "No se permite el subarriendo ni traslado de equipos sin autorización.",
                  "Personal técnico adicional será facturado según bitácora de obra.",
                  "El saldo restante (30%) debe cancelarse antes del inicio del montaje."
                ].map((text, i) => (
                  <div key={i} className="flex gap-3 items-start">
                    <span className="text-xs font-semibold text-primary leading-none pt-0.5">{i+1}.</span>
                    <p className="text-xs leading-relaxed text-zinc-500 font-bold  tracking-tight">{text}</p>
                  </div>
                ))}
              </div>
              <div className="mt-8 pt-6 border-t border-zinc-100 flex items-center gap-3">
                 <div className="size-8 rounded-full bg-zinc-100 flex items-center justify-center text-xs font-semibold text-zinc-500 border border-zinc-200">
                    {quotation.consultant?.nombre?.substring(0,2) || 'S'}
                 </div>
                 <div className="flex flex-col">
                    <span className="text-xs font-bold text-zinc-900">Asesor Comercial: {quotation.consultant?.nombre || 'SISTEMA'}</span>
                    <span className="text-xs text-zinc-500 font-medium tracking-tight">Móvil: +57 301 400 4743</span>
                 </div>
              </div>
           </div>
           <div className="min-w-[320px] space-y-6 lg:border-l lg:border-zinc-200 lg:pl-16">
              <div className="flex justify-between items-center text-xs font-semibold  tracking-wide text-zinc-500">
                <span>Subtotal Neto</span>
                <span className="text-zinc-900">$ {subtotal.toLocaleString()}</span>
              </div>
              <div className="flex justify-between items-center text-xs font-semibold  tracking-wide text-zinc-500">
                <span>{quotation.client.isTaxExempt ? 'IVA (0% - Exento)' : 'IVA Causado (19%)'}</span>
                <span className="text-zinc-900">$ {iva.toLocaleString()}</span>
              </div>
              <div className="pt-8 border-t border-zinc-200 flex justify-between items-end">
                <span className="text-xs font-semibold  tracking-wide text-primary">TOTAL</span>
                <div className="flex items-baseline gap-2">
                   <span className="text-2xl font-semibold tracking-tighter text-zinc-900">$ {total.toLocaleString()}</span>
                </div>
              </div>
           </div>
        </div>

        {/* Actions */}
        <div className="p-8 flex flex-col md:flex-row justify-center items-center gap-6 bg-white border-t border-zinc-100">
           <button
            onClick={() => setShowApproveModal(true)}
            className="w-full md:w-auto bg-primary text-white px-5 py-5 rounded-lg text-sm font-semibold tracking-wide hover:bg-primary-hover transition-all shadow-sm hover:shadow-md flex items-center justify-center gap-4 border-b-2 border-black/5"
           >
             <span className="material-symbols-outlined text-[20px] fill">verified</span>
             Confirmar Propuesta
           </button>
           <button
            onClick={() => setShowRejectModal(true)}
            className="w-full md:w-auto bg-white border border-zinc-200 text-zinc-500 px-16 py-5 rounded-lg text-xs font-semibold  tracking-wide hover:text-red-500 hover:border-red-200 transition-all flex items-center justify-center gap-4 group"
           >
             <span className="material-symbols-outlined text-[20px] group-hover:animate-pulse">rate_review</span>
             Solicitar Ajustes
           </button>
        </div>
      </div>

      <div className="mt-8 text-center space-y-2">
         {/* REMOVED: BY PROCAMPO DEL CARIBE S.A.S. (v32.0) */}
      </div>

      {/* Approve Modal - Premium Style */}
      {showApproveModal && (
        <div className="fixed inset-0 bg-zinc-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-[110] animate-in fade-in duration-200" {...approveBackdrop}>
          <div className="bg-white border border-zinc-100 w-full max-w-lg p-6 rounded-lg shadow-sm animate-in zoom-in-95 duration-300">
            <h3 className="text-2xl font-semibold  tracking-tighter mb-6 text-zinc-900">Aceptación de Términos</h3>
            <p className="text-xs text-zinc-500 font-bold mb-6  tracking-widest leading-relaxed">¿Desea proceder con la formalización de este proyecto? Al confirmar, acepta los términos y condiciones legales y el proceso de reserva de inventario se activará de forma inmediata.</p>
            <div className="flex flex-col gap-4">
              <button
                disabled={processing}
                onClick={handleApprove}
                className="bg-primary text-white py-4 rounded-lg text-xs font-semibold  tracking-wide hover:opacity-90 disabled:opacity-50 shadow-sm border-b-2 border-black/5"
              >
                Continuar a Formalización
              </button>
              <button
                disabled={processing}
                onClick={() => setShowApproveModal(false)}
                className="bg-zinc-50 text-zinc-500 py-4 rounded-lg text-xs font-semibold  tracking-wide hover:bg-zinc-100 transition-all border border-zinc-100"
              >
                Volver a la Propuesta
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Upload Modal - Premium Style */}
      {showUploadModal && (
        <div className="fixed inset-0 bg-zinc-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-[110] animate-in fade-in duration-200" {...uploadBackdrop}>
          <div className="bg-white border border-zinc-100 w-full max-w-xl p-6 rounded-lg shadow-sm animate-in zoom-in-95 duration-300">
            <div className="flex items-center gap-4 mb-6">
               <div className="size-10 bg-primary/10 flex items-center justify-center rounded-lg">
                  <span className="material-symbols-outlined text-primary text-[24px]">cloud_upload</span>
               </div>
               <h3 className="text-2xl font-semibold  tracking-tighter text-zinc-900 leading-none">Cargar Orden de Compra</h3>
            </div>

            <p className="text-xs text-zinc-500 font-bold mb-6  tracking-widest leading-relaxed">
              Para finalizar la legalización del evento, por favor adjunte el documento de su Orden de Compra (PDF o Imagen).
              <span className="block mt-4 text-primary">También puedes enviarla a: <span className="underline">hola@sunpartners.com.co</span></span>
            </p>

            <div className="space-y-8">
              <div className={`relative group ${sendByEmail ? 'opacity-40 pointer-events-none' : ''}`}>
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png"
                  disabled={sendByEmail}
                  onChange={e => setOcFile(e.target.files[0])}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                />
                <div className={`border border-dashed ${ocFile ? 'border-primary bg-primary/5' : 'border-zinc-200 group-hover:border-primary group-hover:bg-zinc-50'} rounded-lg p-6 transition-all text-center`}>
                   <span className="material-symbols-outlined text-4xl text-zinc-300 mb-4 block group-hover:text-primary transition-colors">
                     {ocFile ? 'description' : 'upload_file'}
                   </span>
                   <p className="text-xs font-semibold  tracking-widest text-zinc-500">
                     {ocFile ? ocFile.name : 'Seleccionar Archivo (PDF, JPG, PNG)'}
                   </p>
                   {ocFile && (
                     <p className="text-xs text-primary font-bold mt-2 ">Archivo seleccionado correctamente</p>
                   )}
                </div>
              </div>

              {/* v41.0: Flexible Option - Send by email */}
              <div className="flex items-center gap-3 bg-zinc-50 p-4 rounded-lg border border-zinc-100 cursor-pointer hover:bg-zinc-100 transition-all" onClick={() => { setSendByEmail(!sendByEmail); if (!sendByEmail) setOcFile(null); }}>
                 <div className={`size-5 rounded border flex items-center justify-center transition-all ${sendByEmail ? 'bg-primary border-primary' : 'border-zinc-300 bg-white'}`}>
                    {sendByEmail && <span className="material-symbols-outlined text-white text-[14px] font-semibold">check</span>}
                 </div>
                 <span className="text-xs font-bold text-zinc-600 uppercase tracking-tight">Enviaré la orden de compra por correo electrónico</span>
              </div>

              <div className="flex flex-col gap-4 pt-4">
                <button
                  disabled={processing || (!ocFile && !sendByEmail)}
                  onClick={handleFormalize}
                  className="w-full bg-primary text-white py-5 rounded-lg text-xs font-semibold  tracking-wide hover:opacity-90 disabled:opacity-50 shadow-sm border-b-2 border-black/5 flex items-center justify-center gap-4"
                >
                  {processing ? 'Procesando...' : (ocFile ? 'Legalizar y Finalizar' : 'Confirmar Propuesta')}
                  <span className="material-symbols-outlined text-[18px]">verified</span>
                </button>
                <button
                  disabled={processing}
                  onClick={() => { setShowUploadModal(false); setOcFile(null); }}
                  className="w-full bg-white text-zinc-500 py-4 rounded-lg text-xs font-semibold  tracking-wide hover:bg-zinc-50 transition-all border border-zinc-100"
                >
                  Cancelar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Reject Modal - Premium Style */}
      {showRejectModal && (
        <div className="fixed inset-0 bg-zinc-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-[110] animate-in fade-in duration-200" {...rejectBackdrop}>
          <div className="bg-white border border-zinc-100 w-full max-w-2xl p-6 rounded-lg shadow-sm animate-in zoom-in-95 duration-300">
            <h3 className="text-2xl font-semibold  tracking-tighter mb-6 text-red-500">Solicitud de Ajustes</h3>
            <div className="space-y-8">
              <div>
                <label className="ui-field-label">Motivo de la Revisión</label>
                <select
                  value={rejection.type}
                  onChange={e => setRejection({...rejection, type: e.target.value})}
                  className="w-full border border-zinc-200 bg-zinc-50 rounded-lg px-6 py-4 text-xs font-semibold  tracking-widest outline-none focus:border-primary transition-all"
                >
                  <option value="CANTIDADES">Ajuste de Cantidades</option>
                  <option value="PRODUCTOS">Modificar Productos / Equipamiento</option>
                  <option value="FECHAS">Ajuste de Fechas y Horarios</option>
                  <option value="LOGISTICA">Cambio de Lugar o Logística</option>
                  <option value="OTROS">Otros Requerimientos</option>
                </select>
              </div>
              <div>
                <label className="ui-field-label">Comentarios del Cliente</label>
                <textarea
                  rows="5"
                  value={rejection.reason}
                  onChange={e => setRejection({...rejection, reason: e.target.value})}
                  className="w-full border border-zinc-200 rounded-lg p-6 text-sm font-medium outline-none focus:border-primary transition-all placeholder:text-zinc-400"
                  placeholder="Por favor, detalle los cambios requeridos para que nuestro equipo pueda actualizar su propuesta técnica..."
                ></textarea>
              </div>
              <div className="flex gap-4 pt-6">
                <button
                  disabled={processing}
                  onClick={handleReject}
                  className="flex-1 bg-primary text-white py-4 rounded-lg text-xs font-semibold  tracking-wide hover:bg-red-500 disabled:opacity-50 transition-all shadow-sm"
                >
                  {processing ? 'Enviando...' : 'Enviar Solicitud'}
                </button>
                <button
                  disabled={processing}
                  onClick={() => setShowRejectModal(false)}
                  className="flex-1 bg-zinc-50 text-zinc-500 py-4 rounded-lg text-xs font-semibold  tracking-wide hover:bg-zinc-100 transition-all border border-zinc-100"
                >
                  Cancelar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PublicQuotation;
