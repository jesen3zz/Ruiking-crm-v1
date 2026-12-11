import mongoose from 'mongoose';

const productSupplierSubSchema = new mongoose.Schema(
  {
    supplier: { type: mongoose.Schema.ObjectId, ref: 'Supplier' },
    supplierName: { type: String, required: true, trim: true },
    supplierModel: { type: String, default: '', trim: true },
    moq: { type: Number, default: 1 },
    purchasePriceRmb: { type: Number, default: 0 },
    leadTimeDays: { type: Number, default: 15 },
    isDefault: { type: Boolean, default: false },
    notes: { type: String, default: '' },
  },
  { _id: true }
);

const productSchema = new mongoose.Schema({
  removed: { type: Boolean, default: false },
  enabled: { type: Boolean, default: true },

  // Core identity (aligned with RUIKING PI sheet)
  sku: { type: String, trim: true, index: true }, // Model, e.g. E3D-1A
  name: { type: String, required: true, trim: true }, // 中文品名或主名
  nameEn: { type: String, default: '', trim: true }, // Description, e.g. 4 tray Electric Convection Oven
  image: { type: String, default: '', trim: true }, // Product photo path/URL
  description: { type: String, default: '' }, // Legacy / English description alias

  // Detailed specifications (structured fields + composed multi-line EN + ZH)
  specFields: {
    type: [
      {
        label: { type: String, default: '' },
        value: { type: String, default: '' },
      },
    ],
    default: [],
  },
  specificationEn: { type: String, default: '' },
  specificationZh: { type: String, default: '' },

  // Category (Major & Minor)
  category: {
    type: mongoose.Schema.ObjectId,
    ref: 'ProductCategory',
    autopopulate: true,
  },
  categoryMajor: { type: String, default: '', trim: true }, // 大类，如 Bakery Equipment
  categoryMinor: { type: String, default: '', trim: true }, // 小类，如 Countertop Convection Oven

  // Packaging dimensions (mm) & weights (kg)
  pkgLengthMm: { type: Number, default: 0 },
  pkgWidthMm: { type: Number, default: 0 },
  pkgHeightMm: { type: Number, default: 0 },
  cbmPerUnit: { type: Number, default: 0 }, // Auto = L*W*H / 1e9
  gwPerUnitKg: { type: Number, default: 0 },
  nwPerUnitKg: { type: Number, default: 0 },

  // Supply & multi-supplier sourcing
  supplyType: {
    type: String,
    enum: ['self_produced', 'outsourced'],
    default: 'self_produced',
  },
  suppliers: {
    type: [productSupplierSubSchema],
    default: [],
  },

  // Pricing
  costPrice: { type: Number, default: 0 }, // Default purchase cost in RMB
  defaultExchangeRate: { type: Number, default: 7.2 },
  defaultMarkup: { type: Number, default: 1.1 },
  price: { type: Number, required: true, default: 0 }, // Suggested Unit Price (USD)
  moq: { type: Number, default: 1 },
  unit: { type: String, default: 'Unit' },
  hsCode: { type: String, default: '' },

  // Legacy compatibility fields
  stockQuantity: { type: Number, default: 999999 },
  reservedQuantity: { type: Number, default: 0 },
  minStock: { type: Number, default: 0 },
  taxRate: { type: Number, default: 0 },
  trackStock: { type: Boolean, default: false },
  allowBackorder: { type: Boolean, default: true },

  createdBy: { type: mongoose.Schema.ObjectId, ref: 'Admin' },
  created: { type: Date, default: Date.now },
  updated: { type: Date, default: Date.now },
});

productSchema.plugin(require('mongoose-autopopulate'));

productSchema.set('toJSON', { virtuals: true });
productSchema.set('toObject', { virtuals: true });

const Product = mongoose.model('Product', productSchema);
module.exports = Product;

export {};
