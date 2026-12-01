// Error de validación de tesorería: su mensaje se le muestra a la persona.
class TesoreriaError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

module.exports = { TesoreriaError };
