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
  Switch,
  Popconfirm,
  Alert,
} from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, ReloadOutlined } from '@ant-design/icons';
import { tradeGet, tradePost, tradePatch, tradeDelete } from '@/request/tradeApi';

const ROLE_OPTIONS = [
  {
    value: 'owner',
    label: '外贸经理（可查看所有人数据 + 管理成员权限）',
    tag: '外贸经理',
    color: 'purple',
  },
  {
    value: 'sales',
    label: '普通业务员（只能看到自己的客户/线索/报价/PI/发票）',
    tag: '普通业务员',
    color: 'blue',
  },
  {
    value: 'merchandiser',
    label: '跟单 / 采购员（只看已确认 PI 的跟单任务、产品与正式发票）',
    tag: '跟单 / 采购员',
    color: 'orange',
  },
];

export default function AdminManagement() {
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<any>(null);
  const [submitting, setSubmitting] = useState(false);
  const [form] = Form.useForm();

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res: any = await tradeGet('admin/list');
      if (res?.success && Array.isArray(res.result)) {
        setUsers(res.result);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const openCreate = () => {
    setEditingUser(null);
    form.resetFields();
    form.setFieldsValue({ role: 'sales', enabled: true });
    setModalOpen(true);
  };

  const openEdit = (user: any) => {
    setEditingUser(user);
    form.setFieldsValue({
      name: user.name,
      email: user.email,
      role: user.role || 'sales',
      enabled: user.enabled !== false,
    });
    setModalOpen(true);
  };

  const handleSave = async () => {
    const values = await form.validateFields();
    setSubmitting(true);
    try {
      const res = editingUser
        ? await tradePatch(`admin/update/${editingUser._id}`, {
            name: values.name,
            role: values.role,
            enabled: values.enabled,
          })
        : await tradePost('admin/create', values);
      if (res?.success) {
        setModalOpen(false);
        fetchUsers();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    const res = await tradeDelete(`admin/delete/${id}`);
    if (res?.success) {
      fetchUsers();
    }
  };

  const columns = [
    { title: '姓名', dataIndex: 'name', key: 'name' },
    { title: '登录邮箱', dataIndex: 'email', key: 'email' },
    {
      title: '角色与数据权限',
      dataIndex: 'role',
      key: 'role',
      render: (role: string) => {
        const meta = ROLE_OPTIONS.find((r) => r.value === role) || ROLE_OPTIONS[1];
        return <Tag color={meta.color}>{meta.tag}</Tag>;
      },
    },
    {
      title: '状态',
      dataIndex: 'enabled',
      key: 'enabled',
      render: (enabled: boolean) => (
        <Tag color={enabled ? 'green' : 'red'}>{enabled ? '启用' : '已停用'}</Tag>
      ),
    },
    {
      title: '操作',
      key: 'actions',
      render: (_: any, r: any) => (
        <Space>
          <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(r)}>
            编辑权限
          </Button>
          <Popconfirm title="确定删除该成员账号？" onConfirm={() => handleDelete(r._id)}>
            <Button size="small" danger icon={<DeleteOutlined />}>
              删除
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div style={{ padding: '20px 24px' }}>
      <Card
        title="成员与权限管理"
        extra={
          <Space>
            <Button icon={<ReloadOutlined />} onClick={fetchUsers}>
              刷新
            </Button>
            <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
              新增成员
            </Button>
          </Space>
        }
      >
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          message="权限说明：① 外贸经理看全局所有数据；② 普通业务员仅看自己的客户/线索/报价/PI；③ 跟单端只看已确认 PI 推送的跟单任务与正式发货发票。"
        />
        <Table rowKey="_id" loading={loading} columns={columns} dataSource={users} pagination={false} />
      </Card>

      <Modal
        title={editingUser ? '编辑成员权限' : '新增团队成员'}
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        onOk={handleSave}
        confirmLoading={submitting}
        okText="保存"
      >
        <Form form={form} layout="vertical">
          <Form.Item name="name" label="姓名" rules={[{ required: true, message: '请输入姓名' }]}>
            <Input placeholder="例如：张业务 / 李跟单" />
          </Form.Item>
          <Form.Item
            name="email"
            label="登录邮箱"
            rules={[{ required: true, type: 'email', message: '请输入有效邮箱' }]}
          >
            <Input disabled={Boolean(editingUser)} placeholder="sales1@company.com" />
          </Form.Item>
          {!editingUser && (
            <Form.Item
              name="password"
              label="初始登录密码"
              rules={[{ required: true, min: 6, message: '密码至少 6 位' }]}
            >
              <Input.Password placeholder="至少 6 位" />
            </Form.Item>
          )}
          <Form.Item name="role" label="角色权限" rules={[{ required: true }]}>
            <Select
              options={ROLE_OPTIONS.map((r) => ({ value: r.value, label: r.label }))}
            />
          </Form.Item>
          <Form.Item name="enabled" label="启用账号" valuePropName="checked">
            <Switch />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
