import { useState, useEffect, useCallback } from 'react';
import { useSelector } from 'react-redux';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { selectCurrentAdmin } from '@/redux/auth/selectors';
import {
  Card,
  Table,
  Button,
  Tag,
  Space,
  Modal,
  Form,
  Input,
  InputNumber,
  Select,
  DatePicker,
  Tooltip,
  Popconfirm,
  Alert,
  Typography,
  Dropdown,
  Drawer,
  Steps,
  Progress,
  Descriptions,
  Spin,
  Divider,
  Timeline,
  message,
} from 'antd';
import {
  PlusOutlined,
  EditOutlined,
  CheckCircleOutlined,
  DollarOutlined,
  FileDoneOutlined,
  DeleteOutlined,
  ReloadOutlined,
  SendOutlined,
  EyeOutlined,
  FileExcelOutlined,
  DownOutlined,
  CarOutlined,
  NodeIndexOutlined,
  FlagOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { tradeGet, tradePost, tradePatch, tradeDelete, tradeDownload } from '@/request/tradeApi';
import TradeDocumentEditor from '@/components/TradeDocumentEditor';
import { useRealtimeRefresh } from '@/realtime/tradeRealtime';

const { Text } = Typography;

const STATUS_MAP: Record<string, { label: string; color: string; step: number }> = {
  draft: { label: '待收定金（未推跟单）', color: 'default', step: 0 },
  pending: { label: '待收定金（未推跟单）', color: 'default', step: 0 },
  confirmed: { label: '定金已收 → 已推跟单', color: 'blue', step: 1 },
  in_production: { label: '生产 / 采购跟单中', color: 'processing', step: 2 },
  ready_to_ship: { label: '货已备齐 · 待收尾款', color: 'orange', step: 3 },
  balance_paid: { label: '尾款已确认 · 可出最终发票', color: 'green', step: 3 },
  invoiced: { label: '已出最终正式发票', color: 'cyan', step: 4 },
  shipped: { label: '已发货完结', color: 'purple', step: 5 },
  delivered: { label: '已签收完结', color: 'purple', step: 5 },
  cancelled: { label: '已取消', color: 'red', step: 0 },
};

const TASK_STATUS_TAG: Record<string, { label: string; color: string }> = {
  pending: { label: '待排产/待采购', color: 'default' },
  in_progress: { label: '生产/采购中', color: 'processing' },
  ready: { label: '已备齐完工', color: 'green' },
  cancelled: { label: '已取消', color: 'red' },
};

const PI_PRIORITY_META: Record<string, { label: string; color: string; weight: number }> = {
  urgent: { label: '紧急', color: 'red', weight: 4 },
  high: { label: '高优', color: 'orange', weight: 3 },
  normal: { label: '普通', color: 'blue', weight: 2 },
  low: { label: '低', color: 'default', weight: 1 },
};

function getPiStepIndex(pi: any): number {
  if (!pi) return 0;
  if (pi.status === 'shipped' || pi.status === 'delivered') return 5;
  if (pi.convertedInvoice || pi.status === 'invoiced') return 4;
  if (pi.balanceConfirmed || pi.status === 'balance_paid') return 3;
  if (pi.productionReady || pi.status === 'ready_to_ship') return 3;
  if (pi.status === 'in_production') return 2;
  if (pi.status === 'confirmed') return 1;
  return 0;
}

function isNewOrDraftPi(pi: any): boolean {
  if (!pi) return false;
  return ['draft', 'pending'].includes(pi.status);
}

function isActionHighlightPi(pi: any): boolean {
  if (!pi) return false;
  if (['shipped', 'delivered', 'cancelled'].includes(pi.status)) return false;
  return (
    ['ready_to_ship', 'balance_paid'].includes(pi.status) ||
    Number(pi.taskProgress?.alerts || 0) > 0
  );
}

export default function SalesOrderPI() {
  const navigate = useNavigate();
  const currentAdmin: any = useSelector(selectCurrentAdmin);
  const isOwner = (currentAdmin?.role || 'owner') === 'owner';
  const [searchParams, setSearchParams] = useSearchParams();
  const [list, setList] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  // Search & Filter states
  const [searchKeyword, setSearchKeyword] = useState('');
  const [clientFilter, setClientFilter] = useState<string>(searchParams.get('clientId') || '');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [paymentFilter, setPaymentFilter] = useState<string>('');
  const [dateRange, setDateRange] = useState<any>(null);

  // PI follow-up form inside progress drawer
  const [followForm] = Form.useForm();
  const [savingFollow, setSavingFollow] = useState(false);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingPi, setEditingPi] = useState<any>(null);

  const [payModal, setPayModal] = useState<{
    open: boolean;
    type: 'deposit' | 'balance';
    pi: any;
  }>({ open: false, type: 'deposit', pi: null });
  const [payForm] = Form.useForm();

  const [shipModal, setShipModal] = useState<{ open: boolean; pi: any }>({
    open: false,
    pi: null,
  });
  const [shipForm] = Form.useForm();

  // PI Full Progress Drawer
  const [progressDrawer, setProgressDrawer] = useState<{
    open: boolean;
    loading: boolean;
    pi: any;
    tasks: any[];
    invoice: any;
    logs: any[];
  }>({ open: false, loading: false, pi: null, tasks: [], invoice: null, logs: [] });

  const fetchList = useCallback(async () => {
    setLoading(true);
    try {
      const res: any = await tradeGet('salesorder/list-with-progress');
      setList(res?.success && Array.isArray(res.result) ? res.result : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  useRealtimeRefresh(['pi', 'fulfillment', 'invoice'], () => {
    fetchList();
    if (progressDrawer.open && progressDrawer.pi?._id) {
      openProgressDrawer(progressDrawer.pi._id);
    }
  });

  const openProgressDrawer = useCallback(async (piId: string) => {
    setProgressDrawer((prev) => ({ ...prev, open: true, loading: true }));
    const res: any = await tradeGet(`salesorder/progress/${piId}`);
    if (res?.success && res.result) {
      setProgressDrawer({
        open: true,
        loading: false,
        pi: res.result.pi,
        tasks: res.result.tasks || [],
        invoice: res.result.invoice || null,
        logs: res.result.logs || [],
      });
    } else {
      setProgressDrawer((prev) => ({ ...prev, loading: false }));
    }
  }, []);

  useEffect(() => {
    const piId = searchParams.get('piId');
    const cid = searchParams.get('clientId');
    if (cid !== null) {
      setClientFilter(cid);
    }
    if (piId) {
      openProgressDrawer(piId);
    }
  }, [searchParams, openProgressDrawer]);

  const handleAddPiFollowUp = async () => {
    if (!progressDrawer.pi?._id) return;
    const values = await followForm.validateFields();
    setSavingFollow(true);
    try {
      const res: any = await tradePost(`salesorder/followup/${progressDrawer.pi._id}`, {
        content: values.content,
        nextFollowDate: values.nextFollowDate ? values.nextFollowDate.toISOString() : undefined,
      });
      if (res?.success) {
        followForm.resetFields();
        await refreshAll(progressDrawer.pi._id);
      }
    } finally {
      setSavingFollow(false);
    }
  };

  const refreshAll = async (piId?: string) => {
    await fetchList();
    if (piId && progressDrawer.open) {
      await openProgressDrawer(piId);
    }
  };

  const handleSavePi = async (payload: Record<string, any>) => {
    const res = editingPi
      ? await tradePatch(`salesorder/update/${editingPi._id}`, payload)
      : await tradePost('salesorder/create', payload);
    if (res?.success) {
      setEditorOpen(false);
      await refreshAll(editingPi?._id);
    }
  };

  const handleConfirmCustomer = async (pi: any) => {
    const res = await tradePost(`salesorder/confirm/${pi._id}`);
    if (res?.success) await refreshAll(pi._id);
  };

  const openPayModal = (pi: any, type: 'deposit' | 'balance') => {
    const defaultAmount =
      type === 'deposit'
        ? pi.depositAmount || Number(((pi.total || 0) * ((pi.depositPercent ?? 30) / 100)).toFixed(2))
        : Math.max(0, Number((pi.total || 0) - (pi.depositPaidAmount || 0)));
    payForm.setFieldsValue({
      amount: defaultAmount,
      remark: type === 'deposit' ? '微信工作通知确认已收定金' : '微信工作通知确认已收尾款',
    });
    setPayModal({ open: true, type, pi });
  };

  const handleSubmitPayment = async () => {
    const values = await payForm.validateFields();
    const targetId = payModal.pi._id;
    const endpoint =
      payModal.type === 'deposit'
        ? `salesorder/confirm-deposit/${targetId}`
        : `salesorder/confirm-balance/${targetId}`;
    const res = await tradePost(endpoint, values);
    if (res?.success) {
      setPayModal({ open: false, type: 'deposit', pi: null });
      await refreshAll(targetId);
    }
  };

  const handleConvertInvoice = async (pi: any) => {
    const res = await tradePost(`salesorder/convert/${pi._id}`);
    if (res?.success) {
      await refreshAll(pi._id);
      if (res.result?._id) {
        message.success('正式发票 (Invoice) 已生成！');
      }
    }
  };

  const handleMarkShipped = async () => {
    const values = await shipForm.validateFields();
    const targetId = shipModal.pi._id;
    const res = await tradePost(`salesorder/mark-shipped/${targetId}`, values);
    if (res?.success) {
      setShipModal({ open: false, pi: null });
      await refreshAll(targetId);
    }
  };

  const handleDelete = async (id: string) => {
    const res = await tradeDelete(`salesorder/delete/${id}`);
    if (res?.success) fetchList();
  };

  const handleChangePriority = async (pi: any, priority: string) => {
    const res = await tradePost(`salesorder/priority/${pi._id}`, { priority });
    if (res?.success) {
      fetchList();
    }
  };

  const columns = [
    {
      title: 'PI No. / 版本',
      key: 'piNo',
      width: 195,
      render: (_: any, r: any) => {
        const isNew = isNewOrDraftPi(r);
        const isAction = isActionHighlightPi(r);
        return (
          <Space direction="vertical" size={2}>
            <Space size={4} wrap>
              <Button
                type="link"
                style={{ padding: 0, height: 'auto', fontWeight: 700 }}
                onClick={() => openProgressDrawer(r._id)}
              >
                {r.piCode || `PI-${r.year}-${String(r.number).padStart(4, '0')}`}
              </Button>
              {isNew && (
                <Tag color="gold" style={{ margin: 0, fontWeight: 600 }}>
                  <span className="ruiking-pulse-dot" />
                  新做 PI
                </Tag>
              )}
              {!isNew && isAction && (
                <Tag color="blue" style={{ margin: 0, fontWeight: 600 }}>
                  待推进
                </Tag>
              )}
            </Space>
            <Space size={4}>
              <Tag color="geekblue">{`V${r.version || 1}`}</Tag>
              {r.taskProgress?.alerts > 0 && <Tag color="red">变更待跟单确认</Tag>}
            </Space>
            {r.shippingTrackingNo && (
              <Text type="secondary" style={{ fontSize: 11 }}>
                提单：{r.shippingTrackingNo}
              </Text>
            )}
          </Space>
        );
      },
    },
    {
      title: '客户 / 业务员',
      key: 'client',
      width: 150,
      render: (_: any, r: any) => (
        <div>
          <div style={{ fontWeight: 500 }}>{r.client?.name || '-'}</div>
          <Text type="secondary" style={{ fontSize: 12 }}>
            业务：{r.fromName || r.createdBy?.name || '-'}
          </Text>
        </div>
      ),
    },
    {
      title: '订单优先级',
      dataIndex: 'priority',
      key: 'priority',
      width: 120,
      sorter: (a: any, b: any) =>
        (PI_PRIORITY_META[a.priority || 'normal']?.weight ?? 2) -
        (PI_PRIORITY_META[b.priority || 'normal']?.weight ?? 2),
      render: (priority: string, r: any) => {
        const val = priority || 'normal';
        const pm = PI_PRIORITY_META[val] || PI_PRIORITY_META.normal;
        const isClosed = ['shipped', 'delivered', 'cancelled'].includes(r.status);
        if (isOwner && !isClosed) {
          return (
            <Select
              size="small"
              value={val}
              style={{ width: 96 }}
              onChange={(nextVal) => handleChangePriority(r, nextVal)}
              options={[
                { value: 'urgent', label: <Tag color="red" style={{ margin: 0 }}>紧急</Tag> },
                { value: 'high', label: <Tag color="orange" style={{ margin: 0 }}>高优</Tag> },
                { value: 'normal', label: <Tag color="blue" style={{ margin: 0 }}>普通</Tag> },
                { value: 'low', label: <Tag color="default" style={{ margin: 0 }}>低</Tag> },
              ]}
            />
          );
        }
        return (
          <Tooltip title={isOwner ? '已完结订单' : '仅外贸经理可调整 PI 优先级'}>
            <Tag color={pm.color} icon={<FlagOutlined />}>
              {pm.label}
            </Tag>
          </Tooltip>
        );
      },
    },
    {
      title: '产品明细 & 采购来源',
      key: 'items',
      render: (_: any, r: any) => (
        <div style={{ fontSize: 12 }}>
          {(r.items || []).slice(0, 3).map((it: any, idx: number) => (
            <div key={idx}>
              <Tag color={it.supplyType === 'outsourced' ? 'gold' : 'green'} style={{ fontSize: 11 }}>
                {it.supplierName || (it.supplyType === 'outsourced' ? '外购' : '自产')}
              </Tag>
              <b>{it.model || ''}</b> {it.itemName} × {it.quantity}（${it.price}）
            </div>
          ))}
          {(r.items || []).length > 3 && <Text type="secondary">共 {r.items.length} 款产品...</Text>}
        </div>
      ),
    },
    {
      title: '总额 / 收款节点',
      key: 'money',
      width: 185,
      render: (_: any, r: any) => (
        <div style={{ fontSize: 12 }}>
          <div style={{ fontWeight: 600, fontSize: 14, color: '#0958d9' }}>
            {r.currency || 'USD'} ${Number(r.total || 0).toFixed(2)}
          </div>
          <div style={{ color: '#666' }}>
            {Number(r.totalCbm || 0).toFixed(2)} m³ ｜ {Number(r.totalGw || 0).toFixed(1)} KG
          </div>
          <div style={{ marginTop: 4 }}>
            {r.depositConfirmed ? (
              <Tag color="green">定金已收 ${r.depositPaidAmount}</Tag>
            ) : (
              <Tag>定金待收</Tag>
            )}
            {r.balanceConfirmed && <Tag color="cyan">尾款已收</Tag>}
          </div>
        </div>
      ),
    },
    {
      title: '实时全流程进度',
      key: 'progress',
      width: 220,
      render: (_: any, r: any) => {
        const meta = STATUS_MAP[r.status] || { label: r.status, color: 'default', step: 0 };
        const stepIdx = getPiStepIndex(r);
        const pct = r.status === 'cancelled' ? 0 : Math.round(((stepIdx + 1) / 6) * 100);
        const tp = r.taskProgress || { total: 0, ready: 0 };
        return (
          <div style={{ cursor: 'pointer' }} onClick={() => openProgressDrawer(r._id)}>
            <Tag color={meta.color} style={{ marginBottom: 4 }}>
              {meta.label}
            </Tag>
            <Progress
              percent={pct}
              size="small"
              status={r.status === 'shipped' ? 'success' : 'active'}
              showInfo={false}
            />
            <div style={{ fontSize: 11, color: '#666', marginTop: 2 }}>
              {tp.total > 0 ? (
                <span>
                  跟单备货：<b>{tp.ready}/{tp.total}</b> 已完成
                  {tp.earliestDue ? ` · 交期 ${dayjs(tp.earliestDue).format('MM-DD')}` : ''}
                </span>
              ) : (
                <span>阶段 {stepIdx + 1}/6（点此看明细进度）</span>
              )}
            </div>
          </div>
        );
      },
    },
    {
      title: '流程操作',
      key: 'actions',
      width: 310,
      fixed: 'right' as const,
      render: (_: any, r: any) => {
        const isDraft = ['draft', 'pending'].includes(r.status);
        const isLocked = ['invoiced', 'shipped', 'delivered'].includes(r.status);

        return (
          <Space wrap size={[6, 6]}>
            <Button
              size="small"
              icon={<NodeIndexOutlined />}
              onClick={() => openProgressDrawer(r._id)}
            >
              看进度
            </Button>

            {!isLocked && (
              <Button
                size="small"
                icon={<EditOutlined />}
                onClick={() => {
                  setEditingPi(r);
                  setEditorOpen(true);
                }}
              >
                {isDraft ? '编辑 PI' : '升版改单'}
              </Button>
            )}

            <Dropdown
              menu={{
                items: [
                  {
                    key: 'pdf_full',
                    label: '导出客户版 PI — 全额版 (PDF)',
                    onClick: () =>
                      tradeDownload(
                        `salesorder/export-pdf/${r._id}?amountMode=full`,
                        `${r.piCode || `PI-${r.year}-${r.number}`}_V${r.version || 1}_全额.pdf`
                      ),
                  },
                  {
                    key: 'pdf_deposit',
                    label: `导出客户版 PI — 仅定金版 ${r.depositPercent ?? 30}% (PDF)`,
                    onClick: () =>
                      tradeDownload(
                        `salesorder/export-pdf/${r._id}?amountMode=deposit`,
                        `${r.piCode || `PI-${r.year}-${r.number}`}_V${r.version || 1}_定金.pdf`
                      ),
                  },
                  { type: 'divider' as const },
                  {
                    key: 'excel_full',
                    label: '导出客户版 PI — 全额版 (Excel，隐藏底价)',
                    onClick: () =>
                      tradeDownload(
                        `salesorder/export-excel/${r._id}?amountMode=full`,
                        `${r.piCode || `PI-${r.year}-${r.number}`}_V${r.version || 1}_全额.xlsx`
                      ),
                  },
                  {
                    key: 'excel_deposit',
                    label: `导出客户版 PI — 仅定金版 ${r.depositPercent ?? 30}% (Excel)`,
                    onClick: () =>
                      tradeDownload(
                        `salesorder/export-excel/${r._id}?amountMode=deposit`,
                        `${r.piCode || `PI-${r.year}-${r.number}`}_V${r.version || 1}_定金.xlsx`
                      ),
                  },
                  { type: 'divider' as const },
                  {
                    key: 'packing',
                    label: '导出箱单 Packing List (PDF)',
                    onClick: () =>
                      tradeDownload(
                        `salesorder/export-packing-list/${r._id}`,
                        `${(r.piCode || `PL-${r.year}-${r.number}`).replace(/^PI/i, 'PL')}_PackingList.pdf`
                      ),
                  },
                  {
                    key: 'internal',
                    label: '导出内部版 Excel（含黄色采购底价与供应商）',
                    onClick: () =>
                      tradeDownload(
                        `salesorder/export-excel/${r._id}?internal=1`,
                        `${r.piCode || `PI-${r.year}-${r.number}`}_内部核算.xlsx`
                      ),
                  },
                ],
              }}
            >
              <Button size="small" icon={<FileExcelOutlined />}>
                导出 PI / 单证 <DownOutlined />
              </Button>
            </Dropdown>

            {isDraft && Number(r.depositPercent ?? 30) > 0 && (
              <Button
                size="small"
                type="primary"
                icon={<DollarOutlined />}
                onClick={() => openPayModal(r, 'deposit')}
              >
                确认定金并推跟单
              </Button>
            )}

            {isDraft && Number(r.depositPercent ?? 30) === 0 && (
              <Popconfirm
                title="此单定金比例为 0%（免定金），确定直接推送至跟单工作台？"
                onConfirm={() => handleConfirmCustomer(r)}
              >
                <Button size="small" type="primary" icon={<SendOutlined />}>
                  免定金推跟单
                </Button>
              </Popconfirm>
            )}

            {!isDraft && !r.depositConfirmed && !isLocked && (
              <Button size="small" icon={<DollarOutlined />} onClick={() => openPayModal(r, 'deposit')}>
                补录定金
              </Button>
            )}

            {!isDraft && !r.balanceConfirmed && !isLocked && (
              <Button
                size="small"
                type={r.status === 'ready_to_ship' ? 'primary' : 'default'}
                icon={<CheckCircleOutlined />}
                onClick={() => openPayModal(r, 'balance')}
              >
                确认尾款
              </Button>
            )}

            {!isDraft && !r.convertedInvoice && (
              <Tooltip
                title={
                  r.balanceConfirmed
                    ? '尾款已确认，点击生成正式 Commercial Invoice'
                    : '需先收到微信打款通知并点击【确认尾款】后才可生成正式 Invoice'
                }
              >
                <Button
                  size="small"
                  type="primary"
                  disabled={!r.balanceConfirmed}
                  icon={<FileDoneOutlined />}
                  onClick={() => handleConvertInvoice(r)}
                >
                  生成 Invoice
                </Button>
              </Tooltip>
            )}

            {r.convertedInvoice && (
              <Button
                size="small"
                type="link"
                icon={<EyeOutlined />}
                onClick={() => navigate(`/invoice/read/${r.convertedInvoice}`)}
              >
                看发票
              </Button>
            )}

            {r.convertedInvoice && r.status !== 'shipped' && (
              <Button
                size="small"
                type="primary"
                icon={<CarOutlined />}
                onClick={() => {
                  shipForm.resetFields();
                  setShipModal({ open: true, pi: r });
                }}
              >
                发货完结
              </Button>
            )}

            {isDraft && (
              <Popconfirm title="确定删除此 PI 草稿？" onConfirm={() => handleDelete(r._id)}>
                <Button size="small" danger icon={<DeleteOutlined />} />
              </Popconfirm>
            )}
          </Space>
        );
      },
    },
  ];

  const activePi = progressDrawer.pi;
  const activeStep = getPiStepIndex(activePi);

  const clientOptions = Array.from(
    new Map(
      list
        .filter((r) => r.client?._id)
        .map((r) => [String(r.client._id), { value: String(r.client._id), label: r.client.name }])
    ).values()
  );

  const filteredList = list.filter((r) => {
    if (clientFilter) {
      const cid = typeof r.client === 'object' && r.client ? String(r.client._id) : String(r.client || '');
      if (cid !== clientFilter) return false;
    }
    if (statusFilter && r.status !== statusFilter) return false;
    if (paymentFilter === 'deposit_unpaid' && r.depositConfirmed) return false;
    if (paymentFilter === 'deposit_paid' && !r.depositConfirmed) return false;
    if (paymentFilter === 'balance_paid' && !r.balanceConfirmed) return false;
    if (paymentFilter === 'balance_unpaid' && r.balanceConfirmed) return false;
    if (dateRange && dateRange[0] && dateRange[1]) {
      const d = dayjs(r.date || r.created);
      if (d.isBefore(dateRange[0].startOf('day')) || d.isAfter(dateRange[1].endOf('day'))) {
        return false;
      }
    }
    if (searchKeyword.trim()) {
      const kw = searchKeyword.trim().toLowerCase();
      const piCode = (r.piCode || `PI-${r.year}-${String(r.number).padStart(4, '0')}`).toLowerCase();
      const itemsText = (r.items || [])
        .map((it: any) => `${it.model || ''} ${it.itemName || ''} ${it.supplierName || ''}`)
        .join(' ')
        .toLowerCase();
      const match =
        piCode.includes(kw) ||
        String(r.client?.name || '').toLowerCase().includes(kw) ||
        String(r.fromName || r.createdBy?.name || '').toLowerCase().includes(kw) ||
        String(r.shippingTrackingNo || '').toLowerCase().includes(kw) ||
        String(r.notes || '').toLowerCase().includes(kw) ||
        itemsText.includes(kw);
      if (!match) return false;
    }
    return true;
  });

  const resetFilters = () => {
    setSearchKeyword('');
    setClientFilter('');
    setStatusFilter('');
    setPaymentFilter('');
    setDateRange(null);
    if (searchParams.get('clientId') || searchParams.get('piId')) {
      setSearchParams({});
    }
  };

  return (
    <div style={{ padding: '20px 24px' }}>
      <Card
        title={`形式发票 (Proforma Invoice) 管理（共 ${filteredList.length} 单）`}
        extra={
          <Space>
            <Button icon={<ReloadOutlined />} onClick={fetchList}>
              刷新
            </Button>
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => {
                setEditingPi(null);
                setEditorOpen(true);
              }}
            >
              新建 PI
            </Button>
          </Space>
        }
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 10,
            marginBottom: 14,
            padding: '10px 12px',
            background: 'var(--rk-bg-subtle, #fafafa)',
            borderRadius: 6,
            border: '1px solid var(--rk-border, #f0f0f0)',
          }}
        >
          <Input.Search
            allowClear
            placeholder="检索 PI单号 / 客户 / 业务员 / 型号 / 产品 / 供应商 / 提单号..."
            style={{ width: 320 }}
            value={searchKeyword}
            onChange={(e) => setSearchKeyword(e.target.value)}
          />
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="按客户筛选 PI"
            style={{ width: 180 }}
            value={clientFilter || undefined}
            onChange={(v) => setClientFilter(v || '')}
            options={clientOptions}
          />
          <Select
            allowClear
            placeholder="按流转状态筛选"
            style={{ width: 175 }}
            value={statusFilter || undefined}
            onChange={(v) => setStatusFilter(v || '')}
            options={Object.entries(STATUS_MAP).map(([val, m]) => ({
              value: val,
              label: m.label,
            }))}
          />
          <Select
            allowClear
            placeholder="按收款状态筛选"
            style={{ width: 150 }}
            value={paymentFilter || undefined}
            onChange={(v) => setPaymentFilter(v || '')}
            options={[
              { value: 'deposit_unpaid', label: '待收定金' },
              { value: 'deposit_paid', label: '已收定金' },
              { value: 'balance_unpaid', label: '待收尾款' },
              { value: 'balance_paid', label: '已收尾款' },
            ]}
          />
          <DatePicker.RangePicker
            placeholder={['开始日期', '结束日期']}
            value={dateRange}
            onChange={(vals) => setDateRange(vals)}
          />
          {(searchKeyword || clientFilter || statusFilter || paymentFilter || dateRange) && (
            <Button onClick={resetFilters}>重置检索</Button>
          )}
        </div>
        <Space wrap size={[8, 8]} style={{ marginBottom: 12 }}>
          <Tag
            color="gold"
            style={{ cursor: 'pointer', padding: '4px 10px', fontSize: 13, fontWeight: 600 }}
            onClick={() => setStatusFilter(statusFilter === 'draft' ? '' : 'draft')}
          >
            <span className="ruiking-pulse-dot" />
            待收定金 PI：{list.filter((p) => isNewOrDraftPi(p)).length} 单
          </Tag>
          <Tag
            color="processing"
            style={{ cursor: 'pointer', padding: '4px 10px', fontSize: 13 }}
            onClick={() => setStatusFilter(statusFilter === 'in_production' ? '' : 'in_production')}
          >
            定金已收 / 生产中：{list.filter((p) => ['confirmed', 'in_production'].includes(p.status)).length} 单
          </Tag>
          <Tag
            color="orange"
            style={{ cursor: 'pointer', padding: '4px 10px', fontSize: 13, fontWeight: 600 }}
            onClick={() => setStatusFilter(statusFilter === 'ready_to_ship' ? '' : 'ready_to_ship')}
          >
            货齐待尾款 / 待出最终发票：{list.filter((p) => ['ready_to_ship', 'balance_paid'].includes(p.status)).length} 单
          </Tag>
        </Space>
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          message="流程：先新建 PI 并导出「全额版」或「仅定金版」发给客户 → 收到定金后点击【确认定金并推跟单】，系统才自动推送给跟单排产/采购 → 备货完工后催收尾款 → 生成最终正式发票 (Commercial Invoice) 并登记发货。"
        />
        <Table
          rowKey="_id"
          loading={loading}
          columns={columns}
          dataSource={filteredList}
          rowClassName={(r: any) =>
            isNewOrDraftPi(r)
              ? 'row-highlight-new-pi'
              : isActionHighlightPi(r)
              ? 'row-highlight-action-pi'
              : ''
          }
          pagination={{ pageSize: 10 }}
          scroll={{ x: 1280 }}
        />
      </Card>

      {/* PI Full Lifecycle Progress Drawer */}
      <Drawer
        title={
          activePi
            ? `订单全流程进度追踪：${activePi.piCode || `PI-${activePi.year}-${String(activePi.number).padStart(4, '0')}`} (V${activePi.version || 1})`
            : '订单全流程进度'
        }
        open={progressDrawer.open}
        onClose={() => setProgressDrawer((prev) => ({ ...prev, open: false }))}
        width={820}
      >
        {progressDrawer.loading ? (
          <div style={{ padding: 60, textAlign: 'center' }}>
            <Spin size="large" />
          </div>
        ) : activePi ? (
          <>
            <Steps
              current={activeStep}
              size="small"
              style={{ marginBottom: 24 }}
              items={[
                {
                  title: '1. 创建并发送 PI',
                  description: activePi.created ? dayjs(activePi.created).format('MM-DD HH:mm') : '',
                },
                {
                  title: '2. 确认定金推跟单',
                  description: activePi.depositConfirmed
                    ? `定金已收 (${dayjs(activePi.depositPaidAt).format('MM-DD')})`
                    : '未收定金(未推跟单)',
                },
                {
                  title: '3. 生产/采购跟单',
                  description:
                    progressDrawer.tasks.length > 0
                      ? `${progressDrawer.tasks.filter((t) => t.status === 'ready').length}/${progressDrawer.tasks.filter((t) => t.status !== 'cancelled').length} 已备齐`
                      : '待推送',
                },
                {
                  title: '4. 确认尾款',
                  description: activePi.balanceConfirmed
                    ? `已收 $${activePi.balancePaidAmount}`
                    : '待微信确认',
                },
                {
                  title: '5. 正式 Invoice',
                  description: activePi.convertedInvoice ? '已开票' : '未生成',
                },
                {
                  title: '6. 发货完结',
                  description: activePi.shippedAt
                    ? dayjs(activePi.shippedAt).format('MM-DD')
                    : '待出运',
                },
              ]}
            />

            <Descriptions bordered size="small" column={2} style={{ marginBottom: 16 }}>
              <Descriptions.Item label="客户">{activePi.client?.name || '-'}</Descriptions.Item>
              <Descriptions.Item label="业务员">
                {activePi.fromName || activePi.createdBy?.name || '-'}
              </Descriptions.Item>
              <Descriptions.Item label="PI 总额">
                <Text strong style={{ color: '#0958d9' }}>
                  {activePi.currency || 'USD'} ${Number(activePi.total || 0).toFixed(2)}
                </Text>
              </Descriptions.Item>
              <Descriptions.Item label="体积 / 毛重">
                {Number(activePi.totalCbm || 0).toFixed(2)} m³ / {Number(activePi.totalGw || 0).toFixed(1)} KG
              </Descriptions.Item>
              <Descriptions.Item label="定金确认">
                {activePi.depositConfirmed ? (
                  <Tag color="green">
                    已收 ${activePi.depositPaidAmount}（{dayjs(activePi.depositPaidAt).format('YYYY-MM-DD')}）
                  </Tag>
                ) : (
                  <Tag>未确认（应付 ${activePi.depositAmount || 0}）</Tag>
                )}
                {activePi.depositRemark && (
                  <div style={{ fontSize: 11, color: '#666' }}>{activePi.depositRemark}</div>
                )}
              </Descriptions.Item>
              <Descriptions.Item label="尾款确认">
                {activePi.balanceConfirmed ? (
                  <Tag color="cyan">
                    已收 ${activePi.balancePaidAmount}（{dayjs(activePi.balancePaidAt).format('YYYY-MM-DD')}）
                  </Tag>
                ) : (
                  <Tag>未确认</Tag>
                )}
                {activePi.balanceRemark && (
                  <div style={{ fontSize: 11, color: '#666' }}>{activePi.balanceRemark}</div>
                )}
              </Descriptions.Item>
              <Descriptions.Item label="发货与提单" span={2}>
                {activePi.shippingTrackingNo ? (
                  <span>
                    <Tag color="purple">已发货完结</Tag>
                    承运商：{activePi.shippingCarrier || '-'} ｜ 提单号：<b>{activePi.shippingTrackingNo}</b>
                  </span>
                ) : (
                  <Text type="secondary">尚未登记发货提单号</Text>
                )}
              </Descriptions.Item>
            </Descriptions>

            <Divider titlePlacement="start">关联生产 / 采购跟单实时进度</Divider>
            <Table
              rowKey="_id"
              size="small"
              pagination={false}
              dataSource={progressDrawer.tasks}
              locale={{
                emptyText:
                  '该 PI 尚未确认收到定金，暂未推送至跟单端。先导出「全额版」或「仅定金版」PI 发给客户，收到定金后点击下方【确认定金并推跟单】将立即同步至跟单工作台。',
              }}
              columns={[
                { title: '跟单号', dataIndex: 'taskNo', width: 140 },
                {
                  title: '产品 & 供货来源',
                  render: (_: any, t: any) => (
                    <div>
                      <Tag color={t.supplyType === 'outsourced' ? 'gold' : 'green'}>
                        {t.supplyType === 'outsourced' ? '外购' : '自产'}
                      </Tag>
                      <b>{t.itemName}</b>
                      {t.supplierName && (
                        <div style={{ fontSize: 11, color: '#666' }}>来源：{t.supplierName}</div>
                      )}
                      {t.changeAlert && t.changeAlert !== 'none' && (
                        <Tag color="red" style={{ marginTop: 2 }}>
                          变更待跟单确认：{t.changeDetail}
                        </Tag>
                      )}
                    </div>
                  ),
                },
                { title: '数量', dataIndex: 'quantity', width: 65 },
                {
                  title: '预计交期',
                  dataIndex: 'expectedReadyDate',
                  width: 105,
                  render: (d: string) => (d ? dayjs(d).format('YYYY-MM-DD') : '-'),
                },
                {
                  title: '当前状态',
                  dataIndex: 'status',
                  width: 115,
                  render: (s: string, t: any) => {
                    const m = TASK_STATUS_TAG[s] || { label: s, color: 'default' };
                    return (
                      <div>
                        <Tag color={m.color}>{m.label}</Tag>
                        {t.actualReadyDate && (
                          <div style={{ fontSize: 11, color: '#52c41a' }}>
                            完工 {dayjs(t.actualReadyDate).format('MM-DD')}
                          </div>
                        )}
                      </div>
                    );
                  },
                },
                { title: '跟单备注', dataIndex: 'notes', ellipsis: true },
              ]}
            />

            <Divider />
            <Space wrap>
              {['draft', 'pending'].includes(activePi.status) && Number(activePi.depositPercent ?? 30) > 0 && (
                <Button type="primary" icon={<DollarOutlined />} onClick={() => openPayModal(activePi, 'deposit')}>
                  确认定金并推跟单
                </Button>
              )}
              {['draft', 'pending'].includes(activePi.status) && Number(activePi.depositPercent ?? 30) === 0 && (
                <Popconfirm
                  title="免定金直接推送至跟单工作台？"
                  onConfirm={() => handleConfirmCustomer(activePi)}
                >
                  <Button type="primary" icon={<SendOutlined />}>
                    免定金推跟单
                  </Button>
                </Popconfirm>
              )}
              {!['draft', 'pending', 'invoiced', 'shipped', 'delivered'].includes(activePi.status) &&
                !activePi.depositConfirmed && (
                  <Button icon={<DollarOutlined />} onClick={() => openPayModal(activePi, 'deposit')}>
                    补录定金
                  </Button>
                )}
              {!['draft', 'pending', 'invoiced', 'shipped', 'delivered'].includes(activePi.status) &&
                !activePi.balanceConfirmed && (
                  <Button
                    type="primary"
                    icon={<CheckCircleOutlined />}
                    onClick={() => openPayModal(activePi, 'balance')}
                  >
                    微信确认尾款
                  </Button>
                )}
              {activePi.balanceConfirmed && !activePi.convertedInvoice && (
                <Button
                  type="primary"
                  icon={<FileDoneOutlined />}
                  onClick={() => handleConvertInvoice(activePi)}
                >
                  生成最终正式发票
                </Button>
              )}
              {activePi.convertedInvoice && (
                <Button
                  icon={<EyeOutlined />}
                  onClick={() => navigate(`/invoice/read/${activePi.convertedInvoice}`)}
                >
                  查看最终正式发票
                </Button>
              )}
              {activePi.convertedInvoice && activePi.status !== 'shipped' && (
                <Button
                  type="primary"
                  icon={<CarOutlined />}
                  onClick={() => {
                    shipForm.resetFields();
                    setShipModal({ open: true, pi: activePi });
                  }}
                >
                  登记发货完结
                </Button>
              )}
              <Button
                icon={<FileExcelOutlined />}
                onClick={() =>
                  tradeDownload(
                    `salesorder/export-pdf/${activePi._id}?amountMode=full`,
                    `${activePi.piCode || `PI-${activePi.year}-${activePi.number}`}_全额.pdf`
                  )
                }
              >
                导出全额 PI (PDF)
              </Button>
              <Button
                onClick={() =>
                  tradeDownload(
                    `salesorder/export-pdf/${activePi._id}?amountMode=deposit`,
                    `${activePi.piCode || `PI-${activePi.year}-${activePi.number}`}_定金.pdf`
                  )
                }
              >
                导出仅定金 PI (PDF)
              </Button>
              <Button
                onClick={() =>
                  tradeDownload(
                    `salesorder/export-packing-list/${activePi._id}`,
                    `${(activePi.piCode || `PL-${activePi.year}-${activePi.number}`).replace(/^PI/i, 'PL')}_PackingList.pdf`
                  )
                }
              >
                导出箱单 (PDF)
              </Button>
            </Space>

            <Divider titlePlacement="start" style={{ marginTop: 24 }}>
              业务员 PI 跟进记录（继续跟进）
            </Divider>
            <Form form={followForm} layout="vertical" style={{ marginBottom: 14 }}>
              <Form.Item
                name="content"
                style={{ marginBottom: 8 }}
                rules={[{ required: true, message: '请输入本次跟进内容' }]}
              >
                <Input.TextArea
                  rows={2}
                  placeholder="记录本单 PI 跟进情况（如：已发新版 PI 给客户、催收 30% 定金、确认装柜日期...）"
                />
              </Form.Item>
              <Space>
                <Form.Item name="nextFollowDate" style={{ marginBottom: 0 }}>
                  <DatePicker placeholder="计划下次跟进日（选填）" />
                </Form.Item>
                <Button type="primary" loading={savingFollow} onClick={handleAddPiFollowUp}>
                  保存跟进记录
                </Button>
              </Space>
            </Form>
            {(activePi.followUpLogs || []).length > 0 ? (
              <Timeline
                items={(activePi.followUpLogs || []).map((log: any, idx: number) => ({
                  key: idx,
                  color: idx === 0 ? 'green' : 'gray',
                  children: (
                    <div style={{ fontSize: 12 }}>
                      <Text strong>{log.createdByName || '业务员'}</Text>
                      <Text type="secondary" style={{ marginLeft: 6 }}>
                        {log.createdAt ? dayjs(log.createdAt).format('YYYY-MM-DD HH:mm') : ''}
                      </Text>
                      {log.nextFollowDate && (
                        <Tag color="orange" style={{ marginLeft: 6, fontSize: 11 }}>
                          下次跟进：{dayjs(log.nextFollowDate).format('YYYY-MM-DD')}
                        </Tag>
                      )}
                      <div style={{ marginTop: 2, whiteSpace: 'pre-wrap' }}>{log.content}</div>
                    </div>
                  ),
                }))}
              />
            ) : (
              <Text type="secondary" style={{ fontSize: 12 }}>
                暂无本单跟进记录，在上方添加第一条吧。
              </Text>
            )}

            <Divider titlePlacement="start" style={{ marginTop: 24 }}>
              操作溯源记录（谁在什么时候干了什么）
            </Divider>
            {progressDrawer.logs.length > 0 ? (
              <Timeline
                items={progressDrawer.logs.map((log: any) => ({
                  key: log._id,
                  color: 'blue',
                  children: (
                    <div style={{ fontSize: 12 }}>
                      <div>
                        <Text strong>{log.operatorName}</Text>
                        <Tag style={{ marginLeft: 6, fontSize: 11 }}>{log.action}</Tag>
                        <Text type="secondary" style={{ marginLeft: 6 }}>
                          {log.created ? dayjs(log.created).format('YYYY-MM-DD HH:mm:ss') : ''}
                        </Text>
                      </div>
                      {log.detail && <div style={{ color: '#666', marginTop: 2 }}>{log.detail}</div>}
                    </div>
                  ),
                }))}
              />
            ) : (
              <Text type="secondary" style={{ fontSize: 12 }}>
                暂无后续操作记录，接下来对本单的每次改单、确认、跟单、收款、开票、发货都会自动记录在这里。
              </Text>
            )}
          </>
        ) : null}
      </Drawer>

      <TradeDocumentEditor
        mode="pi"
        open={editorOpen}
        initialDoc={editingPi}
        onCancel={() => setEditorOpen(false)}
        onSave={handleSavePi}
      />

      <Modal
        title={
          payModal.type === 'deposit'
            ? ['draft', 'pending'].includes(payModal.pi?.status)
              ? '确认收到定金并自动推送至跟单工作台'
              : '微信打款确认 — 登记定金'
            : '微信打款确认 — 登记尾款'
        }
        open={payModal.open}
        onCancel={() => setPayModal({ open: false, type: 'deposit', pi: null })}
        onOk={handleSubmitPayment}
        okText={
          payModal.type === 'deposit' && ['draft', 'pending'].includes(payModal.pi?.status)
            ? '确认定金到账并推跟单'
            : '确认已到账'
        }
      >
        <Form form={payForm} layout="vertical">
          <Form.Item name="amount" label="到账金额 (USD)" rules={[{ required: true }]}>
            <InputNumber min={0} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="remark" label="微信工作通知 / 水单备注">
            <Input.TextArea rows={3} placeholder="如：财务微信群已确认到账，水单号..." />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="登记发货信息并完结订单"
        open={shipModal.open}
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
