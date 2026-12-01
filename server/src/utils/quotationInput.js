// La pantalla manda texto vacío cuando el cliente no tiene contactos; en la base eso es «sin contacto».
const contactIdOrNull = (value) => (value === '' || value === undefined || value === null ? null : value);

module.exports = { contactIdOrNull };
