// Disponibilidad de bodega para una cotización: qué artículos hacen falta y si chocan con otras en las mismas fechas.
const prisma = require('../db');

async function resolveWarehouseRequirements(items) {
  const requirements = {};

  async function resolve(entity, multiplier, visited) {
    // entity can be a QuotationItem, a Composition, or an Inventory_Commercial

    // 1. Check if it's a direct warehouse link
    if (entity.warehouseItemId) {
      const qty = (entity.quantity || 1) * multiplier;
      requirements[entity.warehouseItemId] = (requirements[entity.warehouseItemId] || 0) + qty;
      return;
    }

    // 2. Check for local compositions (One-shot or overridden)
    // IMPORTANT: If it's a QuotationItem and has compositions, we use those INSTEAD of the catalog recipe.
    if (entity.compositions && entity.compositions.length > 0) {
      for (const comp of entity.compositions) {
        await resolve(comp, (entity.cantidad || entity.quantity || 1) * multiplier, visited);
      }
      return; // Stop here if we used local overrides
    }

    // 3. Check if it points to a catalog item (either via inventoryId or componentCatalogItemId)
    const catalogId = entity.inventoryId || entity.componentCatalogItemId;
    if (catalogId) {
      if (visited.has(catalogId)) return; // Prevent infinite loops
      visited.add(catalogId);

      const catalogItem = await prisma.inventory_Commercial.findUnique({
        where: { id: catalogId },
        include: { compositions: true }
      });

      if (catalogItem && !catalogItem.isExternal) {
        if (catalogItem.compositions && catalogItem.compositions.length > 0) {
          for (const comp of catalogItem.compositions) {
            await resolve(comp, (entity.cantidad || entity.quantity || 1) * multiplier, visited);
          }
        } else if (catalogItem.bodegaId) {
          const qty = (entity.cantidad || entity.quantity || 1) * multiplier;
          requirements[catalogItem.bodegaId] = (requirements[catalogItem.bodegaId] || 0) + qty;
        }
      }
      visited.delete(catalogId);
      return;
    }
  }

  for (const item of items) {
    if (item.isExternal) continue;
    await resolve(item, 1, new Set());
  }

  return requirements;
}

async function checkAvailability(quotationId) {
  const q = await prisma.quotation.findUnique({
    where: { id: quotationId },
    include: {
      items: {
        include: {
          compositions: true,
          inventory: { include: { compositions: true } }
        }
      }
    }
  });

  const start = q.montaje_inicio;
  const end = q.desmontaje_fin;

  const overlaps = await prisma.quotation.findMany({
    where: {
      id: { not: quotationId },
      estado: { in: ['APROBADA', 'EJECUCION', 'CONFIRMED'] },
      archivedAt: null,
      OR: [
        { montaje_inicio: { lte: end }, desmontaje_fin: { gte: start } }
      ]
    },
    include: {
      items: {
        include: {
          compositions: true,
          inventory: { include: { compositions: true } }
        }
      }
    }
  });

  // Calculate committed stock by Warehouse Item
  const committed = {};
  for (const overlap of overlaps) {
    const reqs = await resolveWarehouseRequirements(overlap.items);
    for (const [id, qty] of Object.entries(reqs)) {
      committed[id] = (committed[id] || 0) + qty;
    }
  }

  // Check requirements for current quotation
  const needed = await resolveWarehouseRequirements(q.items);
  const conflicts = [];

  for (const [warehouseId, neededQty] of Object.entries(needed)) {
    const warehouseItem = await prisma.inventory_Bodega.findUnique({ where: { id: warehouseId } });
    const totalStock = (warehouseItem.claseA || 0) + (warehouseItem.claseB || 0);
    const alreadyCommitted = committed[warehouseId] || 0;

    if (alreadyCommitted + neededQty > totalStock) {
      // v69.0: Differentiate between Physical Stock Deficit and Overlap Conflict
      const motivo = neededQty > totalStock
        ? "Déficit físico en bodega"
        : "Conflicto por cruce de fechas";

      conflicts.push({
        inventoryItemId: warehouseId,
        productName: warehouseItem.nombre,
        available: totalStock - alreadyCommitted,
        needed: neededQty,
        deficit: (alreadyCommitted + neededQty) - totalStock,
        motivo
      });
    }
  }

  return conflicts.length > 0 ? conflicts : null;
}

module.exports = { resolveWarehouseRequirements, checkAvailability };
