const mongoose = require('mongoose');
const createCRUDController = require('@/controllers/middlewaresControllers/createCRUDController');
const { buildScopeFilter } = require('@/middlewares/rbacScope');
const { logActivity } = require('@/services/auditLogger');
const { publishRealtimeEvent } = require('@/services/realtimeBus');

import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from '@/types/common';

const ROLE_CN: Record<string, string> = {
  owner: '外贸经理',
  sales: '普通业务员',
  merchandiser: '跟单/采购员',
};

const PRIORITY_CN: Record<string, string> = {
  low: '低',
  normal: '普通',
  high: '重要',
  urgent: '紧急',
};

const STATUS_CN: Record<string, string> = {
  pending: '待接收',
  in_progress: '处理中',
  done: '已完成',
  cancelled: '已取消',
};

function resolveRef(val: any): string | undefined {
  if (!val) return undefined;
  if (typeof val === 'object' && val._id) return String(val._id);
  const str = String(val).trim();
  return str || undefined;
}

function modelController() {
  const Model = mongoose.model('WorkTask');
  const AdminModel = mongoose.model('Admin');
  const methods = createCRUDController('WorkTask');

  // Manager assigns a new task to a sales rep or merchandiser
  methods.create = async (req: Request, res: Response) => {
    const admin = (req as AuthenticatedRequest).admin as any;
    if ((admin?.role || 'owner') !== 'owner') {
      return res.status(403).json({
        success: false,
        result: null,
        message: '仅外贸经理可以指派任务',
      });
    }

    const body = req.body || {};
    const title = String(body.title || '').trim();
    const assigneeId = resolveRef(body.assignee);
    if (!title) {
      return res.status(400).json({ success: false, result: null, message: '请填写任务标题' });
    }
    if (!assigneeId || !mongoose.isValidObjectId(assigneeId)) {
      return res.status(400).json({ success: false, result: null, message: '请选择指派对象（业务员或跟单员）' });
    }

    const assigneeDoc: any = await AdminModel.findOne({ _id: assigneeId, removed: false })
      .select('name email role')
      .exec();
    if (!assigneeDoc) {
      return res.status(404).json({ success: false, result: null, message: '未找到被指派的团队成员' });
    }

    const year = new Date().getFullYear();
    const count = await Model.countDocuments({ removed: false });
    const taskNo = `WT-${year}-${String(count + 1).padStart(4, '0')}`;
    const priority = ['low', 'normal', 'high', 'urgent'].includes(body.priority)
      ? body.priority
      : 'normal';

    const relatedClientId = resolveRef(body.relatedClient);
    const relatedPiId = resolveRef(body.relatedPi);
    const dueDate = body.dueDate ? new Date(body.dueDate) : undefined;
    const now = new Date();

    const assignDetail = [
      `指派给 ${assigneeDoc.name}（${ROLE_CN[assigneeDoc.role] || assigneeDoc.role}）`,
      `优先级：${PRIORITY_CN[priority]}`,
      dueDate ? `截止：${dueDate.toISOString().slice(0, 10)}` : '',
      body.description ? `要求：${String(body.description).trim().slice(0, 100)}` : '',
    ]
      .filter(Boolean)
      .join('；');

    const createdDoc = await new Model({
      removed: false,
      enabled: true,
      taskNo,
      title,
      description: String(body.description || '').trim(),
      priority,
      status: 'pending',
      assignee: assigneeDoc._id,
      assignedBy: admin._id,
      createdBy: admin._id,
      relatedClient:
        relatedClientId && mongoose.isValidObjectId(relatedClientId) ? relatedClientId : undefined,
      relatedPi: relatedPiId && mongoose.isValidObjectId(relatedPiId) ? relatedPiId : undefined,
      dueDate,
      history: [
        {
          action: '指派任务',
          operator: admin._id,
          operatorName: admin.name || '外贸经理',
          operatorRole: admin.role || 'owner',
          detail: assignDetail,
          createdAt: now,
        },
      ],
      created: now,
      updated: now,
    }).save();

    const populated = await Model.findById(createdDoc._id).exec();

    await logActivity(req, {
      module: 'task',
      action: '外贸经理指派任务',
      targetId: String(createdDoc._id),
      piId: relatedPiId || '',
      targetLabel: `${taskNo} · ${title}`,
      detail: assignDetail,
    });

    publishRealtimeEvent({
      module: 'task',
      action: '收到外贸经理指派的新任务',
      title: `经理 ${admin.name || '外贸经理'} 指派了新任务`,
      detail: `${taskNo} · ${title}${dueDate ? `（截止 ${dueDate.toISOString().slice(0, 10)}）` : ''}`,
      targetId: String(createdDoc._id),
      targetLabel: `${taskNo} · ${title}`,
      link: '/todo',
      level: priority === 'urgent' || priority === 'high' ? 'warning' : 'info',
      operatorId: String(admin._id),
      operatorName: admin.name || '外贸经理',
      operatorRole: admin.role || 'owner',
      targetRoles: ['owner'],
      targetUserIds: [String(assigneeDoc._id)],
    });

    return res.status(200).json({
      success: true,
      result: populated,
      message: `任务已指派给 ${assigneeDoc.name}`,
    });
  };

  // Manager edits or reassigns a task
  methods.update = async (req: Request, res: Response) => {
    const admin = (req as AuthenticatedRequest).admin as any;
    if ((admin?.role || 'owner') !== 'owner') {
      return res.status(403).json({
        success: false,
        result: null,
        message: '仅外贸经理可以修改/转派任务，执行人请使用状态流转操作',
      });
    }

    const existing: any = await Model.findOne({ _id: req.params.id, removed: false }).exec();
    if (!existing) {
      return res.status(404).json({ success: false, result: null, message: '未找到该任务' });
    }

    const body = req.body || {};
    const updates: Record<string, unknown> = { updated: new Date() };
    const changeNotes: string[] = [];

    if (body.title !== undefined && String(body.title).trim()) {
      updates.title = String(body.title).trim();
    }
    if (body.description !== undefined) {
      updates.description = String(body.description || '').trim();
    }
    if (body.priority && ['low', 'normal', 'high', 'urgent'].includes(body.priority)) {
      if (body.priority !== existing.priority) {
        changeNotes.push(`优先级→${PRIORITY_CN[body.priority]}`);
      }
      updates.priority = body.priority;
    }
    if (body.dueDate !== undefined) {
      updates.dueDate = body.dueDate ? new Date(body.dueDate) : null;
      changeNotes.push(body.dueDate ? `截止日→${new Date(body.dueDate).toISOString().slice(0, 10)}` : '清除截止日');
    }

    let newAssigneeId = resolveRef(existing.assignee);
    const requestedAssignee = resolveRef(body.assignee);
    if (requestedAssignee && mongoose.isValidObjectId(requestedAssignee) && requestedAssignee !== newAssigneeId) {
      const targetUser: any = await AdminModel.findOne({ _id: requestedAssignee, removed: false })
        .select('name role')
        .exec();
      if (targetUser) {
        updates.assignee = targetUser._id;
        newAssigneeId = String(targetUser._id);
        changeNotes.push(`转派给 ${targetUser.name}（${ROLE_CN[targetUser.role] || targetUser.role}）`);
      }
    }

    const relatedClientId = resolveRef(body.relatedClient);
    if (body.relatedClient !== undefined) {
      updates.relatedClient =
        relatedClientId && mongoose.isValidObjectId(relatedClientId) ? relatedClientId : null;
    }
    const relatedPiId = resolveRef(body.relatedPi);
    if (body.relatedPi !== undefined) {
      updates.relatedPi = relatedPiId && mongoose.isValidObjectId(relatedPiId) ? relatedPiId : null;
    }

    const detail = changeNotes.length > 0 ? changeNotes.join('；') : '更新任务内容';
    const historyEntry = {
      action: '修改/转派任务',
      operator: admin._id,
      operatorName: admin.name || '外贸经理',
      operatorRole: admin.role || 'owner',
      detail,
      createdAt: new Date(),
    };

    const updated = await Model.findOneAndUpdate(
      { _id: existing._id },
      { $set: updates, $push: { history: { $each: [historyEntry], $position: 0 } } },
      { new: true }
    ).exec();

    await logActivity(req, {
      module: 'task',
      action: '修改/转派任务',
      targetId: String(existing._id),
      targetLabel: `${existing.taskNo} · ${updates.title || existing.title}`,
      detail,
    });

    if (newAssigneeId) {
      publishRealtimeEvent({
        module: 'task',
        action: '任务已更新/转派',
        title: `经理 ${admin.name || '外贸经理'} 更新了指派任务`,
        detail: `${existing.taskNo} · ${updates.title || existing.title}（${detail}）`,
        targetId: String(existing._id),
        link: '/todo',
        level: 'info',
        operatorId: String(admin._id),
        operatorName: admin.name || '外贸经理',
        targetRoles: ['owner'],
        targetUserIds: [newAssigneeId],
      });
    }

    return res.status(200).json({
      success: true,
      result: updated,
      message: '任务已更新并留痕',
    });
  };

  // Assignee or Manager updates task execution status / logs progress / completes task
  methods.updateStatus = async (req: Request, res: Response) => {
    const admin = (req as AuthenticatedRequest).admin as any;
    const scopeFilter = buildScopeFilter('WorkTask', req);
    const andClauses: Record<string, unknown>[] = [{ _id: req.params.id, removed: false }];
    if (scopeFilter && Object.keys(scopeFilter).length > 0) andClauses.push(scopeFilter);
    const query = andClauses.length === 1 ? andClauses[0] : { $and: andClauses };

    const existing: any = await Model.findOne(query).exec();
    if (!existing) {
      return res.status(404).json({ success: false, result: null, message: '未找到该任务或无权限操作' });
    }

    const { status, note = '' } = req.body || {};
    if (status && !['pending', 'in_progress', 'done', 'cancelled'].includes(status)) {
      return res.status(400).json({ success: false, result: null, message: '无效的任务状态' });
    }

    const updates: Record<string, unknown> = { updated: new Date() };
    const nextStatus = status || existing.status;
    updates.status = nextStatus;

    if (nextStatus === 'in_progress' && !existing.startedAt) {
      updates.startedAt = new Date();
    }
    if (nextStatus === 'done') {
      updates.completedAt = new Date();
    }
    if (String(note || '').trim()) {
      updates.completionNote = String(note).trim();
    }

    const actionText =
      nextStatus === 'done'
        ? '完成指派任务'
        : nextStatus === 'in_progress' && existing.status === 'pending'
        ? '接收并开始处理任务'
        : nextStatus === 'cancelled'
        ? '取消指派任务'
        : '汇报任务进展';

    const detail = [
      status ? `状态→${STATUS_CN[nextStatus] || nextStatus}` : '',
      String(note || '').trim() ? `说明：${String(note).trim()}` : '',
    ]
      .filter(Boolean)
      .join('；');

    const historyEntry = {
      action: actionText,
      operator: admin?._id,
      operatorName: admin?.name || '成员',
      operatorRole: admin?.role || '',
      detail,
      createdAt: new Date(),
    };

    const updated = await Model.findOneAndUpdate(
      { _id: existing._id },
      { $set: updates, $push: { history: { $each: [historyEntry], $position: 0 } } },
      { new: true }
    ).exec();

    await logActivity(req, {
      module: 'task',
      action: actionText,
      targetId: String(existing._id),
      targetLabel: `${existing.taskNo} · ${existing.title}`,
      detail,
    });

    const assigneeId = resolveRef(existing.assignee);
    const assignedById = resolveRef(existing.assignedBy);
    const notifyUsers = [assigneeId, assignedById].filter(Boolean) as string[];

    publishRealtimeEvent({
      module: 'task',
      action: actionText,
      title: `${admin?.name || '成员'} ${actionText}`,
      detail: `${existing.taskNo} · ${existing.title}${detail ? `（${detail}）` : ''}`,
      targetId: String(existing._id),
      link: '/todo',
      level: nextStatus === 'done' ? 'success' : 'info',
      operatorId: admin?._id ? String(admin._id) : '',
      operatorName: admin?.name || '',
      targetRoles: ['owner'],
      targetUserIds: notifyUsers,
    });

    return res.status(200).json({
      success: true,
      result: updated,
      message: `${actionText}成功`,
    });
  };

  methods.delete = async (req: Request, res: Response) => {
    const admin = (req as AuthenticatedRequest).admin as any;
    if ((admin?.role || 'owner') !== 'owner') {
      return res.status(403).json({ success: false, result: null, message: '仅外贸经理可以删除任务' });
    }
    const result: any = await Model.findOneAndUpdate(
      { _id: req.params.id, removed: false },
      { $set: { removed: true, updated: new Date() } },
      { new: true }
    ).exec();
    if (!result) {
      return res.status(404).json({ success: false, result: null, message: '未找到该任务' });
    }
    await logActivity(req, {
      module: 'task',
      action: '删除指派任务',
      targetId: String(result._id),
      targetLabel: `${result.taskNo} · ${result.title}`,
      detail: '外贸经理删除了该任务',
    });
    return res.status(200).json({ success: true, result, message: '任务已删除' });
  };

  return methods;
}

module.exports = modelController();

export {};
