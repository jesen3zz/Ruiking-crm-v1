const mongoose = require('mongoose');

const Model = mongoose.model('Invoice');
const ModelPayment = mongoose.model('Payment');
const stockService = require('@/services/stockService');
const { logActivity } = require('@/services/auditLogger');

const resolveProductRef = (item: { product?: { _id: string } | string }) => {
  const ref = item.product;
  return typeof ref === 'object' && ref ? ref._id : ref;
};

import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from '@/types/common';

const remove = async (req: Request, res: Response) => {
  const deletedInvoice = await Model.findOneAndUpdate(
    {
      _id: req.params.id,
      removed: false,
    },
    {
      $set: {
        removed: true,
      },
    }
  ).exec();

  if (!deletedInvoice) {
    return res.status(404).json({
      success: false,
      result: null,
      message: 'Invoice not found',
    });
  }

  // Reverse stock based on the invoice status at deletion time.
  // Draft invoices reserved stock (release it); confirmed invoices deducted stock (restore it).
  const items = deletedInvoice.items || [];
  for (const item of items) {
    const productRef = resolveProductRef(item);
    if (productRef && item.quantity) {
      try {
        if (deletedInvoice.status === 'draft') {
          await stockService.releaseStock({
            productId: productRef,
            quantity: item.quantity,
            reference: deletedInvoice._id.toString(),
            referenceModel: 'Invoice',
            notes: `Stock reservation released (invoice deleted) ${deletedInvoice.number || deletedInvoice._id}`,
            createdBy: (req as AuthenticatedRequest).admin?._id,
          });
        } else {
          await stockService.restoreStock({
            productId: productRef,
            quantity: item.quantity,
            reference: deletedInvoice._id.toString(),
            referenceModel: 'Invoice',
            notes: `Stock restored (invoice deleted) ${deletedInvoice.number || deletedInvoice._id}`,
            createdBy: (req as AuthenticatedRequest).admin?._id,
          });
        }
      } catch (error: unknown) {
        const err = error as { message?: string };
        // Stock reversal failures should not block invoice deletion; record and continue.
        console.error('Stock reversal failed on invoice delete:', err?.message);
      }
    }
  }

  const paymentsInvoices = await ModelPayment.updateMany(
    { invoice: deletedInvoice._id },
    { $set: { removed: true } }
  );

  // Unlink source PI so clicking "看发票" will never 404 and PI can regenerate Invoice cleanly
  const SalesOrderModel = mongoose.model('SalesOrder');
  const linkedPi: any = await SalesOrderModel.findOne({
    convertedInvoice: deletedInvoice._id,
    removed: false,
  }).exec();
  if (linkedPi) {
    const fallbackStatus = linkedPi.balanceConfirmed
      ? 'balance_paid'
      : linkedPi.productionReady
      ? 'ready_to_ship'
      : 'confirmed';
    await SalesOrderModel.findByIdAndUpdate(linkedPi._id, {
      $unset: { convertedInvoice: '' },
      $set: { status: fallbackStatus, updated: new Date() },
    }).exec();
  }

  await logActivity(req, {
    module: 'invoice',
    action: '作废删除正式发票',
    targetId: String(deletedInvoice._id),
    piId: linkedPi ? String(linkedPi._id) : '',
    targetLabel: `INV-${deletedInvoice.year}-${String(deletedInvoice.number).padStart(4, '0')}`,
    detail: linkedPi
      ? `已自动解除与 PI (${linkedPi.piCode || linkedPi.number}) 的绑定，允许重新生成正式发票`
      : '已作废删除正式发票',
  });

  return res.status(200).json({
    success: true,
    result: deletedInvoice,
    message: '正式发票已作废删除，关联 PI 已解除绑定',
  });
};

module.exports = remove;

export {};
