import mongoose from 'mongoose';

const fulfillmentTaskSchema = new mongoose.Schema({
  removed: {
    type: Boolean,
    default: false,
  },
  enabled: {
    type: Boolean,
    default: true,
  },
  taskNo: {
    type: String,
    required: true,
    index: true,
  },
  pi: {
    type: mongoose.Schema.ObjectId,
    ref: 'SalesOrder',
    required: true,
    index: true,
    autopopulate: true,
  },
  piNumber: {
    type: Number,
  },
  piVersion: {
    type: Number,
    default: 1,
  },
  piLineId: {
    type: String,
    index: true,
  },
  client: {
    type: mongoose.Schema.ObjectId,
    ref: 'Client',
    autopopulate: true,
  },
  clientName: {
    type: String,
    default: '',
  },
  salesOwner: {
    type: mongoose.Schema.ObjectId,
    ref: 'Admin',
    autopopulate: true,
  },
  createdBy: {
    type: mongoose.Schema.ObjectId,
    ref: 'Admin',
  },
  product: {
    type: mongoose.Schema.ObjectId,
    ref: 'Product',
    autopopulate: true,
  },
  itemName: {
    type: String,
    required: true,
  },
  description: {
    type: String,
    default: '',
  },
  supplyType: {
    type: String,
    enum: ['self_produced', 'outsourced'],
    default: 'self_produced',
  },
  supplierName: {
    type: String,
    default: '',
  },
  purchasePriceCny: {
    type: Number,
    default: 0,
  },
  quantity: {
    type: Number,
    required: true,
    default: 1,
  },
  unitPriceUsd: {
    type: Number,
    default: 0,
  },
  expectedReadyDate: Date,
  actualReadyDate: Date,
  status: {
    type: String,
    enum: ['pending', 'in_progress', 'ready', 'cancelled'],
    default: 'pending',
  },
  priority: {
    type: String,
    enum: ['urgent', 'high', 'normal', 'low'],
    default: 'normal',
  },
  changeAlert: {
    type: String,
    enum: ['none', 'added', 'qty_changed', 'removed'],
    default: 'none',
  },
  changeDetail: {
    type: String,
    default: '',
  },
  notes: {
    type: String,
    default: '',
  },
  updated: {
    type: Date,
    default: Date.now,
  },
  created: {
    type: Date,
    default: Date.now,
  },
});

fulfillmentTaskSchema.plugin(require('mongoose-autopopulate'));

const FulfillmentTask = mongoose.model('FulfillmentTask', fulfillmentTaskSchema);
module.exports = FulfillmentTask;

export {};
