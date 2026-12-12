const mongoose = require('mongoose');
const { buildScopeFilter } = require('@/middlewares/rbacScope');

import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from '@/types/common';

interface NotificationItem {
  id: string;
  level: 'error' | 'warning' | 'info' | 'success';
  category: string;
  title: string;
  description: string;
  link: string;
  createdAt: string;
}

const getMyNotifications = async (req: Request, res: Response) => {
  const admin = (req as AuthenticatedRequest).admin as any;
  const role: string = admin?.role || 'owner';
  const adminId = String(admin?._id || '');

  const SalesOrder = mongoose.model('SalesOrder');
  const FulfillmentTask = mongoose.model('FulfillmentTask');
  const Lead = mongoose.model('Lead');
  const ActivityLog = mongoose.model('ActivityLog');
  const WorkTask = mongoose.model('WorkTask');

  const items: NotificationItem[] = [];
  const now = new Date();
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);
  const threeDaysLater = new Date(now.getTime() + 3 * 24 * 3600 * 1000);
  const twoDaysAgo = new Date(now.getTime() - 48 * 3600 * 1000);

  const buildScoped = (modelName: string, extra: Record<string, unknown> = {}) => {
    const scope = buildScopeFilter(modelName, req);
    const clauses: Record<string, unknown>[] = [{ removed: false }];
    if (scope && Object.keys(scope).length > 0) clauses.push(scope);
    if (Object.keys(extra).length > 0) clauses.push(extra);
    return clauses.length === 1 ? clauses[0] : { $and: clauses };
  };

  // 0. Manager-assigned WorkTasks for current user (or all open tasks for owner)
  const openTasks: any[] = await WorkTask.find(
    buildScoped('WorkTask', { status: { $in: ['pending', 'in_progress'] } })
  )
    .sort({ updated: -1, created: -1 })
    .limit(50)
    .exec();

  for (const wt of openTasks) {
    const assigneeId = typeof wt.assignee === 'object' && wt.assignee ? String(wt.assignee._id) : String(wt.assignee || '');
    // For owner, highlight tasks assigned to them or urgent/overdue tasks
    const isMine = assigneeId === adminId;
    const isOverdue = wt.dueDate && new Date(wt.dueDate) < now;
    if (!isMine && role !== 'owner') continue;
    if (!isMine && role === 'owner' && !isOverdue && wt.priority !== 'urgent') continue;

    items.push({
      id: `wt-${wt._id}-${wt.status}`,
      level: isOverdue || wt.priority === 'urgent' ? 'error' : wt.status === 'pending' ? 'warning' : 'info',
      category: isMine ? '经理指派任务' : '指派任务追踪',
      title: `${wt.status === 'pending' ? '待接收任务' : '进行中任务'}：${wt.title}`,
      description: `${wt.taskNo} · 指派人：${wt.assignedBy?.name || '经理'}${wt.assignee?.name ? ` → ${wt.assignee.name}` : ''}${wt.dueDate ? ` · 截止 ${new Date(wt.dueDate).toISOString().slice(0, 10)}` : ''}`,
      link: '/todo',
      createdAt: (wt.updated || wt.created || now).toISOString(),
    });
  }

  // 1. Fulfillment alerts & newly pushed tasks (for merchandiser & owner)
  if (role === 'merchandiser' || role === 'owner') {
    const activeTasks: any[] = await FulfillmentTask.find(
      buildScoped('FulfillmentTask', { status: { $ne: 'cancelled' } })
    )
      .sort({ updated: -1, created: -1 })
      .limit(80)
      .exec();

    for (const t of activeTasks) {
      const piCode = t.pi
        ? t.pi.piCode || `PI-${t.pi.year}-${String(t.pi.number).padStart(4, '0')}`
        : '';
      const clientName = t.clientName || t.client?.name || '客户';
      const salesName = t.salesOwner?.name ? `（推送业务：${t.salesOwner.name}）` : '';

      if (t.changeAlert && t.changeAlert !== 'none') {
        items.push({
          id: `ft-alert-${t._id}-${t.piVersion || 1}`,
          level: 'error',
          category: 'PI 变更',
          title: `PI 改单变更待确认：${t.taskNo}`,
          description: `${clientName} · ${piCode} · ${t.changeDetail || t.itemName}`,
          link: '/fulfillment',
          createdAt: (t.updated || t.created || now).toISOString(),
        });
      } else if (t.status === 'pending') {
        items.push({
          id: `ft-new-${t._id}`,
          level: 'warning',
          category: '新推送任务',
          title: `收到新推送跟单任务：${t.taskNo}`,
          description: `${clientName} · ${piCode} · ${t.itemName} × ${t.quantity}${salesName}`,
          link: '/fulfillment',
          createdAt: (t.created || now).toISOString(),
        });
      }

      // Independent shipping due countdown alert for BOTH pending & in_progress tasks (<= 3 days or overdue)
      if (
        t.status !== 'ready' &&
        t.status !== 'cancelled' &&
        t.expectedReadyDate &&
        new Date(t.expectedReadyDate) <= threeDaysLater
      ) {
        const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        const dueObj = new Date(t.expectedReadyDate);
        const startOfDue = new Date(dueObj.getFullYear(), dueObj.getMonth(), dueObj.getDate()).getTime();
        const daysLeft = Math.round((startOfDue - startOfToday) / (24 * 3600 * 1000));
        const dueStr = dueObj.toISOString().slice(0, 10);

        let countdownTitle = '';
        let category = '3天内发货';
        let level: 'error' | 'warning' = 'warning';
        if (daysLeft < 0) {
          countdownTitle = `发货已逾期 ${Math.abs(daysLeft)} 天：${piCode || t.taskNo}`;
          category = '发货逾期';
          level = 'error';
        } else if (daysLeft === 0) {
          countdownTitle = `今天发货！请立即核对出货：${piCode || t.taskNo}`;
          category = '今日发货';
          level = 'error';
        } else if (daysLeft === 1) {
          countdownTitle = `还有 1 天发货：${piCode || t.taskNo}`;
          category = '明日发货';
          level = 'error';
        } else {
          countdownTitle = `还有 ${daysLeft} 天发货：${piCode || t.taskNo}`;
          category = `${daysLeft}天后发货`;
          level = 'warning';
        }

        items.push({
          id: `ft-due-${t._id}-${dueStr}-${daysLeft}`,
          level,
          category,
          title: countdownTitle,
          description: `客户：${clientName}${salesName} · ${t.itemName} × ${t.quantity}（预计交期 ${dueStr}）`,
          link: '/fulfillment',
          createdAt: (t.updated || t.created || now).toISOString(),
        });
      }
    }
  }

  // 2. Sales / Owner PI status & follow-up reminders
  if (role === 'sales' || role === 'owner') {
    const activePis: any[] = await SalesOrder.find(
      buildScoped('SalesOrder', { status: { $nin: ['shipped', 'delivered', 'cancelled'] } })
    )
      .sort({ updated: -1 })
      .limit(80)
      .exec();

    const myPiIds: string[] = [];

    for (const pi of activePis) {
      myPiIds.push(String(pi._id));
      const piCode = pi.piCode || `PI-${pi.year}-${String(pi.number).padStart(4, '0')}`;
      const clientName = pi.client?.name || '客户';

      if (pi.status === 'ready_to_ship') {
        items.push({
          id: `pi-ready-${pi._id}`,
          level: 'warning',
          category: '待收尾款',
          title: `跟单已备齐，请催收尾款：${piCode}`,
          description: `${clientName} · 总额 $${Number(pi.total || 0).toFixed(2)}`,
          link: `/salesorder?piId=${pi._id}`,
          createdAt: (pi.updated || pi.created || now).toISOString(),
        });
      } else if (pi.status === 'balance_paid' && !pi.convertedInvoice) {
        items.push({
          id: `pi-bal-${pi._id}`,
          level: 'info',
          category: '待开正式发票',
          title: `尾款已确认，可生成 Invoice：${piCode}`,
          description: `${clientName} · 总额 $${Number(pi.total || 0).toFixed(2)}`,
          link: `/salesorder?piId=${pi._id}`,
          createdAt: (pi.updated || pi.created || now).toISOString(),
        });
      } else if (pi.status === 'draft' || pi.status === 'pending') {
        items.push({
          id: `pi-draft-${pi._id}`,
          level: 'info',
          category: '待收定金',
          title: `PI 待确认定金并推跟单：${piCode}`,
          description: `${clientName} · 总额 ${Number(pi.total || 0).toFixed(2)} ${pi.currency || 'USD'}`,
          link: `/salesorder?piId=${pi._id}`,
          createdAt: (pi.updated || pi.created || now).toISOString(),
        });
      }

      // Check PI follow-up due date
      const latestLog = Array.isArray(pi.followUpLogs) ? pi.followUpLogs[0] : null;
      if (latestLog?.nextFollowDate && new Date(latestLog.nextFollowDate) <= endOfToday) {
        const dueDateStr = new Date(latestLog.nextFollowDate).toISOString().slice(0, 10);
        items.push({
          id: `pi-follow-${pi._id}-${dueDateStr}`,
          level: 'warning',
          category: '跟进到期',
          title: `PI 今日/逾期跟进提醒：${piCode}`,
          description: `${clientName} · 计划跟进日 ${dueDateStr} · 上次：${String(latestLog.content || '').slice(0, 50)}`,
          link: `/salesorder?piId=${pi._id}`,
          createdAt: (latestLog.createdAt || pi.updated || now).toISOString(),
        });
      }
    }

    // Lead follow-up due reminders
    const leads: any[] = await Lead.find(
      buildScoped('Lead', { status: { $ne: 'not interested' } })
    )
      .sort({ updated: -1 })
      .limit(80)
      .exec();

    for (const lead of leads) {
      const latestLog = Array.isArray(lead.followUpLogs) ? lead.followUpLogs[0] : null;
      if (latestLog?.nextFollowDate && new Date(latestLog.nextFollowDate) <= endOfToday) {
        const dueDateStr = new Date(latestLog.nextFollowDate).toISOString().slice(0, 10);
        const targetName = lead.client?.name || lead.company || lead.firstName || '线索';
        items.push({
          id: `lead-follow-${lead._id}-${dueDateStr}`,
          level: 'warning',
          category: '线索跟进',
          title: `线索跟进提醒：${targetName}`,
          description: `计划跟进日 ${dueDateStr} · 上次：${String(latestLog.content || '').slice(0, 50)}`,
          link: '/lead',
          createdAt: (latestLog.createdAt || lead.updated || now).toISOString(),
        });
      }
    }

    // Recent updates by OTHER teammates on my PIs (e.g., merchandiser finished production)
    if (myPiIds.length > 0) {
      const recentLogs: any[] = await ActivityLog.find({
        removed: false,
        piId: { $in: myPiIds },
        created: { $gte: twoDaysAgo },
        ...(admin?._id ? { operator: { $ne: admin._id } } : {}),
      })
        .sort({ created: -1 })
        .limit(15)
        .exec();

      for (const log of recentLogs) {
        items.push({
          id: `act-${log._id}`,
          level: 'success',
          category: '协作动态',
          title: `${log.operatorName || '同事'} ${log.action}`,
          description: `${log.targetLabel || ''}${log.detail ? ` · ${log.detail}` : ''}`,
          link: log.piId ? `/salesorder?piId=${log.piId}` : '/salesorder',
          createdAt: (log.created || now).toISOString(),
        });
      }
    }
  }

  // Sort: error > warning > success > info, then newest first
  const levelWeight: Record<string, number> = { error: 0, warning: 1, success: 2, info: 3 };
  items.sort((a, b) => {
    const wa = levelWeight[a.level] ?? 9;
    const wb = levelWeight[b.level] ?? 9;
    if (wa !== wb) return wa - wb;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  return res.status(200).json({
    success: true,
    result: {
      items: items.slice(0, 40),
      total: items.length,
    },
    message: '消息提醒加载成功',
  });
};

module.exports = { getMyNotifications };

export {};
