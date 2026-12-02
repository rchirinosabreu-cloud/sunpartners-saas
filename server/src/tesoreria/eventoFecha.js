// Fecha de un evento para tesorería: la que fijó tesorería o, si no, la de la cotización.
const fechaEventoDe = (quotation) => quotation?.tesoreriaFecha || quotation?.evento_inicio || null;
// Para filtrar eventos por su fecha de tesorería en una consulta.
const eventoEntre = (rango) => ({ OR: [{ tesoreriaFecha: rango }, { tesoreriaFecha: null, evento_inicio: rango }] });

module.exports = { fechaEventoDe, eventoEntre };
