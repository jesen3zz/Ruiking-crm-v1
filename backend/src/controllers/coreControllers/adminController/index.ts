const mongoose = require('mongoose');
const { generate: uniqueId } = require('shortid');
const createUserController = require('@/controllers/middlewaresControllers/createUserController');
const { logActivity } = require('@/services/auditLogger');

import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from '@/types/common';

const baseController = createUserController('Admin');

const list = async (req: Request, res: Response) => {
  const Admin = mongoose.model('Admin');
  const users = await Admin.find({ removed: false }).sort({ created: -1 }).exec();
  return res.status(200).json({
    success: true,
    result: users,
    message: 'Successfully listed team members',
  });
};

const create = async (req: Request, res: Response) => {
  const Admin = mongoose.model('Admin');
  const AdminPassword = mongoose.model('AdminPassword');

  const { name, surname = '', email, password, role = 'sales', enabled = true } = req.body || {};

  if (!name || !email || !password) {
    return res.status(400).json({
      success: false,
      result: null,
      message: '请填写姓名、邮箱和初始密码',
    });
  }

  if (!['owner', 'sales', 'merchandiser'].includes(role)) {
    return res.status(400).json({
      success: false,
      result: null,
      message: '角色无效，请选择外贸经理、普通业务员或跟单员',
    });
  }

  const normalizedEmail = String(email).toLowerCase().trim();
  const existing = await Admin.findOne({ email: normalizedEmail, removed: false }).exec();
  if (existing) {
    return res.status(400).json({
      success: false,
      result: null,
      message: '该邮箱已存在，请更换邮箱',
    });
  }

  const newUser = await new Admin({
    name: String(name).trim(),
    surname: String(surname || '').trim(),
    email: normalizedEmail,
    role,
    enabled: Boolean(enabled),
    removed: false,
  }).save();

  const salt = uniqueId();
  const passwordDoc = new AdminPassword();
  const passwordHash = passwordDoc.generateHash(salt, String(password));

  await new AdminPassword({
    user: newUser._id,
    password: passwordHash,
    salt,
    emailVerified: true,
    removed: false,
  }).save();

  await logActivity(req, {
    module: 'admin',
    action: '新增团队成员',
    targetId: String(newUser._id),
    targetLabel: `${newUser.name} (${newUser.email})`,
    detail: `分配角色：${role}`,
  });

  return res.status(200).json({
    success: true,
    result: newUser,
    message: '成员创建成功',
  });
};

const update = async (req: Request, res: Response) => {
  const Admin = mongoose.model('Admin');
  const { name, surname, role, enabled } = req.body || {};
  const updates: Record<string, unknown> = {};
  if (name !== undefined) updates.name = String(name).trim();
  if (surname !== undefined) updates.surname = String(surname).trim();
  if (role !== undefined) {
    if (!['owner', 'sales', 'merchandiser'].includes(role)) {
      return res.status(400).json({ success: false, result: null, message: '角色无效' });
    }
    updates.role = role;
  }
  if (enabled !== undefined) updates.enabled = Boolean(enabled);

  const result = await Admin.findOneAndUpdate(
    { _id: req.params.id, removed: false },
    { $set: updates },
    { new: true }
  ).exec();

  if (!result) {
    return res.status(404).json({ success: false, result: null, message: '成员不存在' });
  }

  await logActivity(req, {
    module: 'admin',
    action: '修改成员权限',
    targetId: String(result._id),
    targetLabel: `${result.name} (${result.email})`,
    detail: `角色：${result.role}，状态：${result.enabled ? '启用' : '停用'}`,
  });

  return res.status(200).json({
    success: true,
    result,
    message: '成员信息已更新',
  });
};

const remove = async (req: Request, res: Response) => {
  const Admin = mongoose.model('Admin');
  const currentId = String((req as AuthenticatedRequest).admin?._id || '');
  if (currentId === String(req.params.id)) {
    return res.status(400).json({
      success: false,
      result: null,
      message: '不能删除当前登录的管理员账号',
    });
  }

  const result = await Admin.findOneAndUpdate(
    { _id: req.params.id, removed: false },
    { $set: { removed: true, enabled: false } },
    { new: true }
  ).exec();

  if (!result) {
    return res.status(404).json({ success: false, result: null, message: '成员不存在' });
  }

  return res.status(200).json({
    success: true,
    result,
    message: '成员已删除',
  });
};

module.exports = {
  ...baseController,
  list,
  create,
  update,
  delete: remove,
};

export {};
