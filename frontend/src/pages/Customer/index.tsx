import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import {
  Card,
  Table,
  Button,
  Space,
  Modal,
  Form,
  Input,
  InputNumber,
  Select,
  Upload,
  Popconfirm,
  Tag,
  Drawer,
  Descriptions,
  Steps,
  Progress,
  Timeline,
  DatePicker,
  Divider,
  Spin,
  Typography,
  Empty,
  message,
} from 'antd';
import {
  PlusOutlined,
  EditOutlined,
  DeleteOutlined,
  ReloadOutlined,
  DownloadOutlined,
  FileExcelOutlined,
  NodeIndexOutlined,
  SendOutlined,
  DollarOutlined,
  CheckCircleOutlined,
  FileDoneOutlined,
  CarOutlined,
  EyeOutlined,
  UserOutlined,
  MessageOutlined,
  ShoppingOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { selectCurrentAdmin } from '@/redux/auth/selectors';
import {
  tradeGet,
  tradePost,
  tradePatch,
  tradeDelete,
  tradeUpload,
  tradeDownload,
} from '@/request/tradeApi';
import TradeDocumentEditor from '@/components/TradeDocumentEditor';
import { useRealtimeRefresh } from '@/realtime/tradeRealtime';
import { formatTradeMoney } from '@/utils/currencies';

const { Text } = Typography;

const PI_STATUS_MAP: Record<string, { label: string; color: string }> = {
  draft: { label: '待收定金（未推跟单）', color: 'default' },
  pending: { label: '待收定金（未推跟单）', color: 'default' },
  confirmed: { label: '定金已收 → 已推跟单', color: 'blue' },
  in_production: { label: '生产 / 采购跟单中', color: 'processing' },
  ready_to_ship: { label: '货已备齐 · 待收尾款', color: 'orange' },
  balance_paid: { label: '尾款已确认 · 可出最终发票', color: 'green' },
  invoiced: { label: '已出最终正式发票', color: 'cyan' },
  shipped: { label: '已发货完结', color: 'purple' },
  delivered: { label: '已签收完结', color: 'purple' },
  cancelled: { label: '已取消', color: 'red' },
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

function getOwnerName(record: any): string {
  return record?.assigned?.name || record?.createdBy?.name || '未分配';
}

function isNewHighlightPi(pi: any): boolean {
  if (!pi) return false;
  return ['draft', 'pending'].includes(pi.status);
}

export default function CustomerPage() {
  const navigate = useNavigate();
  const currentAdmin: any = useSelector(selectCurrentAdmin);
  const isOwner = (currentAdmin?.role || 'owner') === 'owner';

  const [list, setList] = useState<any[]>([]);
  const [salesUsers, setSalesUsers] = useState<any[]>([]);
  const [salesFilter, setSalesFilter] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [searchText, setSearchText] = useState('');

  // Client create/edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [submitting, setSubmitting] = useState(false);
  const [form] = Form.useForm();

  // Client Follow-up & PI Progress Drawer
  const [progressDrawer, setProgressDrawer] = useState<{
    open: boolean;
    loading: boolean;
    client: any;
    pis: any[];
    leads: any[];
    quotes: any[];
  }>({ open: false, loading: false, client: null, pis: [], leads: [], quotes: [] });

  // Quick follow-up input state per PI inside drawer
  const [followDrafts, setFollowDrafts] = useState<
    Record<string, { content: string; nextFollowDate: any }>
  >({});
  const [savingFollowPiId, setSavingFollowPiId] = useState<string>('');

  // PI Editor modal (create new PI for this client or edit/revise existing PI)
  const [piEditor, setPiEditor] = useState<{ open: boolean; initialDoc: any; isEdit: boolean }>({
    open: false,
    initialDoc: null,
    isEdit: false,
  });

  // Deposit / Balance confirm modal
  const [payModal, setPayModal] = useState<{
    open: boolean;
    type: 'deposit' | 'balance';
    pi: any;
  }>({ open: false, type: 'deposit', pi: null });
  const [payForm] = Form.useForm();

  // Shipped modal
  const [shipModal, setShipModal] = useState<{ open: boolean; pi: any }>({
    open: false,
    pi: null,
  });
  const [shipForm] = Form.useForm();

  const fetchList = useCallback(async () => {
    setLoading(true);
    try {
      const qs = isOwner && salesFilter ? `?salesId=${encodeURIComponent(salesFilter)}` : '';
      const res: any = await tradeGet(`client/progress-board${qs}`);
      setList(res?.success && Array.isArray(res.result) ? res.result : []);
    } finally {
      setLoading(false);
    }
  }, [isOwner, salesFilter]);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  useRealtimeRefresh(['client', 'lead', 'quote', 'pi', 'fulfillment', 'invoice'], () => {
    fetchList();
    if (progressDrawer.open && progressDrawer.client?._id) {
      openClientProgress(progressDrawer.client._id);
    }
  });

  useEffect(() => {
    if (!isOwner) return;
    tradeGet('admin/list').then((res: any) => {
      if (res?.success && Array.isArray(res.result)) {
        setSalesUsers(res.result.filter((u: any) => u.role === 'owner' || u.role === 'sales'));
      }
    });
  }, [isOwner]);

  const openClientProgress = async (clientId: string) => {
    setProgressDrawer((prev) => ({ ...prev, open: true, loading: true }));
    const res: any = await tradeGet(`client/progress/${clientId}`);
    if (res?.success && res.result) {
      setProgressDrawer({
        open: true,
        loading: false,
        client: res.result.client,
        pis: res.result.pis || [],
        leads: res.result.leads || [],
        quotes: res.result.quotes || [],
      });
    } else {
      setProgressDrawer((prev) => ({ ...prev, loading: false }));
    }
  };

  const refreshDrawerAndList = async () => {
    await fetchList();
    if (progressDrawer.open && progressDrawer.client?._id) {
      await openClientProgress(progressDrawer.client._id);
    }
  };

  const openCreate = () => {
    setEditing(null);
    form.resetFields();
    if (isOwner && currentAdmin?._id) {
      form.setFieldsValue({ assigned: currentAdmin._id });
    }
    setModalOpen(true);
  };

  const openEdit = (r: any) => {
    setEditing(r);
    form.setFieldsValue({
      ...r,
      assigned:
        (typeof r.assigned === 'object' && r.assigned ? r.assigned._id : r.assigned) ||
        (typeof r.createdBy === 'object' && r.createdBy ? r.createdBy._id : r.createdBy),
    });
    setModalOpen(true);
  };

  const handleSave = async () => {
    const values = await form.validateFields();
    setSubmitting(true);
    try {
      const res = editing
        ? await tradePatch(`client/update/${editing._id}`, values)
        : await tradePost('client/create', values);
      if (res?.success) {
        setModalOpen(false);
        fetchList();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    const res = await tradeDelete(`client/delete/${id}`);
    if (res?.success) fetchList();
  };

  const handleImport = async (file: File) => {
    setImporting(true);
    try {
      const res: any = await tradeUpload('client/import-excel', file);
      if (res?.success) fetchList();
    } finally {
      setImporting(false);
    }
    return false;
  };

  // --- PI Follow-up Actions inside Client Drawer ---
  const handleSavePiFollowUp = async (piId: string) => {
    const draft = followDrafts[piId];
    if (!draft?.content?.trim()) {
      message.warning('请填写本次跟进内容');
      return;
    }
    setSavingFollowPiId(piId);
    try {
      const res: any = await tradePost(`salesorder/followup/${piId}`, {
        content: draft.content.trim(),
        nextFollowDate: draft.nextFollowDate ? draft.nextFollowDate.toISOString() : undefined,
      });
      if (res?.success) {
        setFollowDrafts((prev) => ({ ...prev, [piId]: { content: '', nextFollowDate: null } }));
        await refreshDrawerAndList();
      }
    } finally {
      setSavingFollowPiId('');
    }
  };

  const handleSavePiEditor = async (payload: Record<string, any>) => {
    const res = piEditor.isEdit && piEditor.initialDoc?._id
      ? await tradePatch(`salesorder/update/${piEditor.initialDoc._id}`, payload)
      : await tradePost('salesorder/create', payload);
    if (res?.success) {
      setPiEditor({ open: false, initialDoc: null, isEdit: false });
      await refreshDrawerAndList();
    }
  };

  const handleConfirmCustomer = async (pi: any) => {
    const res = await tradePost(`salesorder/confirm/${pi._id}`);
    if (res?.success) await refreshDrawerAndList();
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
      await refreshDrawerAndList();
    }
  };

  const handleConvertInvoice = async (pi: any) => {
    const res = await tradePost(`salesorder/convert/${pi._id}`);
    if (res?.success) {
      message.success('正式发票 (Invoice) 已生成！');
      await refreshDrawerAndList();
    }
  };

  const handleMarkShipped = async () => {
    const values = await shipForm.validateFields();
    const res = await tradePost(`salesorder/mark-shipped/${shipModal.pi._id}`, values);
    if (res?.success) {
      setShipModal({ open: false, pi: null });
      await refreshDrawerAndList();
    }
  };

  const filtered = list.filter((c) => {
    if (!searchText.trim()) return true;
    const kw = searchText.toLowerCase();
    return (
      String(c.name || '').toLowerCase().includes(kw) ||
      String(c.email || '').toLowerCase().includes(kw) ||
      String(c.phone || '').toLowerCase().includes(kw) ||
      String(c.country || '').toLowerCase().includes(kw) ||
      String(c.assigned?.name || '').toLowerCase().includes(kw) ||
      String(c.createdBy?.name || '').toLowerCase().includes(kw) ||
      String(c.progressSummary?.latestPi?.piCode || '').toLowerCase().includes(kw)
    );
  });

  const columns = [
    {
      title: '客户名称 / 国家',
      dataIndex: 'name',
      width: 210,
      render: (v: string, r: any) => (
        <div>
          <Button
            type="link"
            style={{ padding: 0, height: 'auto', fontWeight: 600 }}
            onClick={() => openClientProgress(r._id)}
          >
            {v}
          </Button>
          <div>{r.country ? <Tag color="blue" style={{ marginTop: 2 }}>{r.country}</Tag> : null}</div>
        </div>
      ),
    },
    {
      title: '归属业务员 / 创建人',
      key: 'owner',
      width: 150,
      render: (_: any, r: any) => {
        const ownerName = getOwnerName(r);
        const creatorName = r.createdBy?.name;
        return (
          <div>
            <Tag color="geekblue" icon={<UserOutlined />}>
              {ownerName}
            </Tag>
            {creatorName && creatorName !== ownerName && (
              <div style={{ fontSize: 11, color: '#888', marginTop: 2 }}>创建：{creatorName}</div>
            )}
          </div>
        );
      },
    },
    {
      title: 'PI 与跟进进度（按客户）',
      key: 'progress',
      width: 310,
      render: (_: any, r: any) => {
        const ps = r.progressSummary || {};
        const latestPi = ps.latestPi;
        const latestLog = ps.latestFollowUp;
        const statusMeta = latestPi
          ? PI_STATUS_MAP[latestPi.status] || { label: latestPi.status, color: 'default' }
          : null;
        return (
          <div style={{ fontSize: 12 }}>
            {latestPi ? (
              <div>
                <Space size={4} wrap>
                  <Text strong>{latestPi.piCode}</Text>
                  {isNewHighlightPi(latestPi) && (
                    <Tag color="gold" style={{ margin: 0, fontWeight: 600 }}>
                      <span className="ruiking-pulse-dot" />
                      新 PI
                    </Tag>
                  )}
                  <Tag color={statusMeta?.color} style={{ margin: 0 }}>
                    {statusMeta?.label}
                  </Tag>
                  {ps.piCount > 1 && <Tag style={{ margin: 0 }}>共 {ps.piCount} 单 PI</Tag>}
                </Space>
                <div style={{ color: '#666', marginTop: 2 }}>
                  总额 {formatTradeMoney(latestPi.total, latestPi.currency)} {latestPi.currency || 'USD'}
                  {latestPi.taskProgress?.total > 0 && (
                    <span style={{ marginLeft: 8, color: '#1677ff' }}>
                      备货 {latestPi.taskProgress.ready}/{latestPi.taskProgress.total}
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <Text type="secondary">
                暂无 PI（线索 {ps.leadCount || 0} ｜ 报价 {ps.quoteCount || 0}）
              </Text>
            )}
            {latestLog && (
              <div
                style={{
                  marginTop: 4,
                  color: '#555',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  maxWidth: 290,
                }}
                title={latestLog.content}
              >
                <MessageOutlined style={{ marginRight: 4, color: '#1677ff' }} />
                {latestLog.content}
                {latestLog.nextFollowDate && (
                  <Tag color="orange" style={{ marginLeft: 6, fontSize: 11 }}>
                    下次 {dayjs(latestLog.nextFollowDate).format('MM-DD')}
                  </Tag>
                )}
              </div>
            )}
          </div>
        );
      },
    },
    {
      title: '联系方式',
      key: 'contact',
      width: 190,
      render: (_: any, r: any) => (
        <div style={{ fontSize: 12 }}>
          <div>{r.phone || '-'}</div>
          <div style={{ color: '#666' }}>{r.email || '-'}</div>
        </div>
      ),
    },
    {
      title: '操作',
      width: 220,
      fixed: 'right' as const,
      render: (_: any, r: any) => (
        <Space>
          <Button
            size="small"
            type="primary"
            icon={<NodeIndexOutlined />}
            onClick={() => openClientProgress(r._id)}
          >
            跟进 PI
          </Button>
          <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(r)}>
            编辑
          </Button>
          <Popconfirm title="确定删除该客户？" onConfirm={() => handleDelete(r._id)}>
            <Button size="small" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const activeClient = progressDrawer.client;

  return (
    <div style={{ padding: '20px 24px' }}>
      <Card
        title={
          <Space>
            <span>客户信息与跟进进度</span>
            <Tag color={isOwner ? 'purple' : 'blue'}>
              {isOwner ? '外贸经理 · 可查看全部业务员客户' : '普通业务员 · 仅显示本人客户'}
            </Tag>
          </Space>
        }
        extra={
          <Space wrap>
            {isOwner && (
              <Select
                allowClear
                placeholder="按业务员筛选（全部）"
                style={{ width: 170 }}
                value={salesFilter || undefined}
                onChange={(v) => setSalesFilter(v || '')}
                options={salesUsers.map((u: any) => ({
                  value: u._id,
                  label: `${u.name} (${u.role === 'owner' ? '经理' : '业务'})`,
                }))}
              />
            )}
            <Input.Search
              allowClear
              placeholder="搜客户名 / 业务员 / PI号 / 国家..."
              style={{ width: 230 }}
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
            />
            <Button
              icon={<DownloadOutlined />}
              onClick={() => tradeDownload('client/import-template', '客户批量导入模板.xlsx')}
            >
              导入模板
            </Button>
            <Upload accept=".xlsx,.xls" showUploadList={false} beforeUpload={handleImport}>
              <Button icon={<FileExcelOutlined />} loading={importing}>
                导入 Excel
              </Button>
            </Upload>
            <Button icon={<ReloadOutlined />} onClick={fetchList}>
              刷新
            </Button>
            <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
              新建客户
            </Button>
          </Space>
        }
      >
        <Table
          rowKey="_id"
          loading={loading}
          columns={columns}
          dataSource={filtered}
          rowClassName={(r: any) => {
            const lp = r.progressSummary?.latestPi;
            if (!lp) return '';
            if (isNewHighlightPi(lp)) return 'row-highlight-new-pi';
            if (['ready_to_ship', 'balance_paid'].includes(lp.status)) return 'row-highlight-action-pi';
            return '';
          }}
          pagination={{ pageSize: 15 }}
          scroll={{ x: 1120 }}
        />
      </Card>

      {/* Client Create / Edit Modal */}
      <Modal
        title={editing ? '编辑客户资料' : '新建客户'}
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        onOk={handleSave}
        confirmLoading={submitting}
        okText="保存"
      >
        <Form form={form} layout="vertical">
          <Form.Item
            name="name"
            label="客户名称 / 公司名"
            rules={[{ required: true, message: '请输入客户名称' }]}
          >
            <Input placeholder="例如：ABC Bakery Supplies LLC" />
          </Form.Item>
          {isOwner && (
            <Form.Item name="assigned" label="归属业务员（外贸经理可指派）">
              <Select
                allowClear
                placeholder="默认归属当前创建人"
                options={salesUsers.map((u: any) => ({
                  value: u._id,
                  label: `${u.name} (${u.email})`,
                }))}
              />
            </Form.Item>
          )}
          <Form.Item name="country" label="国家 / 地区">
            <Input placeholder="例如：US / UK / UAE / Australia" />
          </Form.Item>
          <Form.Item name="phone" label="电话 / WhatsApp">
            <Input placeholder="+1 ..." />
          </Form.Item>
          <Form.Item name="email" label="邮箱 (Email)">
            <Input placeholder="buyer@company.com" />
          </Form.Item>
          <Form.Item name="address" label="详细地址">
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
      </Modal>

      {/* Per-Client Follow-up Progress & PI Continuation Drawer */}
      <Drawer
        title={
          activeClient ? `客户跟进进度：${activeClient.name}` : '客户跟进进度与 PI 续跟'
        }
        open={progressDrawer.open}
        onClose={() =>
          setProgressDrawer({ open: false, loading: false, client: null, pis: [], leads: [], quotes: [] })
        }
        width={840}
        extra={
          activeClient && (
            <Space>
              <Button
                type="primary"
                icon={<ShoppingOutlined />}
                onClick={() =>
                  setPiEditor({
                    open: true,
                    isEdit: false,
                    initialDoc: { client: activeClient, items: [] },
                  })
                }
              >
                为该客户新建 PI
              </Button>
              <Button onClick={() => navigate(`/salesorder?clientId=${activeClient._id}`)}>
                在 PI 页查看
              </Button>
            </Space>
          )
        }
      >
        {progressDrawer.loading ? (
          <div style={{ textAlign: 'center', padding: 60 }}>
            <Spin size="large" />
          </div>
        ) : activeClient ? (
          <>
            <Descriptions bordered size="small" column={2} style={{ marginBottom: 16 }}>
              <Descriptions.Item label="归属业务员">
                <Tag color="geekblue" icon={<UserOutlined />}>
                  {getOwnerName(activeClient)}
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label="创建人">
                {activeClient.createdBy?.name || getOwnerName(activeClient)}
              </Descriptions.Item>
              <Descriptions.Item label="国家 / 地区">{activeClient.country || '-'}</Descriptions.Item>
              <Descriptions.Item label="电话 / WhatsApp">{activeClient.phone || '-'}</Descriptions.Item>
              <Descriptions.Item label="邮箱">{activeClient.email || '-'}</Descriptions.Item>
              <Descriptions.Item label="地址">{activeClient.address || '-'}</Descriptions.Item>
            </Descriptions>

            <Divider titlePlacement="start">
              该客户的 PI 跟进进度（共 {progressDrawer.pis.length} 张）
            </Divider>

            {progressDrawer.pis.length === 0 ? (
              <Empty description="该客户暂无形式发票 (PI)">
                <Button
                  type="primary"
                  icon={<PlusOutlined />}
                  onClick={() =>
                    setPiEditor({
                      open: true,
                      isEdit: false,
                      initialDoc: { client: activeClient, items: [] },
                    })
                  }
                >
                  立即为该客户创建首张 PI
                </Button>
              </Empty>
            ) : (
              <Space direction="vertical" size={16} style={{ width: '100%' }}>
                {progressDrawer.pis.map((pi: any) => {
                  const statusMeta = PI_STATUS_MAP[pi.status] || {
                    label: pi.status,
                    color: 'default',
                  };
                  const tp = pi.taskProgress || { total: 0, ready: 0, alerts: 0 };
                  const pct = tp.total > 0 ? Math.round((tp.ready / tp.total) * 100) : 0;
                  const draft = followDrafts[pi._id] || { content: '', nextFollowDate: null };
                  const canEditPi = !['invoiced', 'shipped', 'delivered', 'cancelled'].includes(
                    pi.status
                  );

                  const isNewCard = isNewHighlightPi(pi);
                  return (
                    <Card
                      key={pi._id}
                      size="small"
                      style={{
                        borderColor: isNewCard ? '#faad14' : '#d9e6ff',
                        borderWidth: isNewCard ? 2 : 1,
                      }}
                      styles={isNewCard ? { header: { background: 'var(--rk-gold-header-bg, #fffbe6)' } } : undefined}
                      title={
                        <Space wrap>
                          <Text strong style={{ fontSize: 15 }}>
                            {pi.piCode || `PI-${pi.year}-${String(pi.number).padStart(4, '0')}`}
                          </Text>
                          {isNewCard && (
                            <Tag color="gold" style={{ margin: 0, fontWeight: 600 }}>
                              <span className="ruiking-pulse-dot" />
                              新做 PI
                            </Tag>
                          )}
                          <Tag color="geekblue">{`V${pi.version || 1}`}</Tag>
                          <Tag color={statusMeta.color}>{statusMeta.label}</Tag>
                          <Text strong style={{ color: '#0958d9' }}>
                            {formatTradeMoney(pi.total, pi.currency)} {pi.currency || 'USD'}
                          </Text>
                          {pi.depositConfirmed && <Tag color="green">定金已收</Tag>}
                          {pi.balanceConfirmed && <Tag color="green">尾款已收</Tag>}
                        </Space>
                      }
                      extra={
                        <Button
                          type="link"
                          size="small"
                          onClick={() => navigate(`/salesorder?piId=${pi._id}`)}
                        >
                          完整详情 / 日志
                        </Button>
                      }
                    >
                      <Steps
                        size="small"
                        current={getPiStepIndex(pi)}
                        style={{ marginBottom: 12 }}
                        items={[
                          { title: '发PI收定金' },
                          { title: '定金推跟单' },
                          { title: '生产/采购' },
                          { title: '备齐/尾款' },
                          { title: '最终发票' },
                          { title: '已发货' },
                        ]}
                      />

                      {tp.total > 0 && (
                        <div style={{ marginBottom: 10 }}>
                          <Space style={{ width: '100%', justifyContent: 'space-between' }}>
                            <Text type="secondary" style={{ fontSize: 12 }}>
                              跟单备货进度：{tp.ready} / {tp.total} 项完工
                              {tp.alerts > 0 && (
                                <Tag color="red" style={{ marginLeft: 8 }}>
                                  {tp.alerts} 项变更待跟单确认
                                </Tag>
                              )}
                            </Text>
                          </Space>
                          <Progress percent={pct} size="small" status={pct === 100 ? 'success' : 'active'} />
                        </div>
                      )}

                      {/* Direct continuation actions for this PI */}
                      <Space wrap size={[6, 6]} style={{ marginBottom: 12 }}>
                        {canEditPi && (
                          <Button
                            size="small"
                            icon={<EditOutlined />}
                            onClick={() =>
                              setPiEditor({ open: true, isEdit: true, initialDoc: pi })
                            }
                          >
                            {['draft', 'pending'].includes(pi.status) ? '继续编辑 PI' : '改单升版 PI'}
                          </Button>
                        )}
                        {['draft', 'pending'].includes(pi.status) && Number(pi.depositPercent ?? 30) > 0 && (
                          <Button
                            size="small"
                            type="primary"
                            icon={<DollarOutlined />}
                            onClick={() => openPayModal(pi, 'deposit')}
                          >
                            确认定金并推跟单
                          </Button>
                        )}
                        {['draft', 'pending'].includes(pi.status) && Number(pi.depositPercent ?? 30) === 0 && (
                          <Popconfirm
                            title="免定金直接推送至跟单工作台？"
                            onConfirm={() => handleConfirmCustomer(pi)}
                          >
                            <Button size="small" type="primary" icon={<SendOutlined />}>
                              免定金推跟单
                            </Button>
                          </Popconfirm>
                        )}
                        {!['draft', 'pending', 'invoiced', 'shipped', 'delivered', 'cancelled'].includes(
                          pi.status
                        ) &&
                          !pi.depositConfirmed && (
                            <Button
                              size="small"
                              icon={<DollarOutlined />}
                              onClick={() => openPayModal(pi, 'deposit')}
                            >
                              补录定金
                            </Button>
                          )}
                        {!['draft', 'pending', 'invoiced', 'shipped', 'delivered', 'cancelled'].includes(
                          pi.status
                        ) &&
                          !pi.balanceConfirmed && (
                            <Button
                              size="small"
                              type="primary"
                              icon={<CheckCircleOutlined />}
                              onClick={() => openPayModal(pi, 'balance')}
                            >
                              微信确认尾款
                            </Button>
                          )}
                        {pi.balanceConfirmed && !pi.convertedInvoice && (
                          <Button
                            size="small"
                            type="primary"
                            icon={<FileDoneOutlined />}
                            onClick={() => handleConvertInvoice(pi)}
                          >
                            生成最终正式发票
                          </Button>
                        )}
                        {pi.convertedInvoice && (
                          <Button
                            size="small"
                            icon={<EyeOutlined />}
                            onClick={() => navigate(`/invoice/read/${pi.convertedInvoice}`)}
                          >
                            查看最终正式发票
                          </Button>
                        )}
                        {pi.convertedInvoice && pi.status !== 'shipped' && (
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
                        <Button
                          size="small"
                          icon={<FileExcelOutlined />}
                          onClick={() =>
                            tradeDownload(
                              `salesorder/export-pdf/${pi._id}?amountMode=full`,
                              `${pi.piCode || `PI-${pi.year}-${pi.number}`}_全额.pdf`
                            )
                          }
                        >
                          全额 PI (PDF)
                        </Button>
                        <Button
                          size="small"
                          onClick={() =>
                            tradeDownload(
                              `salesorder/export-pdf/${pi._id}?amountMode=deposit`,
                              `${pi.piCode || `PI-${pi.year}-${pi.number}`}_定金.pdf`
                            )
                          }
                        >
                          仅定金 PI (PDF)
                        </Button>
                      </Space>

                      {/* Quick PI Follow-up Log Entry */}
                      <div
                        style={{
                          background: 'var(--rk-bg-subtle, #fafafa)',
                          border: '1px solid var(--rk-border, #f0f0f0)',
                          borderRadius: 6,
                          padding: 10,
                        }}
                      >
                        <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                          继续跟进记录（{pi.piCode || `PI-${pi.number}`}）
                        </div>
                        <Space.Compact style={{ width: '100%', marginBottom: 8 }}>
                          <Input
                            placeholder="记录本次跟进内容（如：已催定金 / 客户确认电压参数 / 预计周五打款...）"
                            value={draft.content}
                            onChange={(e) =>
                              setFollowDrafts((prev) => ({
                                ...prev,
                                [pi._id]: { ...draft, content: e.target.value },
                              }))
                            }
                            onPressEnter={() => handleSavePiFollowUp(pi._id)}
                          />
                          <DatePicker
                            placeholder="下次跟进日"
                            style={{ width: 150 }}
                            value={draft.nextFollowDate}
                            onChange={(d) =>
                              setFollowDrafts((prev) => ({
                                ...prev,
                                [pi._id]: { ...draft, nextFollowDate: d },
                              }))
                            }
                          />
                          <Button
                            type="primary"
                            loading={savingFollowPiId === pi._id}
                            onClick={() => handleSavePiFollowUp(pi._id)}
                          >
                            保存跟进
                          </Button>
                        </Space.Compact>

                        {(pi.followUpLogs || []).length > 0 ? (
                          <Timeline
                            style={{ marginTop: 8, marginBottom: 0 }}
                            items={(pi.followUpLogs || []).slice(0, 6).map((log: any, idx: number) => ({
                              key: idx,
                              color: idx === 0 ? 'blue' : 'gray',
                              children: (
                                <div style={{ fontSize: 12 }}>
                                  <Text type="secondary">
                                    {log.createdByName || '业务员'} ·{' '}
                                    {log.createdAt
                                      ? dayjs(log.createdAt).format('YYYY-MM-DD HH:mm')
                                      : ''}
                                  </Text>
                                  {log.nextFollowDate && (
                                    <Tag color="orange" style={{ marginLeft: 6, fontSize: 11 }}>
                                      下次跟进：{dayjs(log.nextFollowDate).format('YYYY-MM-DD')}
                                    </Tag>
                                  )}
                                  <div style={{ marginTop: 2, whiteSpace: 'pre-wrap' }}>
                                    {log.content}
                                  </div>
                                </div>
                              ),
                            }))}
                          />
                        ) : (
                          <Text type="secondary" style={{ fontSize: 12 }}>
                            暂无该 PI 的跟进记录，在上方记录第一条跟进吧。
                          </Text>
                        )}
                      </div>
                    </Card>
                  );
                })}
              </Space>
            )}

            {/* Historical Lead Follow-up Logs for this Client */}
            {progressDrawer.leads.length > 0 && (
              <>
                <Divider titlePlacement="start" style={{ marginTop: 24 }}>
                  该客户关联线索的历史跟进（{progressDrawer.leads.length} 条线索）
                </Divider>
                <Space direction="vertical" size={8} style={{ width: '100%' }}>
                  {progressDrawer.leads.map((lead: any) => (
                    <Card key={lead._id} size="small">
                      <Space style={{ marginBottom: 6 }}>
                        <Text strong>
                          {lead.firstName} {lead.lastName || ''}
                        </Text>
                        {lead.source && <Tag>{lead.source}</Tag>}
                        <Text type="secondary" style={{ fontSize: 12 }}>
                          业务员：{getOwnerName(lead)}
                        </Text>
                      </Space>
                      {lead.notes && (
                        <div style={{ fontSize: 12, color: '#555', marginBottom: 6 }}>
                          意向备注：{lead.notes}
                        </div>
                      )}
                      {(lead.followUpLogs || []).length > 0 ? (
                        <Timeline
                          style={{ marginBottom: 0 }}
                          items={(lead.followUpLogs || []).slice(0, 4).map((log: any, idx: number) => ({
                            key: idx,
                            color: idx === 0 ? 'green' : 'gray',
                            children: (
                              <div style={{ fontSize: 12 }}>
                                <Text type="secondary">
                                  {log.createdByName || '业务员'} ·{' '}
                                  {log.createdAt
                                    ? dayjs(log.createdAt).format('YYYY-MM-DD HH:mm')
                                    : ''}
                                </Text>
                                <div style={{ marginTop: 2 }}>{log.content}</div>
                              </div>
                            ),
                          }))}
                        />
                      ) : (
                        <Text type="secondary" style={{ fontSize: 12 }}>
                          暂无线索跟进记录
                        </Text>
                      )}
                    </Card>
                  ))}
                </Space>
              </>
            )}
          </>
        ) : null}
      </Drawer>

      {/* PI Editor (Create new PI for client / Edit or revise PI) */}
      <TradeDocumentEditor
        mode="pi"
        open={piEditor.open}
        initialDoc={piEditor.initialDoc}
        onCancel={() => setPiEditor({ open: false, initialDoc: null, isEdit: false })}
        onSave={handleSavePiEditor}
      />

      {/* Deposit / Balance Modal */}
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

      {/* Shipped Modal */}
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
