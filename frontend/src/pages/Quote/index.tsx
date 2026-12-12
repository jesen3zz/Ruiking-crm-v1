import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Card,
  Table,
  Button,
  Tag,
  Space,
  Modal,
  Checkbox,
  Popconfirm,
  Typography,
  Alert,
  Dropdown,
  Input,
  Select,
  DatePicker,
} from 'antd';
import {
  PlusOutlined,
  EditOutlined,
  DeleteOutlined,
  ReloadOutlined,
  FileExcelOutlined,
  SwapRightOutlined,
  DownOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { tradeGet, tradePost, tradePatch, tradeDelete, tradeDownload } from '@/request/tradeApi';
import TradeDocumentEditor from '@/components/TradeDocumentEditor';

const { Text } = Typography;

const QUOTE_STATUS: Record<string, { label: string; color: string }> = {
  draft: { label: '草稿', color: 'default' },
  pending: { label: '待跟进', color: 'blue' },
  sent: { label: '已发客户', color: 'processing' },
  accepted: { label: '已转 PI', color: 'green' },
  declined: { label: '已拒绝', color: 'red' },
  expired: { label: '已过期', color: 'default' },
};

export default function QuoteWorkbench() {
  const navigate = useNavigate();
  const [list, setList] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  // Search & filter states
  const [searchKeyword, setSearchKeyword] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [dateRange, setDateRange] = useState<any>(null);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingQuote, setEditingQuote] = useState<any>(null);

  // Selective convert Quote -> PI modal
  const [convertModal, setConvertModal] = useState<{ open: boolean; quote: any }>({
    open: false,
    quote: null,
  });
  const [selectedLineIds, setSelectedLineIds] = useState<string[]>([]);

  const fetchList = useCallback(async () => {
    setLoading(true);
    try {
      const res: any = await tradeGet('quote/list?items=50&sortBy=created&sortValue=-1');
      setList(res?.success && Array.isArray(res.result) ? res.result : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  const handleSave = async (payload: Record<string, any>) => {
    const res = editingQuote
      ? await tradePatch(`quote/update/${editingQuote._id}`, payload)
      : await tradePost('quote/create', payload);
    if (res?.success) {
      setEditorOpen(false);
      fetchList();
    }
  };

  const openConvert = (quote: any) => {
    const allIds = (quote.items || []).map((it: any) => String(it.lineId || it._id));
    setSelectedLineIds(allIds);
    setConvertModal({ open: true, quote });
  };

  const handleConvertToPi = async () => {
    if (!convertModal.quote) return;
    const res = await tradePost(`quote/convert/${convertModal.quote._id}`, {
      selectedLineIds,
    });
    if (res?.success) {
      setConvertModal({ open: false, quote: null });
      fetchList();
      navigate('/salesorder');
    }
  };

  const handleDelete = async (id: string) => {
    const res = await tradeDelete(`quote/delete/${id}`);
    if (res?.success) fetchList();
  };

  const columns = [
    {
      title: '报价单号 / 日期',
      key: 'code',
      width: 170,
      render: (_: any, r: any) => (
        <div>
          <Text strong>{r.quoteCode || `QT-${r.year}-${String(r.number).padStart(4, '0')}`}</Text>
          <div style={{ fontSize: 12, color: '#888' }}>
            {r.date ? dayjs(r.date).format('YYYY-MM-DD') : '-'}（有效 {r.validDays || 15} 天）
          </div>
        </div>
      ),
    },
    {
      title: '客户 / 业务员',
      width: 160,
      render: (_: any, r: any) => (
        <div>
          <div style={{ fontWeight: 500 }}>{r.client?.name || '-'}</div>
          <Text type="secondary" style={{ fontSize: 12 }}>
            业务：{r.fromName || r.createdBy?.name || '-'}
          </Text>
        </div>
      ),
    },
    {
      title: '选品明细',
      render: (_: any, r: any) => (
        <div style={{ fontSize: 12 }}>
          {(r.items || []).slice(0, 3).map((it: any, idx: number) => (
            <div key={idx}>
              <Text strong>{it.model || '-'}</Text> {it.itemName} × {it.quantity}（${it.price}）
            </div>
          ))}
          {(r.items || []).length > 3 && (
            <Text type="secondary">共 {r.items.length} 款产品...</Text>
          )}
        </div>
      ),
    },
    {
      title: '总体积 / 毛重 / 金额',
      width: 175,
      render: (_: any, r: any) => (
        <div style={{ fontSize: 12 }}>
          <Text strong style={{ fontSize: 14, color: '#0958d9' }}>
            {r.currency || 'USD'} ${Number(r.total || 0).toFixed(2)}
          </Text>
          <div style={{ color: '#666', marginTop: 2 }}>
            {Number(r.totalCbm || 0).toFixed(2)} m³ ｜ {Number(r.totalGw || 0).toFixed(1)} KG
          </div>
        </div>
      ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 100,
      render: (s: string) => {
        const meta = QUOTE_STATUS[s] || { label: s, color: 'default' };
        return <Tag color={meta.color}>{meta.label}</Tag>;
      },
    },
    {
      title: '操作',
      width: 280,
      fixed: 'right' as const,
      render: (_: any, r: any) => (
        <Space wrap size={[6, 6]}>
          <Button
            size="small"
            icon={<EditOutlined />}
            onClick={() => {
              setEditingQuote(r);
              setEditorOpen(true);
            }}
          >
            编辑报价表
          </Button>
          <Dropdown
            menu={{
              items: [
                {
                  key: 'pdf',
                  label: '导出客户版 PDF（RUIKING 正式版，带产品图）',
                  onClick: () =>
                    tradeDownload(
                      `quote/export-pdf/${r._id}`,
                      `${r.quoteCode || `QT-${r.year}-${r.number}`}.pdf`
                    ),
                },
                {
                  key: 'client',
                  label: '导出客户版 Excel（仅 A~O 含产品图，隐藏底价）',
                  onClick: () =>
                    tradeDownload(
                      `quote/export-excel/${r._id}`,
                      `${r.quoteCode || `QT-${r.year}-${r.number}`}.xlsx`
                    ),
                },
                {
                  key: 'internal',
                  label: '导出内部版 Excel（含右侧黄色采购底价区）',
                  onClick: () =>
                    tradeDownload(
                      `quote/export-excel/${r._id}?internal=1`,
                      `${r.quoteCode || `QT-${r.year}-${r.number}`}_内部核算.xlsx`
                    ),
                },
              ],
            }}
          >
            <Button size="small" icon={<FileExcelOutlined />}>
              导出表 <DownOutlined />
            </Button>
          </Dropdown>
          <Button
            size="small"
            type="primary"
            icon={<SwapRightOutlined />}
            onClick={() => openConvert(r)}
          >
            选品转 PI
          </Button>
          <Popconfirm title="确定删除该报价表？" onConfirm={() => handleDelete(r._id)}>
            <Button size="small" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const filteredList = list.filter((r) => {
    if (statusFilter && r.status !== statusFilter) return false;
    if (dateRange && dateRange[0] && dateRange[1]) {
      const d = dayjs(r.date || r.created);
      if (d.isBefore(dateRange[0].startOf('day')) || d.isAfter(dateRange[1].endOf('day'))) {
        return false;
      }
    }
    if (searchKeyword.trim()) {
      const kw = searchKeyword.trim().toLowerCase();
      const qCode = (r.quoteCode || `QT-${r.year}-${String(r.number).padStart(4, '0')}`).toLowerCase();
      const itemsText = (r.items || [])
        .map((it: any) => `${it.model || ''} ${it.itemName || ''} ${it.supplierName || ''}`)
        .join(' ')
        .toLowerCase();
      const match =
        qCode.includes(kw) ||
        String(r.client?.name || '').toLowerCase().includes(kw) ||
        String(r.fromName || r.createdBy?.name || '').toLowerCase().includes(kw) ||
        String(r.notes || '').toLowerCase().includes(kw) ||
        itemsText.includes(kw);
      if (!match) return false;
    }
    return true;
  });

  return (
    <div style={{ padding: '20px 24px' }}>
      <Card
        title={`外贸选品报价表工作台 (Quotation)（共 ${filteredList.length} 单）`}
        extra={
          <Space>
            <Button icon={<ReloadOutlined />} onClick={fetchList}>
              刷新
            </Button>
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => {
                setEditingQuote(null);
                setEditorOpen(true);
              }}
            >
              新建选品报价表
            </Button>
          </Space>
        }
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 10,
            marginBottom: 14,
            padding: '10px 12px',
            background: 'var(--rk-bg-subtle, #fafafa)',
            borderRadius: 6,
            border: '1px solid var(--rk-border, #f0f0f0)',
          }}
        >
          <Input.Search
            allowClear
            placeholder="检索 报价单号 / 客户 / 业务员 / 型号 / 产品 / 供应商..."
            style={{ width: 320 }}
            value={searchKeyword}
            onChange={(e) => setSearchKeyword(e.target.value)}
          />
          <Select
            allowClear
            placeholder="按报价状态筛选"
            style={{ width: 150 }}
            value={statusFilter || undefined}
            onChange={(v) => setStatusFilter(v || '')}
            options={Object.entries(QUOTE_STATUS).map(([val, m]) => ({
              value: val,
              label: m.label,
            }))}
          />
          <DatePicker.RangePicker
            placeholder={['开始日期', '结束日期']}
            value={dateRange}
            onChange={(vals) => setDateRange(vals)}
          />
          {(searchKeyword || statusFilter || dateRange) && (
            <Button
              onClick={() => {
                setSearchKeyword('');
                setStatusFilter('');
                setDateRange(null);
              }}
            >
              重置检索
            </Button>
          )}
        </div>
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          message="从产品档案批量挑产品即可自动带出图片、型号、规格、箱规、CBM、毛重、多供应商底价(RMB)与美金单价；支持一键导出 RUIKING 客户版 Excel（自动隐藏底价），并勾选客户看中的产品一键转为形式发票 (PI)。"
        />
        <Table
          rowKey="_id"
          loading={loading}
          columns={columns}
          dataSource={filteredList}
          pagination={{ pageSize: 10 }}
          scroll={{ x: 1120 }}
        />
      </Card>

      <TradeDocumentEditor
        mode="quote"
        open={editorOpen}
        initialDoc={editingQuote}
        onCancel={() => setEditorOpen(false)}
        onSave={handleSave}
      />

      <Modal
        title="勾选客户决定下单的产品 → 生成形式发票 (PI)"
        open={convertModal.open}
        onCancel={() => setConvertModal({ open: false, quote: null })}
        onOk={handleConvertToPi}
        okText={`将已选 ${selectedLineIds.length} 款产品转为 PI`}
        width={680}
      >
        <div style={{ marginBottom: 12, color: '#666' }}>
          报价单中可能报了多款产品，请勾选客户确认要下单的产品行（转成 PI 后仍可在草稿里继续增减）：
        </div>
        <Checkbox.Group
          style={{ width: '100%' }}
          value={selectedLineIds}
          onChange={(vals) => setSelectedLineIds(vals as string[])}
        >
          <Space direction="vertical" style={{ width: '100%' }}>
            {(convertModal.quote?.items || []).map((it: any) => {
              const id = String(it.lineId || it._id);
              return (
                <Checkbox key={id} value={id}>
                  <Text strong>{it.model || '-'}</Text> — {it.itemName} × {it.quantity}（$
                  {Number(it.price || 0).toFixed(2)}，小计 ${Number(it.total || 0).toFixed(2)}）
                </Checkbox>
              );
            })}
          </Space>
        </Checkbox.Group>
      </Modal>
    </div>
  );
}
