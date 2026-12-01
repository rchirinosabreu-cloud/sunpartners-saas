// Filas de servicios (transporte, cargue, personal) en la tabla del constructor de cotizaciones.
import { calculateLineTotal } from '../../utils/quotationUtils';

const QuotationServiceRows = ({ formData, setFormData, setDeleteConfirm }) => (
  <>
    {formData.services.map((sv, idx) => {
       const updateSv = (f, v) => {
          const n = [...formData.services]; n[idx][f] = v;
          setFormData({...formData, services: n});
       };
       return (
          <tr key={`sv-${idx}`} className="border-b border-zinc-50 bg-primary/[0.02]">
             <td className="p-4">
                <div className="flex flex-col gap-1">
                   <div className="flex gap-2">
                      <select
                         value={sv.tipo}
                         onChange={e => updateSv('tipo', e.target.value)}
                         className="w-40 p-2 bg-white border border-zinc-200 rounded text-[10px] font-black  outline-none focus:border-primary"
                      >
                         <option value="Transporte">Transporte</option>
                         <option value="Cargue / Descargue">Cargue / Descargue</option>
                         <option value="Personal">Personal</option>
                      </select>
                      <input
                         type="text"
                         value={sv.descripcion}
                         onChange={e => updateSv('descripcion', e.target.value)}
                         placeholder="Descripción del servicio..."
                         className="flex-1 p-2 bg-white border border-zinc-200 rounded italic text-zinc-500 font-medium outline-none focus:border-primary text-xs"
                      />
                   </div>
                   <div className="px-1">
                      <span className="text-[9px] text-zinc-400 font-bold ">({sv.cantidad || 0} UNIDADES X {sv.dias || 1} DÍAS)</span>
                   </div>
                </div>
             </td>
             <td className="p-4"><input type="number" value={sv.cantidad} onChange={e => updateSv('cantidad', e.target.value)} className="w-16 text-center bg-transparent outline-none" /></td>
             <td className="p-4"><input type="number" value={sv.dias} onChange={e => updateSv('dias', e.target.value)} className="w-16 text-center bg-transparent outline-none" /></td>
             <td className="p-4 text-right">$ <input type="number" value={sv.precio_pactado} onChange={e => updateSv('precio_pactado', e.target.value)} className="w-24 text-right bg-transparent outline-none" /></td>
             <td className="p-4 text-right">$ <input type="number" value={sv.precio_dia_adicional} onChange={e => updateSv('precio_dia_adicional', e.target.value)} className="w-24 text-right bg-transparent outline-none" /></td>
             <td className="p-6 text-right text-primary font-black text-sm">$ {calculateLineTotal(sv).toLocaleString()}</td>
             <td className="p-6 text-center">
                <button
                   type="button"
                   onClick={() => setDeleteConfirm({ isOpen: true, type: 'service', index: idx })}
                   className="text-zinc-400 hover:text-red-600 transition-colors p-2 hover:bg-red-50 rounded-full"
                   title="Eliminar servicio"
                >
                   <span className="material-symbols-outlined text-[20px]">delete</span>
                </button>
             </td>
          </tr>
       );
    })}
  </>
);

export default QuotationServiceRows;
