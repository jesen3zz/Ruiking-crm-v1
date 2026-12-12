import mongoose from 'mongoose';

const piLineItemSchema = {
  lineId: { type: String },
  product: {
    type: mongoose.Schema.ObjectId,
    ref: 'Product',
    autopopulate: true,
  },
  productSnapshot: {
    name: String,
    price: Number,
    sku: String,
  },
  // Left Customer Zone (A ~ O)
  image: { type: String, default: '' },
  model: { type: String, default: '' },
  itemName: { type: String, required: true }, // Description (EN)
  description: { type: String, default: '' },
  specification: { type: String, default: '' },
  pkgL: { type: Number, default: 0 },
  pkgW: { type: Number, default: 0 },
  pkgH: { type: Number, default: 0 },
  cbmPerUnit: { type: Number, default: 0 },
  gwPerUnit: { type: Number, default: 0 },
  totalCbm: { type: Number, default: 0 },
  totalGw: { type: Number, default: 0 },
  unit: { type: String, default: 'Unit' },
  quantity: { type: Number, default: 1, required: true },
  price: { type: Number, required: true },
  total: { type: Number, required: true },

  // Right Internal Yellow Zone (P ~ V)
  categoryMajor: { type: String, default: '' },
  categoryMinor: { type: String, default: '' },
  supplyType: {
    type: String,
    enum: ['self_produced', 'outsourced'],
    default: 'self_produced',
  },
  supplierName: { type: String, default: '' },
  supplierModel: { type: String, default: '' },
  moq: { type: Number, default: 1 },
  purchasePriceRmb: { type: Number, default: 0 },
  suggestedPriceUsd: { type: Number, default: 0 },
};

const salesOrderSchema = new mongoose.Schema({
  removed: { type: Boolean, default: false },
  enabled: { type: Boolean, default: true },
  createdBy: { type: mongoose.Schema.ObjectId, ref: 'Admin', required: true, autopopulate: true },
  number: { type: Number, required: true },
  year: { type: Number, required: true },
  piCode: { type: String, default: '' }, // Custom PI No. like RKJL260720CZ-01
  version: { type: Number, default: 1 },
  sourceQuote: { type: mongoose.Schema.ObjectId, ref: 'Quote' },
  date: { type: Date, required: true },
  expiredDate: { type: Date, required: true },
  validDays: { type: Number, default: 15 },
  tradeTerm: {
    type: String,
    default: 'EXW: RUIKING Facility, No.19 Runke Road, Zhongxin Town, District, ZengCheng Guangzhou, China.',
  },
  exchangeRate: { type: Number, default: 7.2 },
  markupFactor: { type: Number, default: 1.1 },
  fromName: { type: String, default: '' },
  fromPhone: { type: String, default: '' },
  fromEmail: { type: String, default: '' },
  clientCode: { type: String, default: '' },
  client: {
    type: mongoose.Schema.ObjectId,
    ref: 'Client',
    required: true,
    autopopulate: true,
  },
  items: [piLineItemSchema],
  taxRate: { type: Number, default: 0 },
  subTotal: { type: Number, default: 0 },
  taxTotal: { type: Number, default: 0 },
  total: { type: Number, default: 0 },
  totalCbm: { type: Number, default: 0 },
  totalGw: { type: Number, default: 0 },
  currency: { type: String, default: 'USD', uppercase: true, required: true },
  discount: { type: Number, default: 0 },
  bankAccountId: { type: String, default: '' },
  bankAccountSnapshot: {
    id: { type: String, default: '' },
    label: { type: String, default: '' },
    currency: { type: String, default: '' },
    beneficiary: { type: String, default: '' },
    bankName: { type: String, default: '' },
    bankAddress: { type: String, default: '' },
    accountNo: { type: String, default: '' },
    swiftCode: { type: String, default: '' },
    notes: { type: String, default: '' },
  },
  depositPercent: { type: Number, default: 30 },
  depositAmount: { type: Number, default: 0 },
  depositConfirmed: { type: Boolean, default: false },
  depositPaidAmount: { type: Number, default: 0 },
  depositPaidAt: Date,
  depositRemark: { type: String, default: '' },
  balanceConfirmed: { type: Boolean, default: false },
  balancePaidAmount: { type: Number, default: 0 },
  balancePaidAt: Date,
  balanceRemark: { type: String, default: '' },
  productionReady: { type: Boolean, default: false },
  shippingTrackingNo: { type: String, default: '' },
  shippingCarrier: { type: String, default: '' },
  shippedAt: Date,
  customerConfirmedAt: Date,
  priority: {
    type: String,
    enum: ['urgent', 'high', 'normal', 'low'],
    default: 'normal',
  },
  status: {
    type: String,
    enum: [
      'draft',
      'pending',
      'confirmed',
      'in_production',
      'ready_to_ship',
      'balance_paid',
      'invoiced',
      'shipped',
      'delivered',
      'cancelled',
    ],
    default: 'draft',
  },
  notes: String,
  revisionNotes: { type: String, default: '' },
  followUpLogs: {
    type: [
      {
        content: { type: String, required: true },
        nextFollowDate: Date,
        createdByName: { type: String, default: '' },
        createdBy: { type: mongoose.Schema.ObjectId, ref: 'Admin' },
        createdAt: { type: Date, default: Date.now },
      },
    ],
    default: [],
  },
  convertedInvoice: { type: mongoose.Schema.ObjectId, ref: 'Invoice' },
  updated: { type: Date, default: Date.now },
  created: { type: Date, default: Date.now },
});

salesOrderSchema.plugin(require('mongoose-autopopulate'));

const SalesOrder = mongoose.model('SalesOrder', salesOrderSchema);
module.exports = SalesOrder;

export {};
