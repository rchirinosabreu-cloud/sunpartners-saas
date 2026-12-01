// Portal público de una cotización: lo que el cliente hace con su enlace secreto, sin iniciar sesión.
const prisma = require('../db');
const { PutObjectCommand } = require('@aws-sdk/client-s3');
const { s3Client, BUCKET_NAME } = require('../utils/s3Client');
const { includeAll } = require('../utils/quotationInclude');
const { checkAvailability } = require('../utils/quotationAvailability');

exports.getByHash = async (req, res) => {
  try {
    const { hash } = req.params;
    const quotation = await prisma.quotation.findUnique({
      where: { secureHash: hash },
      include: includeAll
    });

    if (!quotation) return res.status(404).json({ error: 'Cotización no válida o expirada' });

    // v60.9.1: Auto-detection of legacy corruption
    const materialsCount = Array.isArray(quotation.planning?.materiales) ? quotation.planning.materiales.length : 0;
    const isLegacyCorrupted = ['APROBADA', 'ENVIADA', 'EJECUCION'].includes(quotation.estado) &&
                              quotation.items.length === 0 &&
                              materialsCount > 0;

    res.json({ ...quotation, isLegacyCorrupted });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.approveByHash = async (req, res) => {
  try {
    const { hash } = req.params;
    const quotation = await prisma.quotation.findUnique({ where: { secureHash: hash }, include: { items: true } });

    if (!quotation) return res.status(404).json({ error: 'Cotización no encontrada' });

    const conflict = await checkAvailability(quotation.id);
    if (conflict) {
      return res.status(400).json({
        error: 'Disponibilidad Limitada',
        details: 'Lo sentimos, algunos elementos de esta propuesta ya no cuentan con stock suficiente para las fechas seleccionadas. Por favor, solicite una revisión para ajustar el equipamiento.'
      });
    }

    const updated = await prisma.quotation.update({
      where: { id: quotation.id },
      data: {
        estado: 'APROBADA',
        logs: {
          create: {
            message: 'Cotización APROBADA por el cliente vía portal público'
          }
        }
      }
    });

    res.json({ message: 'Cotización aprobada con éxito', status: 'APROBADA' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.rejectByHash = async (req, res) => {
  try {
    const { hash } = req.params;
    const { rejectionType, rejectionReason } = req.body;

    if (!rejectionType) return res.status(400).json({ error: 'El motivo de rechazo es obligatorio' });

    const quotation = await prisma.quotation.findUnique({ where: { secureHash: hash } });
    if (!quotation) return res.status(404).json({ error: 'Cotización no encontrada' });

    const updated = await prisma.quotation.update({
      where: { id: quotation.id },
      data: {
        estado: 'REVISION_SOLICITADA',
        rejectionType,
        rejectionReason,
        logs: {
          create: {
            message: `Cliente solicitó revisión. Motivo: ${rejectionType}. Detalle: ${rejectionReason || 'Ninguno'}`
          }
        }
      }
    });

    res.json({ message: 'Solicitud de revisión enviada', status: 'REVISION_SOLICITADA' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.formalizeByHash = async (req, res) => {
  try {
    const { hash } = req.params;
    const { sendByEmail } = req.body;
    const file = req.file;

    if (!file && sendByEmail !== 'true') {
      return res.status(400).json({ error: 'Debes cargar el archivo o seleccionar envío por correo.' });
    }

    const quotation = await prisma.quotation.findUnique({
      where: { secureHash: hash },
      include: { client: true }
    });

    if (!quotation) return res.status(404).json({ error: 'Cotización no encontrada' });

    let purchaseOrderUrl = null;
    let purchaseOrderKey = null;
    let newStatus = 'ACCEPTED_PENDING_OC';
    let logMessage = 'El cliente confirmó la propuesta. Quedó pendiente el envío de la OC por correo.';

    if (file) {
      // v34.1: Upload to Railway S3 Bucket (spacious-basketcase)
      const key = `purchase_orders/${Date.now()}_${file.originalname}`;

      await s3Client.send(new PutObjectCommand({
        Bucket: BUCKET_NAME,
        Key: key,
        Body: file.buffer,
        ContentType: file.mimetype
      }));

      purchaseOrderKey = key;
      purchaseOrderUrl = `${(process.env.AWS_ENDPOINT_URL || 'https://t3.storageapi.dev').replace(/\/$/, '')}/${BUCKET_NAME}/${key}`;
      newStatus = 'APROBADA';
      logMessage = 'El cliente aceptó la propuesta y cargó la Orden de Compra. Estado confirmado como APROBADA.';
    }

    const updated = await prisma.quotation.update({
      where: { id: quotation.id },
      data: {
        estado: newStatus,
        purchaseOrderUrl,
        purchaseOrderKey,
        logs: {
          create: {
            message: logMessage
          }
        }
      }
    });

    // Lógica de Notificación (Mock)
    console.log(`[EMAIL NOTIFICATION] ¡Actualización de Propuesta! El cliente ${quotation.client.razon_social} ha ${file ? 'subido la OC' : 'confirmado envío por correo'} para la cotización #Q-${quotation.id.substring(0,6).toUpperCase()}. Nuevo estado: ${newStatus}`);

    res.json({
      message: file
        ? 'Orden de Compra cargada con éxito. Su propuesta ha sido aprobada.'
        : 'Propuesta confirmada. Quedamos a la espera de tu documento por correo.',
      status: newStatus,
      purchaseOrderUrl
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
