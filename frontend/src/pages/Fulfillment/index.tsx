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
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { selectCurrentAdmin } from '@/redux/auth/selectors';
import { tradeGet, tradePatch, tradePost, tradeDownload } from '@/request/tradeApi';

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

  const alertCount = tasks.filter((t) => t.changeAlert && t.changeAlert !== 'none').length;

  const filteredTasks = tasks.filter((t) => {
    if (activeTab === 'self_produced' && t.supplyType !== 'self_produced') return false;
    if (activeTab === 'outsourced' && t.supplyType !== 'outsourced') return false;
    if (activeTab === 'alerts' && !(t.changeAlert && t.changeAlert !== 'none')) return false;
    if (activeTab === 'ready' && t.status !== 'ready') return false;
    if (searchKeyword.trim()) {
      const kw = searchKeyword.trim().toLowerCase();
      const piCode = t.pi ? (t.pi.piCode || `PI-${t.pi.year}-${t.pi.number}`).toLowerCase() : '';
      const match =
        String(t.taskNo || '').toLowerCase().includes(kw) ||
        piCode.includes(kw) ||
        String(t.clientName || t.client?.name || '').toLowerCase().includes(kw) ||
        String(t.itemName || '').toLowerCase().includes(kw) ||
        String(t.supplierName || '').toLowerCase().includes(kw) ||
        String(t.notes || '').toLowerCase().includes(kw);
      if (!match) return false;
    }
    return true;
  });

  const columns = [
    {
      title: '跟单号 / 来源 PI',
      key: 'taskNo',
      width: 175,
      render: (_: any, r: any) => (
        <div>
          <Text strong>{r.taskNo}</Text>
          <div style={{ fontSize: 12, color: '#666' }}>
            {r.pi
              ? `${r.pi.piCode || `PI-${r.pi.year}-${String(r.pi.number).padStart(4, '0')}`} V${r.pi.version || 1}`
              : '-'}
          </div>
          <div style={{ fontSize: 12, color: '#999' }}>客户：{r.clientName || r.client?.name || '-'}</div>
        </div>
      ),
    },
    {
      title: '产品 & 供货来源',
      key: 'product',
      render: (_: any, r: any) => (
        <div>
          <div>
            <Tag color={r.supplyType === 'outsourced' ? 'gold' : 'green'}>
              {r.supplyType === 'outsourced' ? '外购采购' : '自产生产'}
            </Tag>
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
      <Card
        title={role === 'sales' ? '跟单进度追踪（只读）' : '生产 / 采购跟单工作台'}
        extra={
          <Space wrap>
            <Input.Search
              allowClear
              placeholder="检索 跟单号 / PI单号 / 客户 / 供应商 / 产品..."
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
              key: 'self_produced',
              label: `自产生产 (${tasks.filter((t) => t.supplyType === 'self_produced').length})`,
            },
            {
              key: 'outsourced',
              label: `外购采购 (${tasks.filter((t) => t.supplyType === 'outsourced').length})`,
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
              label: `已完成备货 (${tasks.filter((t) => t.status === 'ready').length})`,
            },
          ]}
        />
        <Table
          rowKey="_id"
          loading={loading}
          columns={columns}
          dataSource={filteredTasks}
          pagination={{ pageSize: 10 }}
          scroll={{ x: 1120 }}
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
