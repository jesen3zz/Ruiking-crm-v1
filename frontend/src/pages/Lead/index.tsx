import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Card,
  Table,
  Button,
  Tag,
  Space,
  Modal,
  Form,
  Input,
  Select,
  Popconfirm,
  Typography,
  Alert,
  Drawer,
  Timeline,
  DatePicker,
  Badge,
  message,
} from 'antd';
import {
  PlusOutlined,
  EditOutlined,
  DeleteOutlined,
  ReloadOutlined,
  FileTextOutlined,
  ShoppingOutlined,
  MessageOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { tradeGet, tradePost, tradePatch, tradeDelete } from '@/request/tradeApi';
import AutoCompleteAsync from '@/components/AutoCompleteAsync';
import TradeDocumentEditor from '@/components/TradeDocumentEditor';

const { Text } = Typography;

const LEAD_STATUS: Record<string, { label: string; color: string }> = {
  new: { label: '新线索', color: 'blue' },
  reached: { label: '已联系', color: 'gold' },
  interested: { label: '有意向', color: 'green' },
  'not interested': { label: '无意向', color: 'default' },
};

export default function LeadPage() {
  const navigate = useNavigate();
  const [list, setList] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchText, setSearchText] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [submitting, setSubmitting] = useState(false);
  const [form] = Form.useForm();

  // Direct Quote / PI creation from Lead
  const [docEditor, setDocEditor] = useState<{
    open: boolean;
    mode: 'quote' | 'pi';
    initialDoc: any;
    sourceLeadId?: string;
  }>({ open: false, mode: 'pi', initialDoc: null });

  // Follow-up logs drawer
  const [followDrawer, setFollowDrawer] = useState<{ open: boolean; lead: any }>({
    open: false,
    lead: null,
  });
  const [followForm] = Form.useForm();
  const [savingFollow, setSavingFollow] = useState(false);

  const handleAddFollowUp = async () => {
    if (!followDrawer.lead) return;
    const values = await followForm.validateFields();
    setSavingFollow(true);
    try {
      const res: any = await tradePost(`lead/followup/${followDrawer.lead._id}`, {
        content: values.content,
        nextFollowDate: values.nextFollowDate ? values.nextFollowDate.toISOString() : undefined,
      });
      if (res?.success && res.result) {
        followForm.resetFields();
        setFollowDrawer({ open: true, lead: res.result });
        fetchList();
      }
    } finally {
      setSavingFollow(false);
    }
  };

  const fetchList = useCallback(async () => {
    setLoading(true);
    try {
      const res: any = await tradeGet('lead/list?items=100&sortBy=created&sortValue=-1');
      setList(res?.success && Array.isArray(res.result) ? res.result : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  const openCreate = () => {
    setEditing(null);
    form.resetFields();
    form.setFieldsValue({ status: 'new' });
    setModalOpen(true);
  };

  const openEdit = (r: any) => {
    setEditing(r);
    form.setFieldsValue({
      ...r,
      client: typeof r.client === 'object' && r.client ? r.client._id : r.client,
    });
    setModalOpen(true);
  };

  const handleSaveLead = async () => {
    const values = await form.validateFields();
    setSubmitting(true);
    try {
      const res = editing
        ? await tradePatch(`lead/update/${editing._id}`, values)
        : await tradePost('lead/create', values);
      if (res?.success) {
        setModalOpen(false);
        fetchList();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    const res = await tradeDelete(`lead/delete/${id}`);
    if (res?.success) fetchList();
  };

  // Ensure the lead has a linked Client (auto-creates one if not linked yet), then open Quote or PI editor!
  const openDocFromLead = async (lead: any, mode: 'quote' | 'pi') => {
    let clientObj = typeof lead.client === 'object' && lead.client ? lead.client : null;
    let clientId = clientObj?._id || (typeof lead.client === 'string' ? lead.client : '');

    if (!clientId) {
      const clientName = lead.company || `${lead.firstName || ''} ${lead.lastName || ''}`.trim();
      const createClientRes: any = await tradePost(
        'client/create',
        {
          name: clientName || '新线索客户',
          email: lead.email || '',
          phone: lead.phone || '',
          country: lead.country || '',
          address: lead.address || '',
        },
        false
      );
      if (!createClientRes?.success || !createClientRes?.result?._id) {
        message.error('自动为线索建档客户失败，请先手动关联客户');
        return;
      }
      clientId = createClientRes.result._id;
      clientObj = createClientRes.result;
      // Bind back to lead silently
      await tradePatch(`lead/update/${lead._id}`, { client: clientId }, false);
      message.info(`已自动为线索创建并关联客户「${clientName}」`);
      fetchList();
    }

    setDocEditor({
      open: true,
      mode,
      sourceLeadId: lead._id,
      initialDoc: {
        client: clientObj || clientId,
        lead: lead._id,
        notes: lead.notes ? `线索备注: ${lead.notes}` : '',
        items: [],
      },
    });
  };

  const handleSaveDocFromLead = async (payload: Record<string, any>) => {
    const endpoint = docEditor.mode === 'quote' ? 'quote/create' : 'salesorder/create';
    const res = await tradePost(endpoint, payload);
    if (res?.success) {
      // Mark lead as interested if still new
      if (docEditor.sourceLeadId) {
        await tradePatch(`lead/update/${docEditor.sourceLeadId}`, { status: 'interested' }, false);
      }
      setDocEditor({ open: false, mode: 'pi', initialDoc: null });
      fetchList();
      navigate(docEditor.mode === 'quote' ? '/quote' : '/salesorder');
    }
  };

  const filtered = list.filter((l) => {
    if (!searchText.trim()) return true;
    const kw = searchText.toLowerCase();
    return (
      String(l.firstName || '').toLowerCase().includes(kw) ||
      String(l.company || '').toLowerCase().includes(kw) ||
      String(l.client?.name || '').toLowerCase().includes(kw) ||
      String(l.email || '').toLowerCase().includes(kw) ||
      String(l.notes || '').toLowerCase().includes(kw)
    );
  });

  const columns = [
    {
      title: '关联客户 / 公司',
      key: 'client',
      width: 190,
      render: (_: any, r: any) => (
        <div>
          <Text strong>{r.client?.name || r.company || '-'}</Text>
          {r.client?.name ? (
            <div>
              <Tag color="cyan" style={{ fontSize: 11, marginTop: 2 }}>
                已关联正式客户
              </Tag>
            </div>
          ) : (
            <div style={{ fontSize: 11, color: '#999' }}>未绑客户（建PI时自动转客户）</div>
          )}
        </div>
      ),
    },
    {
      title: '联系人 / 国家',
      key: 'contact',
      width: 150,
      render: (_: any, r: any) => (
        <div>
          <div>
            {r.firstName} {r.lastName || ''}
          </div>
          {r.country && <Tag color="blue">{r.country}</Tag>}
        </div>
      ),
    },
    {
      title: '联系方式',
      key: 'comm',
      width: 190,
      render: (_: any, r: any) => (
        <div style={{ fontSize: 12 }}>
          <div>{r.phone || '-'}</div>
          <div style={{ color: '#666' }}>{r.email || '-'}</div>
        </div>
      ),
    },
    {
      title: '状态 / 来源',
      key: 'status',
      width: 130,
      render: (_: any, r: any) => {
        const meta = LEAD_STATUS[r.status] || { label: r.status || '新线索', color: 'default' };
        return (
          <div>
            <Tag color={meta.color}>{meta.label}</Tag>
            {r.source && <div style={{ fontSize: 11, color: '#888', marginTop: 2 }}>{r.source}</div>}
          </div>
        );
      },
    },
    {
      title: '意向产品 / 跟进备注',
      dataIndex: 'notes',
      ellipsis: true,
    },
    {
      title: '操作（跟进 / 报价 / 建 PI）',
      key: 'actions',
      width: 340,
      fixed: 'right' as const,
      render: (_: any, r: any) => (
        <Space wrap size={[6, 6]}>
          <Badge count={(r.followUpLogs || []).length} size="small" offset={[-2, 0]}>
            <Button
              size="small"
              icon={<MessageOutlined />}
              onClick={() => {
                followForm.resetFields();
                setFollowDrawer({ open: true, lead: r });
              }}
            >
              跟进
            </Button>
          </Badge>
          <Button
            size="small"
            icon={<FileTextOutlined />}
            onClick={() => openDocFromLead(r, 'quote')}
          >
            做报价
          </Button>
          <Button
            size="small"
            type="primary"
            icon={<ShoppingOutlined />}
            onClick={() => openDocFromLead(r, 'pi')}
          >
            直接建 PI
          </Button>
          <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(r)} />
          <Popconfirm title="确定删除该线索？" onConfirm={() => handleDelete(r._id)}>
            <Button size="small" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div style={{ padding: '20px 24px' }}>
      <Card
        title="销售线索（商机）管理"
        extra={
          <Space wrap>
            <Input.Search
              allowClear
              placeholder="搜客户 / 联系人 / 意向备注..."
              style={{ width: 220 }}
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
            />
            <Button icon={<ReloadOutlined />} onClick={fetchList}>
              刷新
            </Button>
            <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
              新建线索
            </Button>
          </Space>
        }
      >
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          message="点击任意线索右侧的【做报价】或【直接建 PI】，会自动带出该线索对应的客户资料并直接挑产品生成单据（若线索尚未绑定客户，系统会自动转档为客户）。"
        />
        <Table
          rowKey="_id"
          loading={loading}
          columns={columns}
          dataSource={filtered}
          pagination={{ pageSize: 12 }}
          scroll={{ x: 1050 }}
        />
      </Card>

      <Modal
        title={editing ? '编辑销售线索' : '新建销售线索'}
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        onOk={handleSaveLead}
        confirmLoading={submitting}
        okText="保存"
      >
        <Form form={form} layout="vertical">
          <Form.Item name="client" label="关联已有客户（选填，选后自动带出公司/邮箱/电话）">
            <AutoCompleteAsync
              entity="client"
              displayLabels={['name']}
              searchFields="name,email,phone"
              withRedirect
              urlToRedirect="/customer"
              redirectLabel="add_new_client"
              placeholder="选择已有客户或留空"
            />
          </Form.Item>
          <Form.Item
            name="firstName"
            label="联系人姓名"
            rules={[{ required: true, message: '请输入联系人姓名' }]}
          >
            <Input placeholder="例如：John / 张经理" />
          </Form.Item>
          <Form.Item name="company" label="客户公司名">
            <Input placeholder="留空则从已选客户自动带出" />
          </Form.Item>
          <Form.Item name="country" label="国家 / 地区">
            <Input placeholder="例如：US / UAE / UK" />
          </Form.Item>
          <Form.Item name="phone" label="电话 / WhatsApp">
            <Input />
          </Form.Item>
          <Form.Item name="email" label="邮箱">
            <Input />
          </Form.Item>
          <Form.Item name="status" label="线索状态">
            <Select
              options={[
                { value: 'new', label: '新线索' },
                { value: 'reached', label: '已联系' },
                { value: 'interested', label: '有意向' },
                { value: 'not interested', label: '无意向' },
              ]}
            />
          </Form.Item>
          <Form.Item name="source" label="线索来源">
            <Input placeholder="例如：阿里国际站 / 广交会 / 官网询盘 / WhatsApp" />
          </Form.Item>
          <Form.Item name="notes" label="意向产品与跟进备注">
            <Input.TextArea rows={3} placeholder="记录客户询盘的型号、数量或定制要求" />
          </Form.Item>
        </Form>
      </Modal>

      <TradeDocumentEditor
        mode={docEditor.mode}
        open={docEditor.open}
        initialDoc={docEditor.initialDoc}
        onCancel={() => setDocEditor({ open: false, mode: 'pi', initialDoc: null })}
        onSave={handleSaveDocFromLead}
      />

      <Drawer
        title={
          followDrawer.lead
            ? `线索跟进记录：${followDrawer.lead.client?.name || followDrawer.lead.company || followDrawer.lead.firstName}`
            : '线索跟进记录'
        }
        open={followDrawer.open}
        onClose={() => setFollowDrawer({ open: false, lead: null })}
        width={520}
      >
        <Form form={followForm} layout="vertical" style={{ marginBottom: 20 }}>
          <Form.Item
            name="content"
            label="本次跟进内容"
            rules={[{ required: true, message: '请输入跟进内容' }]}
          >
            <Input.TextArea rows={3} placeholder="例如：已发 E3D-1A 报价表，客户确认需要 110V 电压，预计周五回复" />
          </Form.Item>
          <Form.Item name="nextFollowDate" label="计划下次跟进日期（选填）">
            <DatePicker style={{ width: '100%' }} />
          </Form.Item>
          <Button type="primary" loading={savingFollow} onClick={handleAddFollowUp}>
            记录一条跟进
          </Button>
        </Form>

        <Timeline
          items={(followDrawer.lead?.followUpLogs || []).map((log: any, idx: number) => ({
            key: idx,
            color: idx === 0 ? 'blue' : 'gray',
            children: (
              <div>
                <div style={{ fontSize: 12, color: '#888' }}>
                  {log.createdByName || '业务员'} ·{' '}
                  {log.createdAt ? dayjs(log.createdAt).format('YYYY-MM-DD HH:mm') : ''}
                  {log.nextFollowDate && (
                    <Tag color="orange" style={{ marginLeft: 8 }}>
                      下次跟进：{dayjs(log.nextFollowDate).format('YYYY-MM-DD')}
                    </Tag>
                  )}
                </div>
                <div style={{ marginTop: 4, whiteSpace: 'pre-wrap' }}>{log.content}</div>
              </div>
            ),
          }))}
        />
        {(followDrawer.lead?.followUpLogs || []).length === 0 && (
          <Text type="secondary">暂无历史跟进记录，在上方添加第一条吧。</Text>
        )}
      </Drawer>
    </div>
  );
}
