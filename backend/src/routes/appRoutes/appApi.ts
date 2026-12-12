const express = require('express');
const { catchErrors } = require('@/handlers/errorHandlers');
const { requireRoles } = require('@/middlewares/rbacScope');

import type { Request, Response } from 'express';

const router = express.Router();

const appControllers = require('@/controllers/appControllers');
const { routesList } = require('@/models/utils');

const SALES_ONLY_ENTITIES = new Set(['lead', 'quote']);

const routerApp = (
  entity: string,
  controller: Record<string, (req: Request, res: Response) => any>
) => {
  const guard = SALES_ONLY_ENTITIES.has(entity)
    ? [requireRoles('owner', 'sales')]
    : [];

  router.route(`/${entity}/create`).post(...guard, catchErrors(controller['create']));
  router.route(`/${entity}/read/:id`).get(...guard, catchErrors(controller['read']));
  router.route(`/${entity}/update/:id`).patch(...guard, catchErrors(controller['update']));
  router.route(`/${entity}/delete/:id`).delete(...guard, catchErrors(controller['delete']));
  router.route(`/${entity}/search`).get(...guard, catchErrors(controller['search']));
  router.route(`/${entity}/list`).get(...guard, catchErrors(controller['list']));
  router.route(`/${entity}/listAll`).get(...guard, catchErrors(controller['listAll']));
  router.route(`/${entity}/filter`).get(...guard, catchErrors(controller['filter']));
  router.route(`/${entity}/summary`).get(...guard, catchErrors(controller['summary']));

  if (entity === 'invoice' || entity === 'quote' || entity === 'payment') {
    router.route(`/${entity}/mail`).post(...guard, catchErrors(controller['mail']));
  }

  if (entity === 'quote') {
    router
      .route(`/${entity}/convert/:id`)
      .get(requireRoles('owner', 'sales'), catchErrors(controller['convert']))
      .post(requireRoles('owner', 'sales'), catchErrors(controller['convert']));
    router
      .route(`/${entity}/export-excel/:id`)
      .get(requireRoles('owner', 'sales'), catchErrors(controller['exportExcel']));
    router
      .route(`/${entity}/export-pdf/:id`)
      .get(requireRoles('owner', 'sales'), catchErrors(controller['exportPdf']));
  }
};

const SKIPPED_ENTITIES = new Set(['pos', 'posorder', 'posshift', 'postable', 'posloyalty']);

routesList.forEach(({ entity, controllerName }: { entity: string; controllerName: string }) => {
  if (SKIPPED_ENTITIES.has(entity)) return;
  const controller = appControllers[controllerName];
  if (controller) {
    routerApp(entity, controller);
  }
});

// Lead follow-up logs
const leadCtrl = appControllers.leadController;
if (leadCtrl?.addFollowUp) {
  router
    .route('/lead/followup/:id')
    .post(requireRoles('owner', 'sales'), catchErrors(leadCtrl.addFollowUp));
}

// Commercial Invoice RUIKING PDF export (hydrates full specs/images from source PI if linked)
const { generateTradePdfBuffer } = require('@/services/piPdfExport');
const mongoose = require('mongoose');
const { buildScopeFilter } = require('@/middlewares/rbacScope');
router.route('/invoice/export-trade-pdf/:id').get(
  requireRoles('owner', 'sales', 'merchandiser'),
  catchErrors(async (req: Request, res: Response) => {
    const Invoice = mongoose.model('Invoice');
    const SalesOrder = mongoose.model('SalesOrder');
    const scope = buildScopeFilter('Invoice', req);
    const inv: any = await Invoice.findOne({
      $and: [{ _id: req.params.id, removed: false }, scope],
    }).exec();
    if (!inv) {
      return res.status(404).json({ success: false, result: null, message: '未找到该正式发票' });
    }
    const sourcePi: any = await SalesOrder.findOne({
      convertedInvoice: inv._id,
      removed: false,
    }).exec();

    const mergedDoc = sourcePi
      ? {
          ...sourcePi.toObject(),
          number: inv.number,
          year: inv.year,
          date: inv.date,
          notes: inv.notes || sourcePi.notes,
        }
      : {
          ...inv.toObject(),
          items: (inv.items || []).map((it: any) => ({
            ...it,
            image: it.product?.image || '',
            model: it.product?.sku || '',
            specification: it.description || it.product?.specificationEn || '',
            pkgL: it.product?.pkgLengthMm || 0,
            pkgW: it.product?.pkgWidthMm || 0,
            pkgH: it.product?.pkgHeightMm || 0,
            cbmPerUnit: it.product?.cbmPerUnit || 0,
            gwPerUnit: it.product?.gwPerUnitKg || 0,
          })),
        };

    const buffer = await generateTradePdfBuffer(mergedDoc, 'COMMERCIAL INVOICE');
    const fileName = `INV-${inv.year}-${String(inv.number).padStart(4, '0')}_CommercialInvoice.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(fileName)}"`);
    res.send(buffer);
  })
);

