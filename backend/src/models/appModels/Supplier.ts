import mongoose from 'mongoose';

const supplierSchema = new mongoose.Schema({
  removed: { type: Boolean, default: false },
  enabled: { type: Boolean, default: true },
  supplierCode: { type: String, trim: true, index: true },
  name: { type: String, required: true, trim: true },
  supplierType: {
    type: String,
    enum: ['outsourced', 'self_factory'],
    default: 'outsourced',
  },
  contactName: { type: String, default: '' },
  phone: { type: String, default: '' },
  wechat: { type: String, default: '' },
  address: { type: String, default: '' },
  paymentTerms: { type: String, default: '' },
  notes: { type: String, default: '' },
  createdBy: { type: mongoose.Schema.ObjectId, ref: 'Admin' },
  created: { type: Date, default: Date.now },
  updated: { type: Date, default: Date.now },
});

const Supplier = mongoose.model('Supplier', supplierSchema);
module.exports = Supplier;

export {};
