import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Card,
  Table,
  Button,
  Tag,
  Space,
  Input,
  Popconfirm,
  Alert,
  Typography,
} from 'antd';
import {
  ReloadOutlined,
  FilePdfOutlined,
  EyeOutlined,
  DeleteOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { tradeGet, tradeDelete, tradeDownload } from '@/request/tradeApi';

const { Text } = Typography;

export default function CommercialInvoicePage() {
  const navigate = useNavigate();
  const [list, setList] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchText, setSearchText] = useState('');

  const fetchList = useCallback(async () => {
    setLoading(true);
    try {
      const res: any = await tradeGet('invoice/list?items=50&sortBy=created&sortValue=-1');
      setList(res?.success && Array.isArray(res.result) ? res.result : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  const handleDelete = async (id: string) => {
    const res = await tradeDelete(`invoice/delete/${id}`);
    if (res?.success) fetchList();
  };

  const filtered = list.filter((inv) => {
    if (!searchText.trim()) return true;
    const kw = searchText.toLowerCase();
    const invNo = `INV-${inv.year}-${String(inv.number).padStart(4, '0')}`.toLowerCase();
    return (
      invNo.includes(kw) ||
      String(inv.client?.name || '').toLowerCase().includes(kw) ||
      String(inv.notes || '').toLowerCase().includes(kw)
    );
  });

  const columns = [
    {
      title: '正式发票号 (Invoice No.)',
      key: 'invNo',
      width: 175,
      render: (_: any, r: any) => (
        <div>
          <Text strong style={{ color: '#0958d9' }}>
            {`INV-${r.year}-${String(r.number).padStart(4, '0')}`}
          </Text>
          <div style={{ fontSize: 12, color: '#888' }}>
            {r.date ? dayjs(r.date).format('YYYY-MM-DD') : '-'}
          </div>
        </div>
      ),
    },
    {
      title: '客户',
      width: 160,
      render: (_: any, r: any) => (
        <div>
          <div style={{ fontWeight: 500 }}>{r.client?.name || '-'}</div>
          {r.client?.country && <Tag color="blue">{r.client.country}</Tag>}
        </div>
      ),
    },
    {
      title: '货品明细',
      render: (_: any, r: any) => (
        <div style={{ fontSize: 12 }}>
          {(r.items || []).slice(0, 3).map((it: any, idx: number) => (
            <div key={idx}>
              {it.itemName} × {it.quantity}（${it.price}）
            </div>
          ))}
          {(r.items || []).length > 3 && <Text type="secondary">共 {r.items.length} 款产品...</Text>}
        </div>
      ),
    },
    {
      title: '发票总额 / 状态',
      width: 175,
      render: (_: any, r: any) => (
        <div>
          <Text strong style={{ fontSize: 14, color: '#389e0d' }}>
            {r.currency || 'USD'} ${Number(r.total || 0).toFixed(2)}
          </Text>
          <div style={{ marginTop: 4 }}>
            <Tag color="green">尾款已付清 (PAID)</Tag>
          </div>
        </div>
      ),
    },
    {
      title: '关联 PI / 备注',
      dataIndex: 'notes',
      ellipsis: true,
    },
    {
      title: '单证操作',
      width: 240,
      fixed: 'right' as const,
      render: (_: any, r: any) => (
        <Space wrap size={[6, 6]}>
          <Button
            size="small"
            type="primary"
            icon={<FilePdfOutlined />}
            onClick={() =>
              tradeDownload(
                `invoice/export-trade-pdf/${r._id}`,
                `INV-${r.year}-${String(r.number).padStart(4, '0')}_CommercialInvoice.pdf`
              )
            }
          >
            导出商业发票 PDF
          </Button>
          <Button
            size="small"
            icon={<EyeOutlined />}
            onClick={() => navigate(`/invoice/read/${r._id}`)}
          >
            详情
          </Button>
          <Popconfirm title="确定作废删除该正式发票？" onConfirm={() => handleDelete(r._id)}>
            <Button size="small" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div style={{ padding: '20px 24px' }}>
      <Card
        title="正式商业发票 (Commercial Invoice) 管理"
        extra={
          <Space>
            <Input.Search
              allowClear
              placeholder="搜发票号 / 客户 / 关联 PI..."
              style={{ width: 220 }}
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
            />
            <Button icon={<ReloadOutlined />} onClick={fetchList}>
              刷新
            </Button>
          </Space>
        }
      >
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          message="所有正式 Commercial Invoice 均由「形式发票 (PI)」或「跟单工作台」在尾款确认后一键生成；点击【导出商业发票 PDF】即可下载与 PI 同款的 RUIKING 英文清关商业发票（自动含产品图、总 CBM/毛重与美金收款账户）。"
        />
        <Table
          rowKey="_id"
          loading={loading}
          columns={columns}
          dataSource={filtered}
          pagination={{ pageSize: 10 }}
          scroll={{ x: 1050 }}
        />
      </Card>
    </div>
  );
}
