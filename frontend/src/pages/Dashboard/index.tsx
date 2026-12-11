import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Card,
  Row,
  Col,
  Statistic,
  Table,
  Tag,
  Button,
  Space,
  Spin,
  Typography,
} from 'antd';
import {
  ReloadOutlined,
  UserOutlined,
  DollarOutlined,
  FileDoneOutlined,
  WarningOutlined,
  RiseOutlined,
  ShoppingOutlined,
} from '@ant-design/icons';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import dayjs from 'dayjs';
import { tradeGet } from '@/request/tradeApi';

const { Title, Text } = Typography;

export default function TradeDashboard() {
  const navigate = useNavigate();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  const fetchStats = useCallback(async () => {
    setLoading(true);
    try {
      const res: any = await tradeGet('dashboard/trade-stats');
      if (res?.success && res.result) {
        setData(res.result);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  if (loading && !data) {
    return (
      <div style={{ padding: 80, textAlign: 'center' }}>
        <Spin size="large" />
      </div>
    );
  }

  const kpis = data?.kpis || {};
  const isOwner = data?.role === 'owner';

  return (
    <div style={{ padding: '20px 24px' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 16,
        }}
      >
        <div>
          <Title level={4} style={{ margin: 0 }}>
            {isOwner ? '外贸业务统计总览（公司全局）' : '我的外贸业绩看板'}
          </Title>
          <Text type="secondary">
            实时汇总线索转化、PI 成交额、收款与预估毛利、以及备货交期预警
          </Text>
        </div>
        <Space>
          <Button onClick={() => navigate('/quote')}>新建报价表</Button>
          <Button type="primary" onClick={() => navigate('/salesorder')}>
            管理 PI
          </Button>
          <Button icon={<ReloadOutlined />} loading={loading} onClick={fetchStats}>
            刷新
          </Button>
        </Space>
      </div>

      {/* 1. Core KPI Cards */}
      <Row gutter={[16, 16]}>
        <Col xs={24} sm={12} lg={6}>
          <Card>
            <Statistic
              title="已确认 PI 成交总额 (USD)"
              value={kpis.totalPiUsd || 0}
              precision={2}
              prefix={<DollarOutlined style={{ color: '#1677ff' }} />}
              valueStyle={{ color: '#0958d9', fontWeight: 700 }}
            />
            <div style={{ fontSize: 12, color: '#888', marginTop: 6 }}>
              已确认 PI：{kpis.confirmedPis || 0} 单 / 共 {kpis.totalPis || 0} 单
            </div>
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Card>
            <Statistic
              title="已确认收款 (定金+尾款 USD)"
              value={kpis.totalCollectedUsd || 0}
              precision={2}
              prefix={<FileDoneOutlined style={{ color: '#52c41a' }} />}
              valueStyle={{ color: '#389e0d', fontWeight: 700 }}
            />
            <div style={{ fontSize: 12, color: '#888', marginTop: 6 }}>
              已开正式 Invoice 总额：${Number(kpis.totalInvoiceUsd || 0).toFixed(2)}
            </div>
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Card>
            <Statistic
              title="预估订单毛利 (USD)"
              value={kpis.estimatedProfitUsd || 0}
              precision={2}
              prefix={<RiseOutlined style={{ color: '#722ed1' }} />}
              valueStyle={{ color: '#531dab', fontWeight: 700 }}
            />
            <div style={{ fontSize: 12, color: '#888', marginTop: 6 }}>
              参考毛利率：{kpis.estimatedMarginPercent || 0}%（按采购底价 RMB 折算）
            </div>
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Card>
            <Statistic
              title="客户数 / 逾期跟单预警"
              value={kpis.totalClients || 0}
              prefix={<UserOutlined />}
              suffix={
                <span style={{ fontSize: 13, marginLeft: 8 }}>
                  {kpis.overdueCount > 0 ? (
                    <Tag color="red" icon={<WarningOutlined />}>
                      逾期 {kpis.overdueCount} 项
                    </Tag>
                  ) : (
                    <Tag color="green">在产 {kpis.activeTasksCount || 0} 项</Tag>
                  )}
                </span>
              }
            />
            <div style={{ fontSize: 12, color: '#888', marginTop: 6 }}>
              线索：{kpis.totalLeads || 0} ｜ 报价单：{kpis.totalQuotes || 0}
            </div>
          </Card>
        </Col>
      </Row>

      {/* 2. Trend & Sales Funnel */}
      <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
        <Col xs={24} lg={14}>
          <Card title="近 6 个月成交与开票趋势 (USD)">
            <div style={{ width: '100%', height: 260 }}>
              <ResponsiveContainer>
                <AreaChart data={data?.monthlyTrend || []}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="month" />
                  <YAxis />
                  <Tooltip />
                  <Legend />
                  <Area
                    type="monotone"
                    dataKey="piUsd"
                    name="PI 确认成交额 (USD)"
                    stroke="#1677ff"
                    fill="#bae0ff"
                  />
                  <Area
                    type="monotone"
                    dataKey="invoiceUsd"
                    name="正式发票额 (USD)"
                    stroke="#52c41a"
                    fill="#d9f7be"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </Col>
        <Col xs={24} lg={10}>
          <Card title="外贸销售转化漏斗（线索 → 报价 → PI → 完结）">
            <div style={{ width: '100%', height: 260 }}>
              <ResponsiveContainer>
                <BarChart data={data?.funnel || []} layout="vertical" margin={{ left: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis type="number" allowDecimals={false} />
                  <YAxis type="category" dataKey="stage" width={110} />
                  <Tooltip />
                  <Bar dataKey="count" name="单据数量" fill="#339393" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </Col>
      </Row>

      {/* 3. Rankings & Leaderboards */}
      <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
        <Col xs={24} lg={isOwner ? 8 : 12}>
          <Card title="成交额 Top 客户排行">
            <Table
              rowKey="name"
              size="small"
              pagination={false}
              dataSource={data?.topCustomers || []}
              locale={{ emptyText: '暂无已确认 PI 客户数据' }}
              columns={[
                { title: '客户', dataIndex: 'name' },
                { title: '国家', dataIndex: 'country', width: 70 },
                { title: '单数', dataIndex: 'orders', width: 60 },
                {
                  title: '成交额',
                  dataIndex: 'totalUsd',
                  width: 95,
                  render: (v: number) => <Text strong>${Number(v || 0).toFixed(2)}</Text>,
                },
              ]}
            />
          </Card>
        </Col>

        <Col xs={24} lg={isOwner ? 8 : 12}>
          <Card title="热销产品 Top 排行" extra={<ShoppingOutlined />}>
            <Table
              rowKey="name"
              size="small"
              pagination={false}
              dataSource={data?.topProducts || []}
              locale={{ emptyText: '暂无已确认产品销量' }}
              columns={[
                {
                  title: '型号 / 品名',
                  render: (_: any, r: any) => (
                    <div>
                      <Text strong>{r.model}</Text> {r.name}
                    </div>
                  ),
                },
                { title: '销量', dataIndex: 'qty', width: 60 },
                {
                  title: '总额',
                  dataIndex: 'totalUsd',
                  width: 95,
                  render: (v: number) => <Text strong>${Number(v || 0).toFixed(2)}</Text>,
                },
              ]}
            />
          </Card>
        </Col>

        {isOwner && (
          <Col xs={24} lg={8}>
            <Card title="业务员业绩排行（经理专属）">
              <Table
                rowKey="name"
                size="small"
                pagination={false}
                dataSource={data?.salesLeaderboard || []}
                locale={{ emptyText: '暂无业务员成交数据' }}
                columns={[
                  { title: '业务员', dataIndex: 'name' },
                  { title: '报价', dataIndex: 'quotes', width: 60 },
                  { title: '成交PI', dataIndex: 'confirmedPis', width: 70 },
                  {
                    title: '业绩 (USD)',
                    dataIndex: 'totalUsd',
                    width: 100,
                    render: (v: number) => (
                      <Text strong style={{ color: '#0958d9' }}>
                        ${Number(v || 0).toFixed(2)}
                      </Text>
                    ),
                  },
                ]}
              />
            </Card>
          </Col>
        )}
      </Row>

      {/* 4. Overdue / Upcoming Fulfillment Alerts */}
      <Card
        title="备货交期红黄灯预警（7 天内到期或已逾期）"
        style={{ marginTop: 16 }}
        extra={
          <Button type="link" onClick={() => navigate('/fulfillment')}>
            前往跟单工作台 →
          </Button>
        }
      >
        <Table
          rowKey="_id"
          size="small"
          pagination={false}
          dataSource={data?.dueAlerts || []}
          locale={{ emptyText: '当前没有临期或逾期的跟单任务，一切进度正常' }}
          columns={[
            { title: '跟单号', dataIndex: 'taskNo', width: 150 },
            { title: '客户', dataIndex: 'clientName', width: 140 },
            { title: '产品', dataIndex: 'itemName' },
            {
              title: '采购/工厂',
              width: 150,
              render: (_: any, r: any) => (
                <Tag color={r.supplyType === 'outsourced' ? 'gold' : 'green'}>
                  {r.supplierName || (r.supplyType === 'outsourced' ? '外购' : '自产')}
                </Tag>
              ),
            },
            { title: '数量', dataIndex: 'quantity', width: 70 },
            {
              title: '预计交期',
              dataIndex: 'expectedReadyDate',
              width: 120,
              render: (d: string) => (d ? dayjs(d).format('YYYY-MM-DD') : '-'),
            },
            {
              title: '预警状态',
              dataIndex: 'daysLeft',
              width: 120,
              render: (days: number) =>
                days < 0 ? (
                  <Tag color="red">已逾期 {Math.abs(days)} 天</Tag>
                ) : (
                  <Tag color="orange">剩 {days} 天到期</Tag>
                ),
            },
          ]}
        />
      </Card>
    </div>
  );
}
