import { useState, useEffect, useCallback, useMemo } from 'react';
import { useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import {
  Card,
  Table,
  Tabs,
  Tag,
  Button,
  Space,
  Modal,
  Form,
  Input,
  Select,
  DatePicker,
  Row,
  Col,
  Statistic,
  Badge,
  Drawer,
  Timeline,
  Descriptions,
  Popconfirm,
  Typography,
  Empty,
  Alert,
} from 'antd';
import {
  PlusOutlined,
  ReloadOutlined,
  CheckCircleOutlined,
  PlayCircleOutlined,
  HistoryOutlined,
  EditOutlined,
  DeleteOutlined,
  SendOutlined,
  ClockCircleOutlined,
  ExclamationCircleOutlined,
  ArrowRightOutlined,
  UserOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { selectCurrentAdmin } from '@/redux/auth/selectors';
import { tradeGet, tradePost, tradePatch, tradeDelete } from '@/request/tradeApi';
import { useRealtimeRefresh } from '@/realtime/tradeRealtime';

const { Text } = Typography;

const PRIORITY_META: Record<string, { label: string; color: string }> = {
  low: { label: '低', color: 'default' },
  normal: { label: '普通', color: 'blue' },
  high: { label: '重要', color: 'orange' },
  urgent: { label: '紧急', color: 'red' },
};

const STATUS_META: Record<string, { label: string; color: string }> = {
  pending: { label: '待接收', color: 'orange' },
  in_progress: { label: '处理中', color: 'processing' },
  done: { label: '已完成', color: 'green' },
  cancelled: { label: '已取消', color: 'default' },
};

const ROLE_META: Record<string, { label: string; color: string }> = {
  owner: { label: '外贸经理', color: 'purple' },
  sales: { label: '业务员', color: 'blue' },
  merchandiser: { label: '跟单/采购', color: 'orange' },
};

const LEVEL_COLOR: Record<string, string> = {
  error: 'red',
  warning: 'orange',
  success: 'green',
  info: 'blue',
};

export default function MyTodoPage() {
  const navigate = useNavigate();
  const currentAdmin: any = useSelector(selectCurrentAdmin);
  const role: string = currentAdmin?.role || 'owner';
  const isOwner = role === 'owner';

  const [workTasks, setWorkTasks] = useState<any[]>([]);
  const [bizTodos, setBizTodos] = useState<any[]>([]);
  const [teamUsers, setTeamUsers] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [pis, setPis] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const [activeTab, setActiveTab] = useState('assigned');
  const [assigneeFilter, setAssigneeFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('open');
  const [keyword, setKeyword] = useState('');

  // Manager create / edit task modal
  const [taskModal, setTaskModal] = useState<{ open: boolean; editing: any }>({
    open: false,
    editing: null,
  });
  const [taskForm] = Form.useForm();
  const [savingTask, setSavingTask] = useState(false);

  // Progress / Complete modal
  const [progressModal, setProgressModal] = useState<{
    open: boolean;
    task: any;
    targetStatus: 'in_progress' | 'done';
  }>({ open: false, task: null, targetStatus: 'done' });
  const [progressForm] = Form.useForm();
  const [savingProgress, setSavingProgress] = useState(false);

  // Traceability history drawer
  const [historyDrawer, setHistoryDrawer] = useState<{ open: boolean; task: any }>({
    open: false,
    task: null,
  });

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [wtRes, notifRes]: any[] = await Promise.all([
        tradeGet('worktask/list?items=100&sortBy=updated&sortValue=-1'),
        tradeGet('notification/my'),
      ]);
      const wtList = wtRes?.success && Array.isArray(wtRes.result) ? wtRes.result : [];
      setWorkTasks(wtList);

      const notifItems =
        notifRes?.success && Array.isArray(notifRes.result?.items) ? notifRes.result.items : [];
      // Keep system business todos separate from WorkTask entries (wt-*) to avoid duplicates
      setBizTodos(notifItems.filter((it: any) => !String(it.id || '').startsWith('wt-')));

      // Refresh drawer if open
      setHistoryDrawer((prev) => {
        if (!prev.open || !prev.task?._id) return prev;
        const fresh = wtList.find((x: any) => x._id === prev.task._id);
        return fresh ? { open: true, task: fresh } : prev;
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  useRealtimeRefresh(['*'], fetchAll);

  // Load team members, clients & PIs for manager assignment dropdowns
  useEffect(() => {
    if (!isOwner) return;
    Promise.all([
      tradeGet('admin/list'),
      tradeGet('client/list?items=100'),
      tradeGet('salesorder/list-with-progress'),
    ]).then(([uRes, cRes, pRes]: any[]) => {
      if (uRes?.success && Array.isArray(uRes.result)) {
        setTeamUsers(uRes.result.filter((u: any) => u.enabled !== false));
      }
      if (cRes?.success && Array.isArray(cRes.result)) {
        setClients(cRes.result);
      }
      if (pRes?.success && Array.isArray(pRes.result)) {
        setPis(pRes.result);
      }
    });
  }, [isOwner]);

  const openAssignModal = (editingTask: any = null) => {
    setTaskModal({ open: true, editing: editingTask });
    taskForm.resetFields();
    if (editingTask) {
      taskForm.setFieldsValue({
        title: editingTask.title,
        description: editingTask.description,
        priority: editingTask.priority || 'normal',
        assignee:
          typeof editingTask.assignee === 'object' ? editingTask.assignee?._id : editingTask.assignee,
        relatedClient:
          typeof editingTask.relatedClient === 'object'
            ? editingTask.relatedClient?._id
            : editingTask.relatedClient,
        relatedPi:
          typeof editingTask.relatedPi === 'object'
            ? editingTask.relatedPi?._id
            : editingTask.relatedPi,
        dueDate: editingTask.dueDate ? dayjs(editingTask.dueDate) : null,
      });
    } else {
      taskForm.setFieldsValue({ priority: 'normal' });
    }
  };

  const handleSaveTask = async () => {
    const values = await taskForm.validateFields();
    setSavingTask(true);
    try {
      const payload = {
        ...values,
        dueDate: values.dueDate ? values.dueDate.toISOString() : null,
      };
      const res = taskModal.editing
        ? await tradePatch(`worktask/update/${taskModal.editing._id}`, payload)
        : await tradePost('worktask/create', payload);
      if (res?.success) {
        setTaskModal({ open: false, editing: null });
        fetchAll();
      }
    } finally {
      setSavingTask(false);
    }
  };

  const handleQuickStart = async (task: any) => {
    const res = await tradePost(`worktask/status/${task._id}`, {
      status: 'in_progress',
      note: '已接收任务，开始处理',
    });
    if (res?.success) fetchAll();
  };

  const openProgressModal = (task: any, targetStatus: 'in_progress' | 'done') => {
    progressForm.resetFields();
    progressForm.setFieldsValue({
      status: targetStatus,
      note: '',
    });
    setProgressModal({ open: true, task, targetStatus });
  };

  const handleSubmitProgress = async () => {
    if (!progressModal.task) return;
    const values = await progressForm.validateFields();
    setSavingProgress(true);
    try {
      const res = await tradePost(`worktask/status/${progressModal.task._id}`, values);
      if (res?.success) {
        setProgressModal({ open: false, task: null, targetStatus: 'done' });
        fetchAll();
      }
    } finally {
      setSavingProgress(false);
    }
  };

  const handleDeleteTask = async (id: string) => {
    const res = await tradeDelete(`worktask/delete/${id}`);
    if (res?.success) fetchAll();
  };

  const stats = useMemo(() => {
    const now = Date.now();
    const openTasks = workTasks.filter((t) => ['pending', 'in_progress'].includes(t.status));
    const pendingTasks = workTasks.filter((t) => t.status === 'pending');
    const doneTasks = workTasks.filter((t) => t.status === 'done');
    const urgentOrOverdue = openTasks.filter(
      (t) =>
        t.priority === 'urgent' ||
        (t.dueDate && new Date(t.dueDate).getTime() < now)
    );
    return {
      openCount: openTasks.length,
      pendingCount: pendingTasks.length,
      doneCount: doneTasks.length,
      urgentCount: urgentOrOverdue.length + bizTodos.filter((b) => b.level === 'error').length,
      bizCount: bizTodos.length,
    };
  }, [workTasks, bizTodos]);

  const filteredTasks = useMemo(() => {
    return workTasks
      .filter((t) => {
        if (statusFilter === 'open' && !['pending', 'in_progress'].includes(t.status)) return false;
        if (statusFilter === 'done' && t.status !== 'done') return false;
        if (statusFilter === 'pending' && t.status !== 'pending') return false;
        if (isOwner && assigneeFilter) {
          const aid = typeof t.assignee === 'object' ? t.assignee?._id : t.assignee;
          if (String(aid || '') !== assigneeFilter) return false;
        }
        if (keyword.trim()) {
          const kw = keyword.trim().toLowerCase();
          const hit =
            String(t.taskNo || '').toLowerCase().includes(kw) ||
            String(t.title || '').toLowerCase().includes(kw) ||
            String(t.description || '').toLowerCase().includes(kw) ||
            String(t.assignee?.name || '').toLowerCase().includes(kw) ||
            String(t.relatedClient?.name || '').toLowerCase().includes(kw) ||
            String(t.relatedPi?.piCode || '').toLowerCase().includes(kw);
          if (!hit) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const order: Record<string, number> = { pending: 0, in_progress: 1, done: 2, cancelled: 3 };
        const oa = order[a.status] ?? 9;
        const ob = order[b.status] ?? 9;
        if (oa !== ob) return oa - ob;
        return new Date(b.updated || b.created || 0).getTime() - new Date(a.updated || a.created || 0).getTime();
      });
  }, [workTasks, statusFilter, assigneeFilter, isOwner, keyword]);

  const taskColumns = [
    {
      title: '任务编号 / 标题',
      key: 'title',
      width: 280,
      render: (_: any, r: any) => {
        const pm = PRIORITY_META[r.priority] || PRIORITY_META.normal;
        const isPending = r.status === 'pending';
        return (
          <div>
            <Space size={4} wrap>
              <Text strong>{r.taskNo}</Text>
              <Tag color={pm.color} style={{ margin: 0 }}>
                {pm.label}
              </Tag>
              {isPending && (
                <Tag color="orange" style={{ margin: 0, fontWeight: 600 }}>
                  <span className="ruiking-pulse-dot" />
                  新指派
                </Tag>
              )}
            </Space>
            <div style={{ fontWeight: 600, marginTop: 4 }}>{r.title}</div>
            {r.description && (
              <Text type="secondary" style={{ fontSize: 12, display: 'block', marginTop: 2 }}>
                {r.description}
              </Text>
            )}
          </div>
        );
      },
    },
    {
      title: '指派人 → 执行人',
      key: 'people',
      width: 190,
      render: (_: any, r: any) => {
        const roleMeta = ROLE_META[r.assignee?.role] || { label: r.assignee?.role || '', color: 'default' };
        return (
          <div style={{ fontSize: 12 }}>
            <div>
              <Text type="secondary">指派：</Text>
              <Text strong>{r.assignedBy?.name || '经理'}</Text>
            </div>
            <div style={{ marginTop: 4 }}>
              <Text type="secondary">执行：</Text>
              <Tag color={roleMeta.color} icon={<UserOutlined />} style={{ margin: 0 }}>
                {r.assignee?.name || '-'} ({roleMeta.label})
              </Tag>
            </div>
          </div>
        );
      },
    },
    {
      title: '关联客户 / PI',
      key: 'related',
      width: 170,
      render: (_: any, r: any) => (
        <div style={{ fontSize: 12 }}>
          {r.relatedClient?.name ? (
            <div>
              客户：
              <Button
                type="link"
                size="small"
                style={{ padding: 0, height: 'auto' }}
                onClick={() => navigate('/customer')}
              >
                {r.relatedClient.name}
              </Button>
            </div>
          ) : null}
          {r.relatedPi ? (
            <div>
              PI：
              <Button
                type="link"
                size="small"
                style={{ padding: 0, height: 'auto' }}
                onClick={() => navigate(`/salesorder?piId=${r.relatedPi._id}`)}
              >
                {r.relatedPi.piCode || `PI-${r.relatedPi.year}-${r.relatedPi.number}`}
              </Button>
            </div>
          ) : null}
          {!r.relatedClient && !r.relatedPi && <Text type="secondary">-</Text>}
        </div>
      ),
    },
    {
      title: '状态 / 截止时间',
      key: 'status',
      width: 155,
      render: (_: any, r: any) => {
        const sm = STATUS_META[r.status] || { label: r.status, color: 'default' };
        const isOverdue =
          r.dueDate &&
          ['pending', 'in_progress'].includes(r.status) &&
          dayjs(r.dueDate).endOf('day').isBefore(dayjs());
        return (
          <div>
            <Tag color={sm.color}>{sm.label}</Tag>
            {r.dueDate && (
              <div style={{ fontSize: 12, marginTop: 4 }}>
                截止：{dayjs(r.dueDate).format('YYYY-MM-DD')}
                {isOverdue && (
                  <div>
                    <Tag color="red" style={{ marginTop: 2 }}>
                      已逾期
                    </Tag>
                  </div>
                )}
              </div>
            )}
            {r.completedAt && (
              <div style={{ fontSize: 11, color: '#52c41a', marginTop: 2 }}>
                完成于 {dayjs(r.completedAt).format('MM-DD HH:mm')}
              </div>
            )}
          </div>
        );
      },
    },
    {
      title: '最新执行反馈',
      dataIndex: 'completionNote',
      ellipsis: true,
      render: (v: string) => <Text type="secondary">{v || '-'}</Text>,
    },
    {
      title: '操作与溯源',
      key: 'actions',
      width: 280,
      fixed: 'right' as const,
      render: (_: any, r: any) => {
        const isOpen = ['pending', 'in_progress'].includes(r.status);
        return (
          <Space wrap size={[6, 6]}>
            {r.status === 'pending' && (
              <Button
                size="small"
                type="primary"
                icon={<PlayCircleOutlined />}
                onClick={() => handleQuickStart(r)}
              >
                接收开始
              </Button>
            )}
            {isOpen && (
              <Button
                size="small"
                style={{ borderColor: '#52c41a', color: '#52c41a' }}
                icon={<CheckCircleOutlined />}
                onClick={() => openProgressModal(r, 'done')}
              >
                汇报 / 完成
              </Button>
            )}
            <Button
              size="small"
              icon={<HistoryOutlined />}
              onClick={() => setHistoryDrawer({ open: true, task: r })}
            >
              溯源 ({(r.history || []).length})
            </Button>
            {isOwner && (
              <>
                <Button size="small" icon={<EditOutlined />} onClick={() => openAssignModal(r)} />
                <Popconfirm title="确定删除该指派任务？" onConfirm={() => handleDeleteTask(r._id)}>
                  <Button size="small" danger icon={<DeleteOutlined />} />
                </Popconfirm>
              </>
            )}
          </Space>
        );
      },
    },
  ];

  const bizColumns = [
    {
      title: '待办类型',
      dataIndex: 'category',
      width: 130,
      render: (cat: string, r: any) => (
        <Tag color={LEVEL_COLOR[r.level] || 'blue'}>
          {r.level === 'error' || r.level === 'warning' ? (
            <span className={`ruiking-pulse-dot${r.level === 'error' ? ' ruiking-pulse-dot-red' : ''}`} />
          ) : null}
          {cat}
        </Tag>
      ),
    },
    {
      title: '待办事项',
      dataIndex: 'title',
      width: 280,
      render: (v: string) => <Text strong>{v}</Text>,
    },
    {
      title: '详情说明',
      dataIndex: 'description',
      render: (v: string) => <Text type="secondary">{v || '-'}</Text>,
    },
    {
      title: '时间',
      dataIndex: 'createdAt',
      width: 140,
      render: (d: string) => (d ? dayjs(d).format('MM-DD HH:mm') : '-'),
    },
    {
      title: '操作',
      key: 'go',
      width: 110,
      render: (_: any, r: any) => (
        <Button
          size="small"
          type="primary"
          icon={<ArrowRightOutlined />}
          onClick={() => r.link && navigate(r.link)}
        >
          去处理
        </Button>
      ),
    },
  ];

  return (
    <div style={{ padding: '20px 24px' }}>
      {/* KPI Overview */}
      <Row gutter={[14, 14]} style={{ marginBottom: 16 }}>
        <Col xs={12} sm={6}>
          <Card
            size="small"
            hoverable
            onClick={() => {
              setActiveTab('assigned');
              setStatusFilter('open');
            }}
            style={{
              borderColor: stats.openCount > 0 ? '#fa8c16' : undefined,
              background: stats.openCount > 0 ? 'var(--rk-warn-card-bg, #fff7e6)' : undefined,
            }}
          >
            <Statistic
              title={isOwner ? '进行中指派任务（全队）' : '经理指派给我的待办'}
              value={stats.openCount}
              suffix="项"
              prefix={<SendOutlined style={{ color: '#fa8c16' }} />}
              valueStyle={{ color: '#fa8c16', fontWeight: 700 }}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card size="small" hoverable onClick={() => setActiveTab('business')}>
            <Statistic
              title="业务自动待办事项"
              value={stats.bizCount}
              suffix="项"
              prefix={<ClockCircleOutlined style={{ color: '#14b8a6' }} />}
              valueStyle={{ color: '#14b8a6', fontWeight: 700 }}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card
            size="small"
            style={{
              borderColor: stats.urgentCount > 0 ? '#ff4d4f' : undefined,
              background: stats.urgentCount > 0 ? 'var(--rk-err-card-bg, #fff1f0)' : undefined,
            }}
          >
            <Statistic
              title="紧急 / 已逾期事项"
              value={stats.urgentCount}
              suffix="项"
              prefix={<ExclamationCircleOutlined style={{ color: '#ff4d4f' }} />}
              valueStyle={{ color: '#ff4d4f', fontWeight: 700 }}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card
            size="small"
            hoverable
            onClick={() => {
              setActiveTab('assigned');
              setStatusFilter('done');
            }}
          >
            <Statistic
              title="已完成指派任务"
              value={stats.doneCount}
              suffix="项"
              prefix={<CheckCircleOutlined style={{ color: '#52c41a' }} />}
              valueStyle={{ color: '#52c41a', fontWeight: 700 }}
            />
          </Card>
        </Col>
      </Row>

      <Card
        title={
          <Space wrap>
            <span>我的待办与任务指派中心</span>
            <Tag color={ROLE_META[role]?.color || 'blue'}>
              {isOwner
                ? '外贸经理 · 可向业务员 / 跟单员指派任务并全程溯源'
                : `${ROLE_META[role]?.label || ''} · 实时汇总指派任务与业务待办`}
            </Tag>
          </Space>
        }
        extra={
          <Space wrap>
            {isOwner && (
              <Button type="primary" icon={<PlusOutlined />} onClick={() => openAssignModal(null)}>
                指派新任务给业务 / 跟单
              </Button>
            )}
            <Button icon={<ReloadOutlined />} loading={loading} onClick={fetchAll}>
              刷新
            </Button>
          </Space>
        }
      >
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 14 }}
          message="所有外贸经理指派的任务都会实时推送提醒给对应业务员或跟单员，并且每一次指派、转派、接收、汇报与完成都会自动写入【任务溯源时间轴】及全站【操作日志】。"
        />

        <Tabs
          activeKey={activeTab}
          onChange={setActiveTab}
          items={[
            {
              key: 'assigned',
              label: (
                <Badge count={stats.openCount} offset={[8, 0]} size="small" color="#fa8c16">
                  <span style={{ fontWeight: 600 }}>
                    {isOwner ? '经理指派任务追踪' : '经理指派给我的任务'}
                  </span>
                </Badge>
              ),
              children: (
                <>
                  <Space wrap style={{ marginBottom: 12 }}>
                    <Input.Search
                      allowClear
                      placeholder="搜任务编号 / 标题 / 执行人 / 客户 / PI..."
                      style={{ width: 260 }}
                      value={keyword}
                      onChange={(e) => setKeyword(e.target.value)}
                    />
                    <Select
                      style={{ width: 150 }}
                      value={statusFilter}
                      onChange={setStatusFilter}
                      options={[
                        { value: 'open', label: '待处理（待接收+进行中）' },
                        { value: 'pending', label: '仅看新指派（待接收）' },
                        { value: 'done', label: '已完成' },
                        { value: 'all', label: '全部状态' },
                      ]}
                    />
                    {isOwner && (
                      <Select
                        allowClear
                        placeholder="按执行人筛选（全部）"
                        style={{ width: 185 }}
                        value={assigneeFilter || undefined}
                        onChange={(v) => setAssigneeFilter(v || '')}
                        options={teamUsers.map((u: any) => ({
                          value: u._id,
                          label: `${u.name} (${ROLE_META[u.role]?.label || u.role})`,
                        }))}
                      />
                    )}
                  </Space>
                  <Table
                    rowKey="_id"
                    loading={loading}
                    columns={taskColumns}
                    dataSource={filteredTasks}
                    rowClassName={(r: any) => {
                      if (r.status === 'done' || r.status === 'cancelled') return '';
                      if (
                        r.priority === 'urgent' ||
                        (r.dueDate && dayjs(r.dueDate).endOf('day').isBefore(dayjs()))
                      ) {
                        return 'row-highlight-alert-task';
                      }
                      if (r.status === 'pending') return 'row-highlight-new-task';
                      return '';
                    }}
                    pagination={{ pageSize: 10 }}
                    scroll={{ x: 1120 }}
                    locale={{
                      emptyText: (
                        <Empty description={isOwner ? '暂无指派任务，点击右上角指派第一条任务' : '暂无经理指派的待办任务'} />
                      ),
                    }}
                  />
                </>
              ),
            },
            {
              key: 'business',
              label: (
                <Badge count={stats.bizCount} offset={[8, 0]} size="small" color="#14b8a6">
                  <span>系统业务待办（PI / 跟单 / 跟进提醒）</span>
                </Badge>
              ),
              children: (
                <Table
                  rowKey="id"
                  loading={loading}
                  columns={bizColumns}
                  dataSource={bizTodos}
                  rowClassName={(r: any) =>
                    r.level === 'error'
                      ? 'row-highlight-alert-task'
                      : r.level === 'warning'
                      ? 'row-highlight-new-task'
                      : ''
                  }
                  pagination={{ pageSize: 12 }}
                  scroll={{ x: 860 }}
                  locale={{ emptyText: <Empty description="当前暂无待处理的系统业务事项" /> }}
                />
              ),
            },
          ]}
        />
      </Card>

      {/* Manager Assign / Edit Task Modal */}
      <Modal
        title={taskModal.editing ? `编辑 / 转派任务 (${taskModal.editing.taskNo})` : '外贸经理指派新任务'}
        open={taskModal.open}
        onCancel={() => setTaskModal({ open: false, editing: null })}
        onOk={handleSaveTask}
        confirmLoading={savingTask}
        okText={taskModal.editing ? '保存并留痕' : '确认指派并实时通知'}
        width={600}
      >
        <Form form={taskForm} layout="vertical">
          <Form.Item
            name="title"
            label="任务标题"
            rules={[{ required: true, message: '请输入任务标题' }]}
          >
            <Input placeholder="例如：本周五前跟进客户 ABC 确认 PI V2 电压参数并催 30% 定金" />
          </Form.Item>
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item
                name="assignee"
                label="指派给（业务员 / 跟单员）"
                rules={[{ required: true, message: '请选择执行人' }]}
              >
                <Select
                  showSearch
                  optionFilterProp="label"
                  placeholder="选择业务员或跟单/采购员"
                  options={teamUsers.map((u: any) => ({
                    value: u._id,
                    label: `${u.name}（${ROLE_META[u.role]?.label || u.role}）`,
                  }))}
                />
              </Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item name="priority" label="优先级">
                <Select
                  options={[
                    { value: 'low', label: '低' },
                    { value: 'normal', label: '普通' },
                    { value: 'high', label: '重要' },
                    { value: 'urgent', label: '紧急' },
                  ]}
                />
              </Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item name="dueDate" label="截止日期">
                <DatePicker style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item name="relatedClient" label="关联客户（选填）">
                <Select
                  allowClear
                  showSearch
                  optionFilterProp="label"
                  placeholder="选择关联客户"
                  options={clients.map((c: any) => ({
                    value: c._id,
                    label: `${c.name}${c.country ? ` (${c.country})` : ''}`,
                  }))}
                />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="relatedPi" label="关联 PI 单号（选填）">
                <Select
                  allowClear
                  showSearch
                  optionFilterProp="label"
                  placeholder="选择关联 PI"
                  options={pis.map((p: any) => ({
                    value: p._id,
                    label: `${p.piCode || `PI-${p.year}-${p.number}`} · ${p.client?.name || ''}`,
                  }))}
                />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="description" label="具体要求与备注">
            <Input.TextArea rows={3} placeholder="写明执行标准、需要反馈的内容或注意事项..." />
          </Form.Item>
        </Form>
      </Modal>

      {/* Progress / Complete Modal */}
      <Modal
        title={`汇报进度 / 完成任务：${progressModal.task?.taskNo || ''}`}
        open={progressModal.open}
        onCancel={() => setProgressModal({ open: false, task: null, targetStatus: 'done' })}
        onOk={handleSubmitProgress}
        confirmLoading={savingProgress}
        okText="提交并溯源留痕"
      >
        <Form form={progressForm} layout="vertical">
          <Form.Item name="status" label="更新状态" rules={[{ required: true }]}>
            <Select
              options={[
                { value: 'in_progress', label: '处理中（仅汇报阶段进展）' },
                { value: 'done', label: '已完成（完结本任务并通知经理）' },
                ...(isOwner ? [{ value: 'cancelled', label: '已取消' }] : []),
              ]}
            />
          </Form.Item>
          <Form.Item
            name="note"
            label="执行反馈 / 完成说明"
            rules={[{ required: true, message: '请填写进展或完成说明，便于溯源' }]}
          >
            <Input.TextArea
              rows={3}
              placeholder="例如：已联系工厂确认 12 月 18 日交货，并与客户沟通确认 110V 规格"
            />
          </Form.Item>
        </Form>
      </Modal>

      {/* Task Traceability Drawer */}
      <Drawer
        title={
          historyDrawer.task
            ? `任务全链路溯源：${historyDrawer.task.taskNo}`
            : '任务溯源记录'
        }
        open={historyDrawer.open}
        onClose={() => setHistoryDrawer({ open: false, task: null })}
        width={560}
      >
        {historyDrawer.task && (
          <>
            <Descriptions bordered size="small" column={1} style={{ marginBottom: 20 }}>
              <Descriptions.Item label="任务标题">{historyDrawer.task.title}</Descriptions.Item>
              <Descriptions.Item label="指派人">
                {historyDrawer.task.assignedBy?.name || '外贸经理'}
              </Descriptions.Item>
              <Descriptions.Item label="执行人">
                {historyDrawer.task.assignee?.name || '-'}（
                {ROLE_META[historyDrawer.task.assignee?.role]?.label || historyDrawer.task.assignee?.role}）
              </Descriptions.Item>
              <Descriptions.Item label="当前状态">
                <Tag color={STATUS_META[historyDrawer.task.status]?.color}>
                  {STATUS_META[historyDrawer.task.status]?.label || historyDrawer.task.status}
                </Tag>
              </Descriptions.Item>
              {historyDrawer.task.description && (
                <Descriptions.Item label="任务要求">{historyDrawer.task.description}</Descriptions.Item>
              )}
              {historyDrawer.task.completionNote && (
                <Descriptions.Item label="最新反馈">{historyDrawer.task.completionNote}</Descriptions.Item>
              )}
            </Descriptions>

            <Typography.Title level={5} style={{ marginBottom: 14 }}>
              全链路操作溯源（谁在什么时候指派 / 接收 / 汇报 / 完成）
            </Typography.Title>
            <Timeline
              items={(historyDrawer.task.history || []).map((h: any, idx: number) => ({
                key: idx,
                color: idx === 0 ? 'green' : 'blue',
                children: (
                  <div style={{ fontSize: 12 }}>
                    <Space size={6}>
                      <Text strong>{h.operatorName || '成员'}</Text>
                      <Tag style={{ margin: 0, fontSize: 11 }}>{h.action}</Tag>
                      <Text type="secondary">
                        {h.createdAt ? dayjs(h.createdAt).format('YYYY-MM-DD HH:mm:ss') : ''}
                      </Text>
                    </Space>
                    {h.detail && (
                      <div style={{ marginTop: 3, color: 'var(--rk-text-secondary, #666)' }}>
                        {h.detail}
                      </div>
                    )}
                  </div>
                ),
              }))}
            />
          </>
        )}
      </Drawer>
    </div>
  );
}