// Client Excel bulk import & per-client follow-up progress
const clientCtrl = appControllers.clientController;
if (clientCtrl) {
  router
    .route('/client/import-template')
    .get(requireRoles('owner', 'sales'), catchErrors(clientCtrl.downloadTemplate));
  router.route('/client/import-excel').post(requireRoles('owner', 'sales'), clientCtrl.importExcel);
  router
    .route('/client/progress-board')
    .get(requireRoles('owner', 'sales'), catchErrors(clientCtrl.progressBoard));
  router
    .route('/client/progress/:id')
    .get(requireRoles('owner', 'sales'), catchErrors(clientCtrl.getClientProgress));
}

// Product image upload & Excel bulk import
const prodCtrl = appControllers.productController;
if (prodCtrl) {
  router.route('/product/upload-image').post(prodCtrl.uploadImage);
  router.route('/product/import-template').get(catchErrors(prodCtrl.downloadTemplate));
  router.route('/product/import-excel').post(prodCtrl.importExcel);
}

// Custom routes for Proforma Invoice (SalesOrder)
const piCtrl = appControllers.salesOrderController;
router
  .route('/salesorder/confirm/:id')
  .post(requireRoles('owner', 'sales'), catchErrors(piCtrl.confirm));
router
  .route('/salesorder/confirm-deposit/:id')
  .post(requireRoles('owner', 'sales', 'merchandiser'), catchErrors(piCtrl.confirmDeposit));
router
  .route('/salesorder/confirm-balance/:id')
  .post(requireRoles('owner', 'sales', 'merchandiser'), catchErrors(piCtrl.confirmBalance));
router
  .route('/salesorder/convert/:id')
  .get(requireRoles('owner', 'sales', 'merchandiser'), catchErrors(piCtrl.convert))
  .post(requireRoles('owner', 'sales', 'merchandiser'), catchErrors(piCtrl.convert));
router
  .route('/salesorder/export-excel/:id')
  .get(requireRoles('owner', 'sales', 'merchandiser'), catchErrors(piCtrl.exportExcel));
router
  .route('/salesorder/export-pdf/:id')
  .get(requireRoles('owner', 'sales', 'merchandiser'), catchErrors(piCtrl.exportPdf));
router
  .route('/salesorder/export-packing-list/:id')
  .get(requireRoles('owner', 'sales', 'merchandiser'), catchErrors(piCtrl.exportPackingListPdf));
router
  .route('/salesorder/list-with-progress')
  .get(requireRoles('owner', 'sales', 'merchandiser'), catchErrors(piCtrl.listWithProgress));
router
  .route('/salesorder/progress/:id')
  .get(requireRoles('owner', 'sales', 'merchandiser'), catchErrors(piCtrl.getProgress));
router
  .route('/salesorder/mark-shipped/:id')
  .post(requireRoles('owner', 'sales', 'merchandiser'), catchErrors(piCtrl.markShipped));
router
  .route('/salesorder/followup/:id')
  .post(requireRoles('owner', 'sales'), catchErrors(piCtrl.addFollowUp));
router
  .route('/salesorder/priority/:id')
  .post(requireRoles('owner'), catchErrors(piCtrl.updatePriority));
router.route('/salesorder/mail').post(catchErrors(piCtrl.mail));

// Custom routes for FulfillmentTask (跟单工作台)
const ftCtrl = appControllers.fulfillmentTaskController;
if (ftCtrl) {
  router
    .route('/fulfillmenttask/ack-change/:id')
    .post(requireRoles('owner', 'merchandiser'), catchErrors(ftCtrl.ackChange));
  router
    .route('/fulfillmenttask/export-excel')
    .get(requireRoles('owner', 'sales', 'merchandiser'), catchErrors(ftCtrl.exportExcel));
  router
    .route('/fulfillmenttask/export-workorder/:id')
    .get(requireRoles('owner', 'sales', 'merchandiser'), catchErrors(ftCtrl.exportWorkOrderPdf));
}

// Custom routes for WorkTask (外贸经理指派任务 & 执行状态溯源)
const workTaskCtrl = appControllers.workTaskController;
if (workTaskCtrl?.updateStatus) {
  router
    .route('/worktask/status/:id')
    .post(requireRoles('owner', 'sales', 'merchandiser'), catchErrors(workTaskCtrl.updateStatus));
}

// Personal role-scoped notifications (与我相关的消息提醒)
const notificationCtrl = require('@/controllers/coreControllers/notificationController');
const { handleSseStream } = require('@/services/realtimeBus');
router
  .route('/notification/my')
  .get(requireRoles('owner', 'sales', 'merchandiser'), catchErrors(notificationCtrl.getMyNotifications));
router
  .route('/events/stream')
  .get(requireRoles('owner', 'sales', 'merchandiser'), handleSseStream);

module.exports = router;

export {};
