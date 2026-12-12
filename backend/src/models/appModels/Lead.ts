import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  removed: {
    type: Boolean,
    default: false,
  },
  enabled: {
    type: Boolean,
    default: true,
  },

  client: {
    type: mongoose.Schema.ObjectId,
    ref: 'Client',
    autopopulate: true,
  },
  firstName: {
    type: String,
    required: true,
  },
  lastName: {
    type: String,
    default: '',
  },
  email: String,
  phone: String,
  company: String,
  jobTitle: String,
  address: String,
  country: String,
  status: {
    type: String,
    enum: ['new', 'reached', 'interested', 'not interested'],
    default: 'new',
  },
  notes: String,
  source: String,
  followUpLogs: {
    type: [
      {
        content: { type: String, required: true },
        nextFollowDate: Date,
        createdByName: { type: String, default: '' },
        createdAt: { type: Date, default: Date.now },
      },
    ],
    default: [],
  },
  createdBy: {
    type: mongoose.Schema.ObjectId,
    ref: 'Admin',
    autopopulate: { select: 'name surname email role' },
  },
  assigned: {
    type: mongoose.Schema.ObjectId,
    ref: 'Admin',
    autopopulate: { select: 'name surname email role' },
  },
  created: {
    type: Date,
    default: Date.now,
  },
  updated: {
    type: Date,
    default: Date.now,
  },
});

schema.plugin(require('mongoose-autopopulate'));

export interface ILead {
  _id?: string;
  removed?: boolean;
  enabled?: boolean;
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  company?: string;
  jobTitle?: string;
  address?: string;
  country?: string;
  status?: 'new' | 'reached' | 'interested' | 'not interested';
  notes?: string;
  source?: string;
  createdBy?: string | { _id: string };
  created?: Date;
  updated?: Date;
}

const Lead = mongoose.model<ILead>('Lead', schema);
module.exports = Lead;

export {};
