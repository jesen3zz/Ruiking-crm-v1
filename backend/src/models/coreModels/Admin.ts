import mongoose from 'mongoose';
const Schema = mongoose.Schema;

export type UserRole = 'owner' | 'sales' | 'merchandiser';

const adminSchema = new Schema({
  removed: {
    type: Boolean,
    default: false,
  },
  enabled: {
    type: Boolean,
    default: true,
  },

  email: {
    type: String,
    lowercase: true,
    trim: true,
    required: true,
  },
  name: { type: String, required: true },
  surname: { type: String, default: '' },
  photo: {
    type: String,
    trim: true,
  },
  created: {
    type: Date,
    default: Date.now,
  },
  role: {
    type: String,
    default: 'sales',
    enum: ['owner', 'sales', 'merchandiser'],
  },
});

export interface IAdmin {
  _id?: string;
  removed?: boolean;
  enabled?: boolean;
  email: string;
  name: string;
  surname?: string;
  photo?: string;
  created?: Date;
  role?: UserRole;
}

const Admin = mongoose.model<IAdmin>('Admin', adminSchema);
module.exports = Admin;

export {};
