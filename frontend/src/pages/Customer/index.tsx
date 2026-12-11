import { useState, useEffect, useCallback } from 'react';
import {
  Card,
  Table,
  Button,
  Space,
  Modal,
  Form,
  Input,
  Upload,
  Popconfirm,
  Tag,
} from 'antd';
import {
  PlusOutlined,
  EditOutlined,
  DeleteOutlined,
  ReloadOutlined,
  DownloadOutlined,
  FileExcelOutlined,
} from '@ant-design/icons';
import {
  tradeGet,
  tradePost,
  tradePatch,
  tradeDelete,
  tradeUpload,
  tradeDownload,
} from '@/request/tradeApi';

export default function CustomerPage() {
  const [list, setList] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [searchText, setSearchText] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [submitting, setSubmitting] = useState(false);
  const [form] = Form.useForm();

  const fetchList = useCallback(async () => {
    setLoading(true);
    try {
      const res: any = await tradeGet('client/list?items=100&sortBy=created&sortValue=-1');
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
    setModalOpen(true);
  };

  const openEdit = (r: any) => {
    setEditing(r);
    form.setFieldsValue(r);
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

  const filtered = list.filter((c) => {
    if (!searchText.trim()) return true;
    const kw = searchText.toLowerCase();
    return (
      String(c.name || '').toLowerCase().includes(kw) ||
      String(c.email || '').toLowerCase().includes(kw) ||
      String(c.phone || '').toLowerCase().includes(kw) ||
      String(c.country || '').toLowerCase().includes(kw)
    );
  });

  const columns = [
    {
      title: '客户名称 / 公司名',
      dataIndex: 'name',
      width: 220,
      render: (v: string) => <span style={{ fontWeight: 600 }}>{v}</span>,
    },
    {
      title: '国家 / 地区',
      dataIndex: 'country',
      width: 110,
      render: (v: string) => (v ? <Tag color="blue">{v}</Tag> : '-'),
    },
    { title: '电话 / WhatsApp', dataIndex: 'phone', width: 160 },
    { title: '邮箱 (Email)', dataIndex: 'email', width: 210 },
    { title: '地址', dataIndex: 'address', ellipsis: true },
    {
      title: '操作',
      width: 140,
      fixed: 'right' as const,
      render: (_: any, r: any) => (
        <Space>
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

  return (
    <div style={{ padding: '20px 24px' }}>
      <Card
        title="客户信息管理"
        extra={
          <Space wrap>
            <Input.Search
              allowClear
              placeholder="搜客户名 / 国家 / 邮箱 / 电话..."
              style={{ width: 230 }}
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
            />
            <Button
              icon={<DownloadOutlined />}
              onClick={() => tradeDownload('client/import-template', '客户批量导入模板.xlsx')}
            >
              下载导入模板
            </Button>
            <Upload accept=".xlsx,.xls" showUploadList={false} beforeUpload={handleImport}>
              <Button icon={<FileExcelOutlined />} loading={importing}>
                批量导入 Excel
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
          pagination={{ pageSize: 15 }}
          scroll={{ x: 960 }}
        />
      </Card>

      <Modal
        title={editing ? '编辑客户资料' : '新建客户'}
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        onOk={handleSave}
        confirmLoading={submitting}
        okText="保存"
      >
        <Form form={form} layout="vertical">
          <Form.Item name="name" label="客户名称 / 公司名" rules={[{ required: true, message: '请输入客户名称' }]}>
            <Input placeholder="例如：ABC Bakery Supplies LLC" />
          </Form.Item>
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
    </div>
  );
}
