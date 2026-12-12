import mongoose from 'mongoose';

const taskHistorySchema = new mongoose.Schema(
  {
    action: { type: String, required: true },
    operator: { type: mongoose.Schema.ObjectId, ref: 'Admin' },
    operatorName: { type: String, default: '' },
    operatorRole: { type: String, default: '' },
    detail: { type: String, default: '' },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const workTaskSchema = new mongoose.Schema({
  removed: { type: Boolean, default: false },
  enabled: { type: Boolean, default: true },
  taskNo: { type: String, required: true, index: true },
  title: { type: String, required: true, trim: true },
  description: { type: String, default: '' },
  priority: {
    type: String,
    enum: ['low', 'normal', 'high', 'urgent'],
    default: 'normal',
  },
  status: {
    type: String,
    enum: ['pending', 'in_progress', 'done', 'cancelled'],
    default: 'pending',
  },
  assignee: {
    type: mongoose.Schema.ObjectId,
    ref: 'Admin',
    required: true,
    index: true,
    autopopulate: { select: 'name surname email role' },
  },
  assignedBy: {
    type: mongoose.Schema.ObjectId,
    ref: 'Admin',
    required: true,
    autopopulate: { select: 'name surname email role' },
  },
  createdBy: {
    type: mongoose.Schema.ObjectId,
    ref: 'Admin',
    autopopulate: { select: 'name surname email role' },
  },
  relatedClient: {
    type: mongoose.Schema.ObjectId,
    ref: 'Client',
    autopopulate: { select: 'name country' },
  },
  relatedPi: {
    type: mongoose.Schema.ObjectId,
    ref: 'SalesOrder',
    autopopulate: { select: 'piCode number year status' },
  },
  dueDate: Date,
  startedAt: Date,
  completedAt: Date,
  completionNote: { type: String, default: '' },
  history: {
    type: [taskHistorySchema],
    default: [],
  },
  created: { type: Date, default: Date.now },
  updated: { type: Date, default: Date.now },
});

workTaskSchema.plugin(require('mongoose-autopopulate'));

const WorkTask = mongoose.model('WorkTask', workTaskSchema);
module.exports = WorkTask;

export {};
