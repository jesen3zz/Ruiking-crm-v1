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
  InputNumber,
  Select,
  DatePicker,
  Alert,
  Badge,
  Typography,
  Tooltip,
  Dropdown,
  Row,
  Col,
  Statistic,
} from 'antd';
import {
  ReloadOutlined,
  CheckCircleOutlined,
  PlayCircleOutlined,
  EditOutlined,
  ExclamationCircleOutlined,
  DollarOutlined,
  FileDoneOutlined,
  FileExcelOutlined,
  FilePdfOutlined,
  DownOutlined,
  CarOutlined,
  BellOutlined,
  ToolOutlined,
  ShopOutlined,
  ContainerOutlined,
  UserOutlined,
  FlagOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { selectCurrentAdmin } from '@/redux/auth/selectors';
import { tradeGet, tradePatch, tradePost, tradeDownload } from '@/request/tradeApi';
import { useRealtimeRefresh } from '@/realtime/tradeRealtime';

const { Text } = Typography;

const TASK_STATUS: Record<string, { label: string; color: string }> = {
  pending: { label: '待排产 / 待采购', color: 'default' },
  in_progress: { label: '生产 / 采购中', color: 'processing' },
  ready: { label: '生产/备货完成', color: 'green' },
  cancelled: { label: '已取消', color: 'red' },
};

const PRIORITY_META: Record<string, { label: string; color: string; weight: number }> = {
  urgent: { label: '紧急', color: 'red', weight: 4 },
  high: { label: '高优', color: 'orange', weight: 3 },
  normal: { label: '普通', color: 'blue', weight: 2 },
  low: { label: '低', color: 'default', weight: 1 },
};

const ORDER_ACCENT_PALETTE = [
  '#14b8a6',
  '#3b82f6',
  '#f59e0b',
  '#8b5cf6',
  '#ec4899',
  '#10b981',
  '#f97316',
  '#06b6d4',
];

function getPiCode(r: any): string {
  if (!r?.pi) return '';
  if (typeof r.pi === 'object') {
    return r.pi.piCode || `PI-${r.pi.year || ''}-${String(r.pi.number || 0).padStart(4, '0')}`;
  }
  return r.piNumber ? `PI-${String(r.piNumber).padStart(4, '0')}` : '';
}

function getPiId(r: any): string {
  if (!r?.pi) return '';
  return typeof r.pi === 'object' ? String(r.pi._id || '') : String(r.pi);
}

function getSalesOwnerName(r: any): string {
  return (
    r?.salesOwner?.name ||
    r?.pi?.createdBy?.name ||
    r?.client?.assigned?.name ||
    r?.client?.createdBy?.name ||
    ''
  );
}

function getSalesOwnerId(r: any): string {
  const so = r?.salesOwner || r?.pi?.createdBy || r?.client?.assigned || r?.client?.createdBy;
  if (!so) return '';
  return typeof so === 'object' ? String(so._id || '') : String(so);
}

function getClientDisplayName(r: any): string {
  return r?.clientName || r?.client?.name || r?.pi?.client?.name || '-';
}

function getClientCountry(r: any): string {
  return r?.client?.country || r?.pi?.client?.country || '';
}

function getDueDaysLeft(r: any): number | null {
  if (!r?.expectedReadyDate) return null;
  return dayjs(r.expectedReadyDate).startOf('day').diff(dayjs().startOf('day'), 'day');
}

function getEffectivePriority(r: any): string {
  return r?.priority || r?.pi?.priority || 'normal';
}

function getPiAccentColor(key: string): string {
  if (!key) return '#94a3b8';
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return ORDER_ACCENT_PALETTE[hash % ORDER_ACCENT_PALETTE.length];
}

export default function FulfillmentWorkbench() {
  const navigate = useNavigate();
  const currentAdmin: any = useSelector(selectCurrentAdmin);
  const role: string = currentAdmin?.role || 'owner';
  const isOwner = role === 'owner';
  const canOperate = role === 'owner' || role === 'merchandiser';

  const [tasks, setTasks] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('all');
  const [searchKeyword, setSearchKeyword] = useState('');
  const [salesFilter, setSalesFilter] = useState<string>('');
  const [piFilter, setPiFilter] = useState<string>('');
  const [priorityFilter, setPriorityFilter] = useState<string>('');
  const [sortMode, setSortMode] = useState<string>('due_first');

  const [editModal, setEditModal] = useState<{ open: boolean; task: any }>({
    open: false,
    task: null,
  });
  const [form] = Form.useForm();

  const [balanceModal, setBalanceModal] = useState<{ open: boolean; pi: any }>({
    open: false,
    pi: null,
  });
  const [balanceForm] = Form.useForm();

  const [shipModal, setShipModal] = useState<{ open: boolean; pi: any }>({
    open: false,
    pi: null,
  });
  const [shipForm] = Form.useForm();

  const fetchTasks = useCallback(async () => {
    setLoading(true);
    try {
      const res: any = await tradeGet('fulfillmenttask/list?items=100&sortBy=created&sortValue=-1');
      setTasks(res?.success && Array.isArray(res.result) ? res.result : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

  useRealtimeRefresh(['fulfillment', 'pi', 'invoice'], fetchTasks);

  const handleQuickStatus = async (task: any, status: string) => {
    const res = await tradePatch(`fulfillmenttask/update/${task._id}`, { status });
    if (res?.success) fetchTasks();
  };

  const handleQuickPriority = async (task: any, priority: string) => {
    if (!isOwner) return;
    const piId = getPiId(task);
    const res = piId
      ? await tradePost(`salesorder/priority/${piId}`, { priority })
      : await tradePatch(`fulfillmenttask/update/${task._id}`, { priority });
    if (res?.success) fetchTasks();
  };

  const handleAckChange = async (task: any) => {
    const res = await tradePost(`fulfillmenttask/ack-change/${task._id}`);
    if (res?.success) fetchTasks();
  };

  const openEdit = (task: any) => {
    form.setFieldsValue({
      supplyType: task.supplyType || 'self_produced',
      priority: getEffectivePriority(task),
      supplierName: task.supplierName || '',
      purchasePriceCny: task.purchasePriceCny || 0,
      expectedReadyDate: task.expectedReadyDate ? dayjs(task.expectedReadyDate) : null,
      status: task.status,
      notes: task.notes || '',
    });
    setEditModal({ open: true, task });
  };

  const handleSaveTask = async () => {
    const values = await form.validateFields();
    const payload: Record<string, any> = {
      ...values,
      expectedReadyDate: values.expectedReadyDate ? values.expectedReadyDate.toISOString() : undefined,
    };
    if (!isOwner) {
      delete payload.priority;
    }
    const res = await tradePatch(`fulfillmenttask/update/${editModal.task._id}`, payload);
    if (res?.success) {
      setEditModal({ open: false, task: null });
      fetchTasks();
    }
  };

  const openBalanceModal = (pi: any) => {
    const remain = Math.max(0, Number((pi.total || 0) - (pi.depositPaidAmount || 0)));
    balanceForm.setFieldsValue({
      amount: remain,
      remark: '微信工作通知已打尾款，跟单确认放行出 Invoice',
    });
    setBalanceModal({ open: true, pi });
  };

  const handleConfirmBalance = async () => {
    const values = await balanceForm.validateFields();
    const res = await tradePost(`salesorder/confirm-balance/${balanceModal.pi._id}`, values);
    if (res?.success) {
      setBalanceModal({ open: false, pi: null });
      fetchTasks();
    }
  };

  const handleGenerateInvoice = async (pi: any) => {
    const res = await tradePost(`salesorder/convert/${pi._id}`);
    if (res?.success) {
      fetchTasks();
      if (res.result?._id) {
        navigate(`/invoice/read/${res.result._id}`);
      }
    }
  };

  const handleMarkShipped = async () => {
    const values = await shipForm.validateFields();
    const res = await tradePost(`salesorder/mark-shipped/${shipModal.pi._id}`, values);
    if (res?.success) {
      setShipModal({ open: false, pi: null });
      fetchTasks();
    }
  };

  const alertCount = tasks.filter(
    (t) => t.changeAlert && t.changeAlert !== 'none' && t.status !== 'cancelled'
  ).length;
  const pendingCount = tasks.filter((t) => t.status === 'pending').length;
  const inProgressCount = tasks.filter((t) => t.status === 'in_progress').length;
  const readyCount = tasks.filter((t) => t.status === 'ready').length;
  const selfProducedActiveCount = tasks.filter(
    (t) => t.supplyType === 'self_produced' && t.status !== 'ready' && t.status !== 'cancelled'
  ).length;
  const outsourcedActiveCount = tasks.filter(
    (t) => t.supplyType === 'outsourced' && t.status !== 'ready' && t.status !== 'cancelled'
  ).length;

  const dueAlertStats = useMemo(() => {
    let overdue = 0;
    let within1Day = 0; // today or tomorrow (0..1 days)
    let within3Days = 0; // 2..3 days
    for (const t of tasks) {
      if (t.status === 'ready' || t.status === 'cancelled') continue;
      const d = getDueDaysLeft(t);
      if (d === null) continue;
      if (d < 0) overdue += 1;
      else if (d <= 1) within1Day += 1;
      else if (d <= 3) within3Days += 1;
    }
    return { overdue, within1Day, within3Days, total: overdue + within1Day + within3Days };
  }, [tasks]);

  const piItemCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of tasks) {
      if (t.status === 'cancelled') continue;
      const key = getPiId(t) || getPiCode(t);
      if (key) map.set(key, (map.get(key) || 0) + 1);
    }
    return map;
  }, [tasks]);

  const salesOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of tasks) {
      const id = getSalesOwnerId(t);
      const name = getSalesOwnerName(t);
      if (id && name) map.set(id, name);
    }
    return Array.from(map.entries()).map(([value, label]) => ({ value, label }));
  }, [tasks]);

  const piOrderOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of tasks) {
      const key = getPiId(t) || getPiCode(t);
      if (!key || map.has(key)) continue;
      const piCode = getPiCode(t) || '未关联PI';
      const client = getClientDisplayName(t);
      const sales = getSalesOwnerName(t);
      const cnt = piItemCountMap.get(key) || 1;
      map.set(key, `${piCode} · ${client}${sales ? `（业务：${sales}）` : ''} [${cnt}项]`);
    }
    return Array.from(map.entries()).map(([value, label]) => ({ value, label }));
  }, [tasks, piItemCountMap]);

  const getEffectiveUrgency = (t: any) => {
    const isClosed = t.status === 'ready' || t.status === 'cancelled';
    if (isClosed) return t.status === 'ready' ? 10 : 0;
    let score = (PRIORITY_META[getEffectivePriority(t)]?.weight ?? 2) * 100;
    if (t.changeAlert && t.changeAlert !== 'none') score += 1000;
    const daysLeft = getDueDaysLeft(t);
    if (daysLeft !== null) {
      if (daysLeft < 0) score += 800;
      else if (daysLeft <= 1) score += 650;
      else if (daysLeft <= 3) score += 350;
    }
    if (t.status === 'pending') score += 50;
    return score;
  };

  const filteredTasks = useMemo(() => {
    const list = tasks.filter((t) => {
      if (activeTab === 'due_soon') {
        if (t.status === 'ready' || t.status === 'cancelled') return false;
        const d = getDueDaysLeft(t);
        if (d === null || d > 3) return false;
      }
      if (activeTab === 'new_pending' && t.status !== 'pending') return false;
      if (activeTab === 'in_progress' && t.status !== 'in_progress') return false;
      if (
        activeTab === 'self_produced' &&
        (t.supplyType !== 'self_produced' || t.status === 'ready' || t.status === 'cancelled')
      ) {
        return false;
      }
      if (
        activeTab === 'outsourced' &&
        (t.supplyType !== 'outsourced' || t.status === 'ready' || t.status === 'cancelled')
      ) {
        return false;
      }
      if (activeTab === 'alerts' && !(t.changeAlert && t.changeAlert !== 'none')) return false;
      if (activeTab === 'ready' && t.status !== 'ready') return false;
      if (salesFilter && getSalesOwnerId(t) !== salesFilter) return false;
      if (piFilter) {
        const key = getPiId(t) || getPiCode(t);
        if (key !== piFilter) return false;
      }
      if (priorityFilter && getEffectivePriority(t) !== priorityFilter) return false;
      if (searchKeyword.trim()) {
        const kw = searchKeyword.trim().toLowerCase();
        const piCode = getPiCode(t).toLowerCase();
        const match =
          String(t.taskNo || '').toLowerCase().includes(kw) ||
          piCode.includes(kw) ||
          getClientDisplayName(t).toLowerCase().includes(kw) ||
          getClientCountry(t).toLowerCase().includes(kw) ||
          getSalesOwnerName(t).toLowerCase().includes(kw) ||
          String(t.itemName || '').toLowerCase().includes(kw) ||
          String(t.supplierName || '').toLowerCase().includes(kw) ||
          String(t.notes || '').toLowerCase().includes(kw);
        if (!match) return false;
      }
      return true;
    });

    const getDueMs = (t: any) =>
      t.expectedReadyDate ? new Date(t.expectedReadyDate).getTime() : Number.MAX_SAFE_INTEGER;
    const getCreatedMs = (t: any) => new Date(t.created || 0).getTime();
    const getPrioW = (t: any) => PRIORITY_META[getEffectivePriority(t)]?.weight ?? 2;

    return [...list].sort((a, b) => {
      if (sortMode === 'created_desc') return getCreatedMs(b) - getCreatedMs(a);
      if (sortMode === 'created_asc') return getCreatedMs(a) - getCreatedMs(b);
      if (sortMode === 'due_first') {
        // Active tasks first, strictly ordered by closest shipping deadline -> manager priority -> newest push
        const aClosed = a.status === 'ready' || a.status === 'cancelled' ? 1 : 0;
        const bClosed = b.status === 'ready' || b.status === 'cancelled' ? 1 : 0;
        if (aClosed !== bClosed) return aClosed - bClosed;
        const dueDiff = getDueMs(a) - getDueMs(b);
        if (dueDiff !== 0) return dueDiff;
        const pDiff = getPrioW(b) - getPrioW(a);
        if (pDiff !== 0) return pDiff;
        return getCreatedMs(b) - getCreatedMs(a);
      }
      if (sortMode === 'priority_desc') {
        const aClosed = a.status === 'ready' || a.status === 'cancelled' ? 1 : 0;
        const bClosed = b.status === 'ready' || b.status === 'cancelled' ? 1 : 0;
        if (aClosed !== bClosed) return aClosed - bClosed;
        const diff = getPrioW(b) - getPrioW(a);
        return diff !== 0 ? diff : getDueMs(a) - getDueMs(b);
      }
      if (sortMode === 'pi_group') {
        const pa = getPiCode(a);
        const pb = getPiCode(b);
        const cmp = pb.localeCompare(pa);
        if (cmp !== 0) return cmp;
        return String(a.taskNo || '').localeCompare(String(b.taskNo || ''));
      }
      // smart: PI alert -> overdue/<=1d -> manager priority -> near due -> pending -> newest push
      const diff = getEffectiveUrgency(b) - getEffectiveUrgency(a);
      if (diff !== 0) return diff;
      const dueDiff = getDueMs(a) - getDueMs(b);
      if (dueDiff !== 0) return dueDiff;
      return getCreatedMs(b) - getCreatedMs(a);
    });
  }, [tasks, activeTab, salesFilter, piFilter, priorityFilter, searchKeyword, sortMode]);

  const columns = [
    {
      title: '所属订单 / 客户与业务',
      key: 'taskNo',
      width: 270,
      sorter: (a: any, b: any) =>
        new Date(a.created || 0).getTime() - new Date(b.created || 0).getTime(),
      render: (_: any, r: any) => {
        const hasAlert = Boolean(r.changeAlert && r.changeAlert !== 'none');
        const isNewPush = r.status === 'pending';
        const isRecent24h =
          r.created && Date.now() - new Date(r.created).getTime() < 24 * 3600 * 1000;
        const piCode = getPiCode(r);
        const piId = getPiId(r);
        const piKey = piId || piCode;
        const accent = getPiAccentColor(piKey);
        const itemCount = piKey ? piItemCountMap.get(piKey) || 1 : 1;
        const clientName = getClientDisplayName(r);
        const country = getClientCountry(r);
        const salesName = getSalesOwnerName(r);

        return (
          <div
            style={{
              borderLeft: `3px solid ${accent}`,
              paddingLeft: 10,
            }}
          >
            {/* 1. PI Order Code & Multi-Item Group Badge */}
            <Space size={4} wrap>
              {piCode ? (
                role !== 'merchandiser' && piId ? (
                  <Button
                    type="link"
                    size="small"
                    style={{ padding: 0, height: 'auto', fontWeight: 700, fontSize: 13 }}
                    onClick={() => navigate(`/salesorder?piId=${piId}`)}
                  >
                    {piCode} V{r.pi?.version || r.piVersion || 1}
                  </Button>
                ) : (
                  <Text strong style={{ fontSize: 13, color: accent }}>
                    {piCode} V{r.pi?.version || r.piVersion || 1}
                  </Text>
                )
              ) : (
                <Text strong>{r.taskNo}</Text>
              )}
              {itemCount > 1 && (
                <Tag style={{ margin: 0, fontSize: 11 }} color="default">
                  同单共 {itemCount} 项
                </Tag>
              )}
            </Space>

            {/* 2. Client Name & Country (Prominent) */}
            <div style={{ marginTop: 4, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <Text strong style={{ fontSize: 13 }}>
                客户：{clientName}
              </Text>
              {country && (
                <Tag color="cyan" style={{ margin: 0, fontSize: 11 }}>
                  {country}
                </Tag>
              )}
            </div>

            {/* 3. Sales Owner (Clear attribution) */}
            <div style={{ marginTop: 4 }}>
              <Space size={4} wrap>
                <Tag color="blue" icon={<UserOutlined />} style={{ margin: 0, fontSize: 11 }}>
                  业务：{salesName || '未分配'}
                </Tag>
                {hasAlert && (
                  <Tag color="red" style={{ margin: 0, fontWeight: 600, fontSize: 11 }}>
                    <span className="ruiking-pulse-dot ruiking-pulse-dot-red" />
                    PI 变更
                  </Tag>
                )}
                {!hasAlert && isNewPush && (
                  <Tag color="orange" style={{ margin: 0, fontWeight: 600, fontSize: 11 }}>
                    <span className="ruiking-pulse-dot" />
                    {isRecent24h ? '新推送 · 待接单' : '待接单'}
                  </Tag>
                )}
              </Space>
            </div>

            {/* 4. Task No & Push Time */}
            <div style={{ fontSize: 11, color: 'var(--rk-text-secondary, #888)', marginTop: 4 }}>
              跟单号：{r.taskNo}
              {r.created ? ` · 推单 ${dayjs(r.created).format('MM-DD HH:mm')}` : ''}
            </div>
          </div>
        );
      },
    },
    {
      title: '订单优先级',
      dataIndex: 'priority',
      key: 'priority',
      width: 120,
      sorter: (a: any, b: any) =>
        (PRIORITY_META[getEffectivePriority(a)]?.weight ?? 2) -
        (PRIORITY_META[getEffectivePriority(b)]?.weight ?? 2),
      render: (_priority: string, r: any) => {
        const val = getEffectivePriority(r);
        const pm = PRIORITY_META[val] || PRIORITY_META.normal;
        const isClosed = r.status === 'ready' || r.status === 'cancelled';
        return (
          <div>
            {isOwner && !isClosed ? (
              <Select
                size="small"
                value={val}
                style={{ width: 92 }}
                onChange={(nextVal) => handleQuickPriority(r, nextVal)}
                options={[
                  { value: 'urgent', label: <Tag color="red" style={{ margin: 0 }}>紧急</Tag> },
                  { value: 'high', label: <Tag color="orange" style={{ margin: 0 }}>高优</Tag> },
                  { value: 'normal', label: <Tag color="blue" style={{ margin: 0 }}>普通</Tag> },
                  { value: 'low', label: <Tag color="default" style={{ margin: 0 }}>低</Tag> },
                ]}
              />
            ) : (
              <Tooltip title={isOwner ? '已完结订单' : '由外贸经理在 PI 中统一设定，跟单端不可修改'}>
                <Tag color={pm.color} icon={<FlagOutlined />}>
                  {pm.label}
                </Tag>
              </Tooltip>
            )}
          </div>
        );
      },
    },
    {
      title: '产品 & 供货来源',
      key: 'product',
      render: (_: any, r: any) => (
        <div>
          <div>
            {r.status === 'ready' ? (
              <Tag color="success">
                {r.supplyType === 'outsourced' ? '外购 · 已备齐' : '自产 · 已完工'}
              </Tag>
            ) : r.status === 'cancelled' ? (
              <Tag color="default">已取消</Tag>
            ) : (
              <Tag color={r.supplyType === 'outsourced' ? 'gold' : 'blue'}>
                {r.supplyType === 'outsourced' ? '外购采购' : '自产生产'}
              </Tag>
            )}
            <Text strong>{r.itemName}</Text>
          </div>
          {r.supplierName && (
            <div style={{ fontSize: 12, color: '#555' }}>供应商/工厂：{r.supplierName}</div>
          )}
          {r.description && (
            <div style={{ fontSize: 11, color: '#888', whiteSpace: 'pre-line', marginTop: 2 }}>
              {String(r.description).slice(0, 120)}
              {String(r.description).length > 120 ? '...' : ''}
            </div>
          )}
          {r.changeAlert && r.changeAlert !== 'none' && (
            <Alert
              type={r.changeAlert === 'removed' ? 'error' : 'warning'}
              showIcon
              icon={<ExclamationCircleOutlined />}
              style={{ marginTop: 6, padding: '4px 8px' }}
              message={<span style={{ fontSize: 12 }}>{r.changeDetail || 'PI 已变更'}</span>}
              action={
                canOperate && (
                  <Button size="small" type="link" onClick={() => handleAckChange(r)}>
                    已知悉
                  </Button>
                )
              }
            />
          )}
        </div>
      ),
    },
    {
      title: '数量 / 发货交期倒计时',
      key: 'qty',
      width: 190,
      sorter: (a: any, b: any) =>
        new Date(a.expectedReadyDate || '2999-12-31').getTime() -
        new Date(b.expectedReadyDate || '2999-12-31').getTime(),
      render: (_: any, r: any) => {
        let dueBadge = null;
        if (r.expectedReadyDate && r.status !== 'ready' && r.status !== 'cancelled') {
          const daysLeft = getDueDaysLeft(r);
          if (daysLeft !== null) {
            if (daysLeft < 0) {
              dueBadge = (
                <Tag color="red" style={{ fontWeight: 700, margin: 0 }}>
                  <span className="ruiking-pulse-dot ruiking-pulse-dot-red" />
                  已逾期 {Math.abs(daysLeft)} 天
                </Tag>
              );
            } else if (daysLeft === 0) {
              dueBadge = (
                <Tag color="red" style={{ fontWeight: 700, margin: 0 }}>
                  <span className="ruiking-pulse-dot ruiking-pulse-dot-red" />
                  今天发货！
                </Tag>
              );
            } else if (daysLeft === 1) {
              dueBadge = (
                <Tag color="red" style={{ fontWeight: 700, margin: 0 }}>
                  <span className="ruiking-pulse-dot ruiking-pulse-dot-red" />
                  还有 1 天发货
                </Tag>
              );
            } else if (daysLeft <= 3) {
              dueBadge = (
                <Tag color="orange" style={{ fontWeight: 700, margin: 0 }}>
                  <span className="ruiking-pulse-dot" />
                  还有 {daysLeft} 天发货
                </Tag>
              );
            } else if (daysLeft <= 7) {
              dueBadge = (
                <Tag color="blue" style={{ margin: 0 }}>
                  还有 {daysLeft} 天发货
                </Tag>
              );
            }
          }
        }
        return (
          <div>
            <div style={{ fontWeight: 600 }}>数量：{r.quantity}</div>
            <div style={{ fontSize: 12, color: 'var(--rk-text-secondary, #666)' }}>
              交期：{r.expectedReadyDate ? dayjs(r.expectedReadyDate).format('YYYY-MM-DD') : '未设'}
            </div>
            {dueBadge && <div style={{ marginTop: 4 }}>{dueBadge}</div>}
            {r.purchasePriceCny > 0 && (
              <div style={{ fontSize: 12, color: 'var(--rk-text-secondary, #888)', marginTop: 2 }}>
                采购价：¥{r.purchasePriceCny}
              </div>
            )}
          </div>
        );
      },
    },
    {
      title: '跟单状态',
      dataIndex: 'status',
      width: 140,
      render: (status: string, r: any) => {
        const meta = TASK_STATUS[status] || { label: status, color: 'default' };
        return (
          <div>
            <Tag color={meta.color}>{meta.label}</Tag>
            {r.pi?.balanceConfirmed && (
              <div style={{ marginTop: 4 }}>
                <Tag color="cyan">尾款已确认</Tag>
              </div>
            )}
            {r.pi?.status === 'shipped' && (
              <div style={{ marginTop: 4 }}>
                <Tag color="purple">已发货完结</Tag>
              </div>
            )}
          </div>
        );
      },
    },
    {
      title: '操作与单证导出',
      key: 'actions',
      width: 310,
      fixed: 'right' as const,
      render: (_: any, r: any) => {
        const pi = r.pi;
        const workOrderBtn = (
          <Button
            size="small"
            icon={<FilePdfOutlined />}
            onClick={() =>
              tradeDownload(
                `fulfillmenttask/export-workorder/${r._id}`,
                `${r.taskNo}_${r.supplyType === 'outsourced' ? '采购单' : '生产单'}.pdf`
              )
            }
          >
            {r.supplyType === 'outsourced' ? '导出采购单' : '导出生产单'}
          </Button>
        );
        if (!canOperate) {
          return (
            <Space wrap size={[6, 6]}>
              {workOrderBtn}
              <Text type="secondary" style={{ fontSize: 12 }}>
                业务只读
              </Text>
            </Space>
          );
        }
        return (
          <Space wrap size={[6, 6]}>
            {workOrderBtn}
            {r.status === 'pending' && (
              <Button
                size="small"
                type="primary"
                icon={<PlayCircleOutlined />}
                onClick={() => handleQuickStatus(r, 'in_progress')}
              >
                开始生产/采购
              </Button>
            )}
            {r.status !== 'ready' && r.status !== 'cancelled' && (
              <Button
                size="small"
                style={{ borderColor: '#52c41a', color: '#52c41a' }}
                icon={<CheckCircleOutlined />}
                onClick={() => handleQuickStatus(r, 'ready')}
              >
                标记生产完成
              </Button>
            )}
            <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(r)}>
              跟单详情
            </Button>
            {pi && (
              <Button
                size="small"
                icon={<FilePdfOutlined />}
                onClick={() => {
                  const piId = typeof pi === 'object' ? pi._id : pi;
                  if (!piId) return;
                  const code =
                    typeof pi === 'object'
                      ? (pi.piCode || `PL-${pi.year}-${pi.number}`).replace(/^PI/i, 'PL')
                      : 'PL';
                  tradeDownload(`salesorder/export-packing-list/${piId}`, `${code}_PackingList.pdf`);
                }}
              >
                导出箱单
              </Button>
            )}
            {pi && r.status === 'ready' && !pi.balanceConfirmed && !pi.convertedInvoice && (
              <Button size="small" icon={<DollarOutlined />} onClick={() => openBalanceModal(pi)}>
                确认尾款
              </Button>
            )}
            {pi && pi.balanceConfirmed && !pi.convertedInvoice && (
              <Tooltip title="尾款已确认，一键生成正式 Commercial Invoice">
                <Button
                  size="small"
                  type="primary"
                  icon={<FileDoneOutlined />}
                  onClick={() => handleGenerateInvoice(pi)}
                >
                  生成 Invoice
                </Button>
              </Tooltip>
            )}
            {pi && pi.convertedInvoice && pi.status !== 'shipped' && (
              <Button
                size="small"
                type="primary"
                icon={<CarOutlined />}
                onClick={() => {
                  shipForm.resetFields();
                  setShipModal({ open: true, pi });
                }}
              >
                登记发货完结
              </Button>
            )}
          </Space>
        );
      },
    },
  ];

  return (
    <div style={{ padding: '20px 24px' }}>
      {/* Merchandiser Home KPI Overview Cards */}
      <Row gutter={[14, 14]} style={{ marginBottom: 16 }}>
        <Col xs={12} sm={6}>
          <Card
            size="small"
            hoverable
            onClick={() => setActiveTab('new_pending')}
            style={{
              borderColor: pendingCount > 0 ? '#fa8c16' : undefined,
              background: pendingCount > 0 ? 'var(--rk-warn-card-bg, #fff7e6)' : undefined,
            }}
          >
            <Statistic
              title={
                <span style={{ fontWeight: 600, color: pendingCount > 0 ? '#d46b08' : undefined }}>
                  {pendingCount > 0 && <span className="ruiking-pulse-dot" />}
                  新推送 · 待接单
                </span>
              }
              value={pendingCount}
              suffix="项"
              prefix={<BellOutlined style={{ color: '#fa8c16' }} />}
              styles={{ content: { color: '#d46b08', fontWeight: 700 } }}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card
            size="small"
            hoverable
            onClick={() => setActiveTab('alerts')}
            style={{
              borderColor: alertCount > 0 ? '#ff4d4f' : undefined,
              background: alertCount > 0 ? 'var(--rk-err-card-bg, #fff1f0)' : undefined,
            }}
          >
            <Statistic
              title={
                <span style={{ fontWeight: 600, color: alertCount > 0 ? '#cf1322' : undefined }}>
                  {alertCount > 0 && <span className="ruiking-pulse-dot ruiking-pulse-dot-red" />}
                  PI 变更待确认
                </span>
              }
              value={alertCount}
              suffix="项"
              prefix={<ExclamationCircleOutlined style={{ color: '#ff4d4f' }} />}
              styles={{ content: { color: '#cf1322', fontWeight: 700 } }}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card size="small" hoverable onClick={() => setActiveTab('in_progress')}>
            <Statistic
              title="生产 / 采购中"
              value={inProgressCount}
              suffix="项"
              prefix={<ToolOutlined style={{ color: '#1677ff' }} />}
              styles={{ content: { color: '#0958d9', fontWeight: 700 } }}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card size="small" hoverable onClick={() => setActiveTab('ready')}>
            <Statistic
              title="已完成备货"
              value={readyCount}
              suffix="项"
              prefix={<CheckCircleOutlined style={{ color: '#52c41a' }} />}
              styles={{ content: { color: '#389e0d', fontWeight: 700 } }}
            />
          </Card>
        </Col>
      </Row>

      <Card
        title={
          <Space>
            <span>
              {role === 'merchandiser'
                ? '生产 / 采购跟单工作台（首页）'
                : role === 'sales'
                ? '跟单进度追踪（只读）'
                : '生产 / 采购跟单工作台'}
            </span>
            {role === 'merchandiser' && <Tag color="orange">跟单专属首页</Tag>}
          </Space>
        }
        extra={
          <Space wrap>
            {role === 'merchandiser' && (
              <>
                <Button icon={<ShopOutlined />} onClick={() => navigate('/supplier')}>
                  供应商
                </Button>
                <Button icon={<ContainerOutlined />} onClick={() => navigate('/invoice')}>
                  正式发票
                </Button>
              </>
            )}
            <Input.Search
              allowClear
              placeholder="检索 跟单号 / PI单号 / 客户 / 业务员 / 供应商 / 产品..."
              style={{ width: 280 }}
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
            />
            <Dropdown
              menu={{
                items: [
                  {
                    key: 'all',
                    label: '导出全部跟单总表 (Excel，含产品图)',
                    onClick: () =>
                      tradeDownload('fulfillmenttask/export-excel', '生产采购跟单总表.xlsx'),
                  },
                  {
                    key: 'self',
                    label: '仅导出「自产生产单」(Excel)',
                    onClick: () =>
                      tradeDownload(
                        'fulfillmenttask/export-excel?supplyType=self_produced',
                        '自产生产跟单表.xlsx'
                      ),
                  },
                  {
                    key: 'out',
                    label: '仅导出「外购采购单」(Excel)',
                    onClick: () =>
                      tradeDownload(
                        'fulfillmenttask/export-excel?supplyType=outsourced',
                        '外购采购跟单表.xlsx'
                      ),
                  },
                ],
              }}
            >
              <Button icon={<FileExcelOutlined />}>
                导出跟单总表 <DownOutlined />
              </Button>
            </Dropdown>
            <Button icon={<ReloadOutlined />} onClick={fetchTasks}>
              刷新
            </Button>
          </Space>
        }
      >
        {(pendingCount > 0 || alertCount > 0) && (
          <Alert
            type={alertCount > 0 ? 'error' : 'warning'}
            showIcon
            style={{ marginBottom: 14 }}
            title={
              <span>
                <strong>核心待办高亮提醒：</strong>
                {pendingCount > 0 && (
                  <span>
                    有 <strong>{pendingCount}</strong> 项客户刚确认的 PI 新推送任务待接单排产/采购（橙色高亮行）
                  </span>
                )}
                {pendingCount > 0 && alertCount > 0 && '；'}
                {alertCount > 0 && (
                  <span>
                    有 <strong>{alertCount}</strong> 项 PI 改单变更待跟单确认（红色高亮行）
                  </span>
                )}
              </span>
            }
            action={
              <Space>
                {pendingCount > 0 && (
                  <Button size="small" type="primary" onClick={() => setActiveTab('new_pending')}>
                    只看新推送 ({pendingCount})
                  </Button>
                )}
                {alertCount > 0 && (
                  <Button size="small" danger onClick={() => setActiveTab('alerts')}>
                    看变更 ({alertCount})
                  </Button>
                )}
              </Space>
            }
          />
        )}
        {dueAlertStats.total > 0 && (
          <Alert
            type={dueAlertStats.overdue > 0 || dueAlertStats.within1Day > 0 ? 'error' : 'warning'}
            showIcon
            style={{ marginBottom: 12 }}
            title={
              <span>
                <strong>发货交期倒计时提醒：</strong>
                {dueAlertStats.overdue > 0 && (
                  <span style={{ color: '#cf1322', fontWeight: 600 }}>
                    {dueAlertStats.overdue} 项已逾期
                  </span>
                )}
                {dueAlertStats.overdue > 0 && (dueAlertStats.within1Day > 0 || dueAlertStats.within3Days > 0) && ' ｜ '}
                {dueAlertStats.within1Day > 0 && (
                  <span style={{ color: '#cf1322', fontWeight: 600 }}>
                    {dueAlertStats.within1Day} 项今天 / 还有 1 天发货
                  </span>
                )}
                {dueAlertStats.within1Day > 0 && dueAlertStats.within3Days > 0 && ' ｜ '}
                {dueAlertStats.within3Days > 0 && (
                  <span style={{ color: '#d46b08', fontWeight: 600 }}>
                    {dueAlertStats.within3Days} 项还有 2~3 天发货
                  </span>
                )}
                ，请优先安排出货与催尾款！
              </span>
            }
            action={
              <Button
                size="small"
                danger={dueAlertStats.overdue > 0 || dueAlertStats.within1Day > 0}
                type="primary"
                onClick={() => setActiveTab('due_soon')}
              >
                只看 3 天内发货 / 逾期 ({dueAlertStats.total})
              </Button>
            }
          />
        )}

        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 14 }}
          title="默认按【发货交期由近到远】排序并自动提醒 3 天内 / 1 天内 / 今日发货任务；订单优先级由外贸经理在 PI 中统一设定，跟单端只读展示；同属一张 PI 的跟单项以左侧色条归组显示。"
        />

        {/* Multi-dimensional Filter & Sort Bar */}
        <Space wrap style={{ marginBottom: 12 }}>
          <Select
            style={{ width: 235 }}
            value={sortMode}
            onChange={setSortMode}
            options={[
              { value: 'due_first', label: '排序：按交期最近优先（默认）' },
              { value: 'smart', label: '排序：智能综合（变更 / 临期 / 急单）' },
              { value: 'priority_desc', label: '排序：按经理优先级（紧急 → 低）' },
              { value: 'created_desc', label: '排序：推单时间（最新优先）' },
              { value: 'created_asc', label: '排序：推单时间（最早优先）' },
              { value: 'pi_group', label: '排序：按 PI 订单归类聚合' },
            ]}
          />
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="按归属业务员筛选"
            style={{ width: 160 }}
            value={salesFilter || undefined}
            onChange={(v) => setSalesFilter(v || '')}
            options={salesOptions}
          />
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="按 PI 订单 / 客户筛选"
            style={{ width: 260 }}
            value={piFilter || undefined}
            onChange={(v) => setPiFilter(v || '')}
            options={piOrderOptions}
          />
          <Select
            allowClear
            placeholder="按优先级筛选"
            style={{ width: 130 }}
            value={priorityFilter || undefined}
            onChange={(v) => setPriorityFilter(v || '')}
            options={[
              { value: 'urgent', label: '紧急' },
              { value: 'high', label: '高优' },
              { value: 'normal', label: '普通' },
              { value: 'low', label: '低' },
            ]}
          />
          {(salesFilter || piFilter || priorityFilter || searchKeyword) && (
            <Button
              size="small"
              onClick={() => {
                setSalesFilter('');
                setPiFilter('');
                setPriorityFilter('');
                setSearchKeyword('');
              }}
            >
              清空筛选
            </Button>
          )}
        </Space>
        <Tabs
          activeKey={activeTab}
          onChange={setActiveTab}
          items={[
            { key: 'all', label: `全部任务 (${tasks.length})` },
            {
              key: 'due_soon',
              label: (
                <Badge count={dueAlertStats.total} offset={[8, 0]} size="small" color="#ff4d4f">
                  <span style={{ fontWeight: dueAlertStats.total > 0 ? 600 : undefined }}>
                    3天内发货 / 逾期
                  </span>
                </Badge>
              ),
            },
            {
              key: 'new_pending',
              label: (
                <Badge count={pendingCount} offset={[8, 0]} size="small" color="#fa8c16">
                  <span style={{ fontWeight: pendingCount > 0 ? 600 : undefined }}>
                    新推送待接单
                  </span>
                </Badge>
              ),
            },
            {
              key: 'in_progress',
              label: `生产 / 采购中 (${inProgressCount})`,
            },
            {
              key: 'self_produced',
              label: `自产生产中 (${selfProducedActiveCount})`,
            },
            {
              key: 'outsourced',
              label: `外购采购中 (${outsourcedActiveCount})`,
            },
            {
              key: 'alerts',
              label: (
                <Badge count={alertCount} offset={[8, 0]} size="small">
                  <span>PI 变更提醒</span>
                </Badge>
              ),
            },
            {
              key: 'ready',
              label: `已完成备货 (${readyCount})`,
            },
          ]}
        />
        <Table
          rowKey="_id"
          loading={loading}
          columns={columns}
          dataSource={filteredTasks}
          rowClassName={(r: any) => {
            if (
              r.status === 'ready' ||
              r.status === 'cancelled' ||
              ['shipped', 'delivered', 'cancelled'].includes(r.pi?.status)
            ) {
              return '';
            }
            const daysLeft = getDueDaysLeft(r);
            if ((r.changeAlert && r.changeAlert !== 'none') || (daysLeft !== null && daysLeft <= 1)) {
              return 'row-highlight-alert-task';
            }
            if (r.status === 'pending' || (daysLeft !== null && daysLeft <= 3)) {
              return 'row-highlight-new-task';
            }
            return '';
          }}
          pagination={{ pageSize: 10 }}
          scroll={{ x: 1320 }}
          locale={{
            emptyText: (
              <div style={{ padding: '32px 0' }}>
                <div style={{ marginBottom: 8, color: '#666' }}>
                  当前暂无已确认的跟单任务（未确认的 PI 草稿不会显示在这里）
                </div>
                {role !== 'merchandiser' && (
                  <Button type="primary" onClick={() => navigate('/salesorder')}>
                    前往【形式发票 (PI)】点击「客户确认并推跟单」
                  </Button>
                )}
              </div>
            ),
          }}
        />
      </Card>

      <Modal
        title="更新跟单 / 采购信息（支持产品多供应商比价选择）"
        open={editModal.open}
        forceRender
        onCancel={() => setEditModal({ open: false, task: null })}
        onOk={handleSaveTask}
        okText="保存更新"
      >
        <Form form={form} layout="vertical">
          <Row gutter={12}>
            <Col span={isOwner ? 12 : 24}>
              <Form.Item name="supplyType" label="供货方式">
                <Select
                  options={[
                    { value: 'self_produced', label: '自产生产' },
                    { value: 'outsourced', label: '外购采购' },
                  ]}
                />
              </Form.Item>
            </Col>
            {isOwner && (
              <Col span={12}>
                <Form.Item name="priority" label="订单优先级（仅经理可调，同步整张 PI）">
                  <Select
                    options={[
                      { value: 'urgent', label: '紧急（最高优先）' },
                      { value: 'high', label: '高优' },
                      { value: 'normal', label: '普通' },
                      { value: 'low', label: '低' },
                    ]}
                  />
                </Form.Item>
              </Col>
            )}
          </Row>
          {Array.isArray(editModal.task?.product?.suppliers) &&
            editModal.task.product.suppliers.length > 0 && (
              <Form.Item label="快速从产品多供应商报价库比价选择（自动带出采购底价）">
                <Select
                  allowClear
                  placeholder="点击选择候选供应商..."
                  options={editModal.task.product.suppliers.map((s: any) => ({
                    value: s.supplierName,
                    label: `${s.supplierName}${s.supplierModel ? ` (供方型号:${s.supplierModel})` : ''} — ¥${s.purchasePriceRmb || 0} / 交期${s.leadTimeDays || 15}天`,
                  }))}
                  onChange={(supName) => {
                    const found = editModal.task.product.suppliers.find(
                      (s: any) => s.supplierName === supName
                    );
                    if (found) {
                      const label = found.supplierModel
                        ? `${found.supplierName} (供方型号: ${found.supplierModel})`
                        : found.supplierName;
                      form.setFieldsValue({
                        supplierName: label,
                        purchasePriceCny: found.purchasePriceRmb || 0,
                      });
                    }
                  }}
                />
              </Form.Item>
            )}
          <Form.Item name="supplierName" label="选定供应商 / 生产工厂">
            <Input placeholder="输入本次下单的供应商或工厂名称" />
          </Form.Item>
          <Form.Item name="purchasePriceCny" label="实际采购 / 生产成本单价 (RMB)">
            <InputNumber min={0} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="expectedReadyDate" label="预计完工 / 到货日期">
            <DatePicker style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="status" label="当前状态">
            <Select
              options={[
                { value: 'pending', label: '待排产 / 待采购' },
                { value: 'in_progress', label: '生产 / 采购中' },
                { value: 'ready', label: '生产/备货完成' },
                { value: 'cancelled', label: '已取消' },
              ]}
            />
          </Form.Item>
          <Form.Item name="notes" label="跟单进度备注">
            <Input.TextArea rows={3} placeholder="记录排产情况、质检情况或供应商反馈" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="微信打款通知 — 确认已收尾款"
        open={balanceModal.open}
        forceRender
        onCancel={() => setBalanceModal({ open: false, pi: null })}
        onOk={handleConfirmBalance}
        okText="确认尾款到账"
      >
        <Form form={balanceForm} layout="vertical">
          <Form.Item name="amount" label="尾款到账金额 (USD)" rules={[{ required: true }]}>
            <InputNumber min={0} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="remark" label="微信通知备注">
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="登记发货信息并完结订单"
        open={shipModal.open}
        forceRender
        onCancel={() => setShipModal({ open: false, pi: null })}
        onOk={handleMarkShipped}
        okText="确认已发货并完结订单"
      >
        <Form form={shipForm} layout="vertical">
          <Form.Item name="carrier" label="物流 / 货代 / 船公司">
            <Input placeholder="如：COSCO / DHL / 顺丰国际" />
          </Form.Item>
          <Form.Item
            name="trackingNo"
            label="提单号 / 物流单号"
            rules={[{ required: true, message: '请填写提单或物流单号' }]}
          >
            <Input placeholder="如：B/L No. 或运单号" />
          </Form.Item>
          <Form.Item name="remark" label="发货备注">
            <Input.TextArea rows={2} placeholder="如：柜号、装柜时间等" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
