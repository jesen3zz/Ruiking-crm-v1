import mongoose from 'mongoose';

const activityLogSchema = new mongoose.Schema({
  removed: { type: Boolean, default: false },
  operator: { type: mongoose.Schema.ObjectId, ref: 'Admin', index: true },
  operatorName: { type: String, default: '系统' },
  operatorEmail: { type: String, default: '' },
  operatorRole: { type: String, default: 'owner' },
  module: {
    type: String,
    required: true,
    index: true,
  },
  action: { type: String, required: true },
  targetId: { type: String, default: '', index: true },
  piId: { type: String, default: '', index: true },
  targetLabel: { type: String, default: '' },
  detail: { type: String, default: '' },
  created: { type: Date, default: Date.now, index: true },
});

const ActivityLog = mongoose.model('ActivityLog', activityLogSchema);
module.exports = ActivityLog;

export {};
