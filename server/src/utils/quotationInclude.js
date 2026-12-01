// Todo lo que acompaña a una cotización cuando se lee completa.
const includeAll = {
  client: { include: { contacts: true } },
  clientContact: true,
  consultant: { select: { id: true, nombre: true, email: true, fotoPerfilUrl: true } },
  items: { include: { inventory: { include: { compositions: { include: { warehouseItem: true, componentCatalogItem: true } } } }, compositions: { include: { warehouseItem: true, componentCatalogItem: true } } } },
  services: true,
  planning: true,
  logs: { include: { user: true }, orderBy: { createdAt: 'desc' } }
};

module.exports = { includeAll };
