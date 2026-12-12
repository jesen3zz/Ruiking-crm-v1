import { useState, useEffect, useCallback } from 'react';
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

export default function FulfillmentWorkbench() {
  const navigate = useNavigate();
  const currentAdmin: any = useSelector(selectCurrentAdmin);
  const role: string = currentAdmin?.role || 'owner';
  const canOperate = role === 'owner' || role === 'merchandiser';

  const [tasks, setTasks] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('all');
  const [searchKeyword, setSearchKeyword] = useState('');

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

  const handleAckChange = async (task: any) => {
    const res = await tradePost(`fulfillmenttask/ack-change/${task._id}`);
    if (res?.success) fetchTasks();
  };

  const openEdit = (task: any) => {
    form.setFieldsValue({
      supplyType: task.supplyType || 'self_produced',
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
    const res = await tradePatch(`fulfillmenttask/update/${editModal.task._id}`, {
      ...values,
      expectedReadyDate: values.expectedReadyDate ? values.expectedReadyDate.toISOString() : undefined,
    });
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

  const getTaskPriority = (t: any) => {
    if (t.changeAlert && t.changeAlert !== 'none' && t.status !== 'cancelled') return 0;
    if (t.status === 'pending') return 1;
    if (t.status === 'in_progress') return 2;
    if (t.status === 'ready') return 3;
    return 4;
  };

  const filteredTasks = tasks
    .filter((t) => {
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
      if (searchKeyword.trim()) {
        const kw = searchKeyword.trim().toLowerCase();
        const piCode = t.pi ? (t.pi.piCode || `PI-${t.pi.year}-${t.pi.number}`).toLowerCase() : '';
        const match =
          String(t.taskNo || '').toLowerCase().includes(kw) ||
          piCode.includes(kw) ||
          String(t.clientName || t.client?.name || '').toLowerCase().includes(kw) ||
          String(t.salesOwner?.name || '').toLowerCase().includes(kw) ||
          String(t.itemName || '').toLowerCase().includes(kw) ||
          String(t.supplierName || '').toLowerCase().includes(kw) ||
          String(t.notes || '').toLowerCase().includes(kw);
        if (!match) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const pa = getTaskPriority(a);
      const pb = getTaskPriority(b);
      if (pa !== pb) return pa - pb;
      return new Date(b.created || 0).getTime() - new Date(a.created || 0).getTime();
    });

  const columns = [
    {
      title: '跟单号 / 来源 PI',
      key: 'taskNo',
      width: 210,
      render: (_: any, r: any) => {
        const hasAlert = Boolean(r.changeAlert && r.changeAlert !== 'none');
        const isNewPush = r.status === 'pending';
        const isRecent24h =
          r.created && Date.now() - new Date(r.created).getTime() < 24 * 3600 * 1000;
        return (
          <div>
            <Space size={4} wrap>
              <Text strong>{r.taskNo}</Text>
              {hasAlert && (
                <Tag color="red" style={{ margin: 0, fontWeight: 600 }}>
                  <span className="ruiking-pulse-dot ruiking-pulse-dot-red" />
                  PI 变更
                </Tag>
              )}
              {!hasAlert && isNewPush && (
                <Tag color="orange" style={{ margin: 0, fontWeight: 600 }}>
                  <span className="ruiking-pulse-dot" />
                  {isRecent24h ? '新推送 · 待接单' : '待接单'}
                </Tag>
              )}
            </Space>
            <div style={{ fontSize: 12, color: '#666', marginTop: 2 }}>
              {r.pi
                ? `${r.pi.piCode || `PI-${r.pi.year}-${String(r.pi.number).padStart(4, '0')}`} V${r.pi.version || 1}`
                : '-'}
            </div>
            <div style={{ fontSize: 12, color: '#888' }}>
              客户：{r.clientName || r.client?.name || '-'}
            </div>
            {r.salesOwner?.name && (
              <div style={{ fontSize: 11, color: '#1677ff' }}>
                推送业务：{r.salesOwner.name}
              </div>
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
      title: '数量 / 备货交期',
      key: 'qty',
      width: 175,
      render: (_: any, r: any) => {
        let dueBadge = null;
        if (r.expectedReadyDate && r.status !== 'ready' && r.status !== 'cancelled') {
          const daysLeft = dayjs(r.expectedReadyDate)
            .startOf('day')
            .diff(dayjs().startOf('day'), 'day');
          if (daysLeft < 0) {
            dueBadge = <Tag color="red">已逾期 {Math.abs(daysLeft)} 天</Tag>;
          } else if (daysLeft <= 3) {
            dueBadge = <Tag color="orange">剩 {daysLeft} 天到期</Tag>;
          }
        }
        return (
          <div>
            <div style={{ fontWeight: 600 }}>数量：{r.quantity}</div>
            <div style={{ fontSize: 12, color: '#666' }}>
              交期：{r.expectedReadyDate ? dayjs(r.expectedReadyDate).format('YYYY-MM-DD') : '未设'}
            </div>
            {dueBadge && <div style={{ marginTop: 2 }}>{dueBadge}</div>}
            {r.purchasePriceCny > 0 && (
              <div style={{ fontSize: 12, color: '#888' }}>采购价：¥{r.purchasePriceCny}</div>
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
              valueStyle={{ color: '#d46b08', fontWeight: 700 }}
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
              valueStyle={{ color: '#cf1322', fontWeight: 700 }}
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
              valueStyle={{ color: '#0958d9', fontWeight: 700 }}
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
              valueStyle={{ color: '#389e0d', fontWeight: 700 }}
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
            message={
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
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          message="支持导出跟单总表 (Excel)、单条工厂生产单 / 供应商采购单 (PDF，自动隐藏客户美金售价)、以及箱单 (Packing List PDF)；货齐并确认尾款后可直接生成 Invoice 与登记发货完结。"
        />
        <Tabs
          activeKey={activeTab}
          onChange={setActiveTab}
          items={[
            { key: 'all', label: `全部任务 (${tasks.length})` },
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
            if (r.changeAlert && r.changeAlert !== 'none') return 'row-highlight-alert-task';
            if (r.status === 'pending') return 'row-highlight-new-task';
            return '';
          }}
          pagination={{ pageSize: 10 }}
          scroll={{ x: 1160 }}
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
        onCancel={() => setEditModal({ open: false, task: null })}
        onOk={handleSaveTask}
        okText="保存更新"
      >
        <Form form={form} layout="vertical">
          <Form.Item name="supplyType" label="供货方式">
            <Select
              options={[
                { value: 'self_produced', label: '自产生产' },
                { value: 'outsourced', label: '外购采购' },
              ]}
            />
          </Form.Item>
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
