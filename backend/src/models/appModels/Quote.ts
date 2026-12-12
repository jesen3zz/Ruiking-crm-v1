import mongoose from 'mongoose';

const tradeLineItemSchema = {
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
  description: { type: String, default: '' }, // Legacy alias
  specification: { type: String, default: '' }, // Multi-line spec
  pkgL: { type: Number, default: 0 },
  pkgW: { type: Number, default: 0 },
  pkgH: { type: Number, default: 0 },
  cbmPerUnit: { type: Number, default: 0 },
  gwPerUnit: { type: Number, default: 0 },
  totalCbm: { type: Number, default: 0 },
  totalGw: { type: Number, default: 0 },
  unit: { type: String, default: 'Unit' },
  quantity: { type: Number, default: 1, required: true },
  price: { type: Number, required: true }, // Unit Price USD
  total: { type: Number, required: true }, // Total Price USD

  // Right Internal Yellow Zone (P ~ V, hidden in customer export)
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

const quoteSchema = new mongoose.Schema({
  removed: { type: Boolean, default: false },
  enabled: { type: Boolean, default: true },
  createdBy: { type: mongoose.Schema.ObjectId, ref: 'Admin', required: true, autopopulate: true },
  number: { type: Number, required: true },
  year: { type: Number, required: true },
  quoteCode: { type: String, default: '' },
  content: String,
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
  lead: {
    type: mongoose.Schema.ObjectId,
    ref: 'Lead',
    autopopulate: true,
  },
  items: [tradeLineItemSchema],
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
  status: {
    type: String,
    enum: ['draft', 'pending', 'sent', 'accepted', 'declined', 'expired'],
    default: 'draft',
  },
  pdf: String,
  notes: String,
  updated: { type: Date, default: Date.now },
  created: { type: Date, default: Date.now },
});

quoteSchema.plugin(require('mongoose-autopopulate'));

const Quote = mongoose.model('Quote', quoteSchema);
module.exports = Quote;

export {};
