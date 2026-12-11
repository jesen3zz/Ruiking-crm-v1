import { useState, useEffect, useCallback } from 'react';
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
} from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, ReloadOutlined } from '@ant-design/icons';
import { tradeGet, tradePost, tradePatch, tradeDelete } from '@/request/tradeApi';

export default function SupplierPage() {
  const [list, setList] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [submitting, setSubmitting] = useState(false);
  const [form] = Form.useForm();

  const fetchList = useCallback(async () => {
    setLoading(true);
    try {
      const res: any = await tradeGet('supplier/list?items=100&sortBy=created&sortValue=-1');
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
    form.setFieldsValue({ supplierType: 'outsourced' });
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
        ? await tradePatch(`supplier/update/${editing._id}`, values)
        : await tradePost('supplier/create', values);
      if (res?.success) {
        setModalOpen(false);
        fetchList();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    const res = await tradeDelete(`supplier/delete/${id}`);
    if (res?.success) fetchList();
  };

  const columns = [
    { title: '编号', dataIndex: 'supplierCode', width: 110, render: (v: string) => v || '-' },
    {
      title: '供应商 / 工厂名称',
      dataIndex: 'name',
      render: (v: string, r: any) => (
        <Space>
          <Tag color={r.supplierType === 'self_factory' ? 'green' : 'gold'}>
            {r.supplierType === 'self_factory' ? '自营工厂' : '外购供应商'}
          </Tag>
          <span style={{ fontWeight: 500 }}>{v}</span>
        </Space>
      ),
    },
    { title: '联系人', dataIndex: 'contactName', width: 110 },
    { title: '电话', dataIndex: 'phone', width: 140 },
    { title: '微信', dataIndex: 'wechat', width: 130 },
    { title: '结算方式', dataIndex: 'paymentTerms', width: 140 },
    { title: '地址 / 备注', dataIndex: 'notes', ellipsis: true },
    {
      title: '操作',
      width: 150,
      render: (_: any, r: any) => (
        <Space>
          <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(r)}>
            编辑
          </Button>
          <Popconfirm title="确定删除该供应商？" onConfirm={() => handleDelete(r._id)}>
            <Button size="small" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div style={{ padding: '20px 24px' }}>
      <Card
        title="供应商 / 自营工厂管理"
        extra={
          <Space>
            <Button icon={<ReloadOutlined />} onClick={fetchList}>
              刷新
            </Button>
            <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
              新增供应商 / 工厂
            </Button>
          </Space>
        }
      >
        <Table rowKey="_id" loading={loading} columns={columns} dataSource={list} pagination={{ pageSize: 15 }} />
      </Card>

      <Modal
        title={editing ? '编辑供应商 / 工厂' : '新增供应商 / 自营工厂'}
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        onOk={handleSave}
        confirmLoading={submitting}
        okText="保存"
      >
        <Form form={form} layout="vertical">
          <Form.Item name="name" label="供应商 / 工厂名称（如 AAA、BBB、自产4厂）" rules={[{ required: true }]}>
            <Input placeholder="例如：自产4厂 / 佛山宏达设备厂" />
          </Form.Item>
          <Form.Item name="supplierType" label="类型">
            <Select
              options={[
                { value: 'outsourced', label: '外购供应商' },
                { value: 'self_factory', label: '自营工厂（自产）' },
              ]}
            />
          </Form.Item>
          <Form.Item name="supplierCode" label="供应商编码">
            <Input placeholder="例如：SUP-001" />
          </Form.Item>
          <Form.Item name="contactName" label="联系人">
            <Input />
          </Form.Item>
          <Form.Item name="phone" label="联系电话">
            <Input />
          </Form.Item>
          <Form.Item name="wechat" label="微信号">
            <Input />
          </Form.Item>
          <Form.Item name="paymentTerms" label="结算方式">
            <Input placeholder="例如：30%定金，出货前付清 / 月结30天" />
          </Form.Item>
          <Form.Item name="address" label="工厂地址">
            <Input />
          </Form.Item>
          <Form.Item name="notes" label="备注">
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
