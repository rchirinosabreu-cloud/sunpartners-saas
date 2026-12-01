// Las pruebas que escriben datos solo corren contra una base cuyo nombre termina en _ci, _test o e2e.
// Así nadie las apunta por descuido a la base de producción o a la del demo.
const SAFE_NAME = /(_ci|_test|e2e)$/i;

const testDatabaseName = (url = process.env.DATABASE_URL) => {
  try {
    const name = decodeURIComponent(new URL(url).pathname.replace(/^\//, ''));
    return SAFE_NAME.test(name) ? name : null;
  } catch {
    return null;
  }
};

module.exports = { testDatabaseName };
