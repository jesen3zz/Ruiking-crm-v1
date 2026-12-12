import { useState, useEffect, useCallback } from 'react';
import { Card, Table, Tag, Space, Input, Select, Button, Alert, Typography } from 'antd';
import { ReloadOutlined, HistoryOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { tradeGet } from '@/request/tradeApi';
import { useRealtimeRefresh } from '@/realtime/tradeRealtime';

const { Text } = Typography;

const MODULE_META: Record<string, { label: string; color: string }> = {
  pi: { label: '形式发票 (PI)', color: 'blue' },
  fulfillment: { label: '跟单 / 采购', color: 'orange' },
  quote: { label: '选品报价表', color: 'cyan' },
  invoice: { label: '正式发票', color: 'green' },
  product: { label: '产品档案', color: 'geekblue' },
  client: { label: '客户管理', color: 'purple' },
  lead: { label: '销售线索', color: 'gold' },
  supplier: { label: '供应商', color: 'lime' },
  task: { label: '任务指派', color: 'volcano' },
  admin: { label: '成员权限', color: 'magenta' },
  settings: { label: '系统设置', color: 'default' },
};

const ROLE_META: Record<string, { label: string; color: string }> = {
  owner: { label: '外贸经理', color: 'purple' },
  sales: { label: '业务员', color: 'blue' },
  merchandiser: { label: '跟单/采购', color: 'orange' },
};

const formatDetailText = (raw: string): string => {
  if (!raw) return '-';
  return raw
    .replace(/状态→ready\b/g, '状态→生产/备货完成')
    .replace(/状态→in_progress\b/g, '状态→生产/采购中')
    .replace(/状态→pending\b/g, '状态→待排产/待采购')
    .replace(/状态→cancelled\b/g, '状态→已取消')
    .replace(/分配角色：\s*merchandiser\b/g, '分配角色：跟单/采购员')
    .replace(/分配角色：\s*sales\b/g, '分配角色：普通业务员')
    .replace(/分配角色：\s*owner\b/g, '分配角色：外贸经理');
};

export default function AuditLogPage() {
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [moduleFilter, setModuleFilter] = useState('');
  const [keyword, setKeyword] = useState('');

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ items: '100' });
      if (moduleFilter) params.set('module', moduleFilter);
      if (keyword.trim()) params.set('q', keyword.trim());
      const res: any = await tradeGet(`activitylog/list?${params.toString()}`);
      setLogs(res?.success && Array.isArray(res.result) ? res.result : []);
    } finally {
      setLoading(false);
    }
  }, [moduleFilter, keyword]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  useRealtimeRefresh(['*'], fetchLogs);

  const columns = [
    {
      title: '操作时间',
      dataIndex: 'created',
      width: 170,
      render: (d: string) => (d ? dayjs(d).format('YYYY-MM-DD HH:mm:ss') : '-'),
    },
    {
      title: '操作人 / 角色',
      key: 'operator',
      width: 185,
      render: (_: any, r: any) => {
        const rm = ROLE_META[r.operatorRole] || { label: r.operatorRole || '-', color: 'default' };
        return (
          <Space size={6}>
            <Text strong>{r.operatorName || '-'}</Text>
            <Tag color={rm.color}>{rm.label}</Tag>
          </Space>
        );
      },
    },
    {
      title: '业务模块',
      dataIndex: 'module',
      width: 130,
      render: (m: string) => {
        const meta = MODULE_META[m] || { label: m, color: 'default' };
        return <Tag color={meta.color}>{meta.label}</Tag>;
      },
    },
    {
      title: '核心动作',
      dataIndex: 'action',
      width: 190,
      render: (a: string) => <Text strong>{a}</Text>,
    },
    {
      title: '涉及单据 / 对象',
      dataIndex: 'targetLabel',
      width: 210,
      render: (v: string) => v || '-',
    },
    {
      title: '变更与操作详情',
      dataIndex: 'detail',
      render: (v: string) => <span style={{ color: 'var(--rk-text-secondary, #555)' }}>{formatDetailText(v)}</span>,
    },
  ];

  return (
    <div style={{ padding: '20px 24px' }}>
      <Card
        title={
          <Space>
            <HistoryOutlined />
            <span>核心操作日志溯源（共 {logs.length} 条）</span>
          </Space>
        }
        extra={
          <Space wrap>
            <Input.Search
              allowClear
              placeholder="检索 操作人 / 单号 / 动作 / 详情..."
              style={{ width: 260 }}
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              onSearch={fetchLogs}
            />
            <Select
              allowClear
              placeholder="按模块筛选"
              style={{ width: 150 }}
              value={moduleFilter || undefined}
              onChange={(v) => setModuleFilter(v || '')}
              options={Object.entries(MODULE_META).map(([k, v]) => ({
                value: k,
                label: v.label,
              }))}
            />
            <Button icon={<ReloadOutlined />} onClick={fetchLogs}>
              刷新
            </Button>
          </Space>
        }
      >
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          message="自动记录全站核心动作（新建/改单 PI、客户确认推跟单、定金/尾款确认、跟单生产/采购进度变更、生成/作废正式发票、登记发货、批量导入与成员权限变更），外贸经理可全局溯源谁在什么时候干了什么。"
        />
        <Table
          rowKey="_id"
          loading={loading}
          columns={columns}
          dataSource={logs}
          pagination={{ pageSize: 20 }}
          scroll={{ x: 1050 }}
        />
      </Card>
    </div>
  );
}
