import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Card, Descriptions, Table, Tag, Button, Space, Spin, Result, Typography } from 'antd';
import { ArrowLeftOutlined, FilePdfOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { tradeGet, tradeDownload } from '@/request/tradeApi';

const { Text } = Typography;

export default function InvoiceRead() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [invoice, setInvoice] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    tradeGet(`invoice/read/${id}`, false)
      .then((res: any) => {
        if (res?.success && res.result) {
          setInvoice(res.result);
        } else {
          setInvoice(null);
        }
      })
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <div style={{ padding: 80, textAlign: 'center' }}>
        <Spin size="large" />
      </div>
    );
  }

  if (!invoice) {
    return (
      <div style={{ padding: 40 }}>
        <Result
          status="404"
          title="未找到该正式发票"
          subTitle="该发票可能已被作废删除，您可以返回【形式发票 (PI)】重新生成正式发票。"
          extra={
            <Space>
              <Button type="primary" onClick={() => navigate('/salesorder')}>
                返回形式发票 (PI)
              </Button>
              <Button onClick={() => navigate('/invoice')}>查看发票列表</Button>
            </Space>
          }
        />
      </div>
    );
  }

  const invNo = `INV-${invoice.year}-${String(invoice.number).padStart(4, '0')}`;

  return (
    <div style={{ padding: '20px 24px', maxWidth: 1100 }}>
      <Card
        title={`正式商业发票详情：${invNo}`}
        extra={
          <Space>
            <Button icon={<ArrowLeftOutlined />} onClick={() => navigate(-1)}>
              返回
            </Button>
            <Button
              type="primary"
              icon={<FilePdfOutlined />}
              onClick={() =>
                tradeDownload(
                  `invoice/export-trade-pdf/${invoice._id}`,
                  `${invNo}_CommercialInvoice.pdf`
                )
              }
            >
              导出商业发票 PDF
            </Button>
          </Space>
        }
      >
        <Descriptions bordered size="small" column={2} style={{ marginBottom: 20 }}>
          <Descriptions.Item label="发票编号">
            <Text strong>{invNo}</Text>
          </Descriptions.Item>
          <Descriptions.Item label="开票日期">
            {invoice.date ? dayjs(invoice.date).format('YYYY-MM-DD') : '-'}
          </Descriptions.Item>
          <Descriptions.Item label="客户">{invoice.client?.name || '-'}</Descriptions.Item>
          <Descriptions.Item label="收款状态">
            <Tag color="green">尾款已付清 (PAID)</Tag>
          </Descriptions.Item>
          <Descriptions.Item label="发票总金额">
            <Text strong style={{ fontSize: 16, color: '#0958d9' }}>
              {invoice.currency || 'USD'} ${Number(invoice.total || 0).toFixed(2)}
            </Text>
          </Descriptions.Item>
          <Descriptions.Item label="经办人">{invoice.createdBy?.name || '-'}</Descriptions.Item>
          <Descriptions.Item label="备注 / 关联 PI" span={2}>
            {invoice.notes || '-'}
          </Descriptions.Item>
        </Descriptions>

        <Table
          rowKey={(r: any, idx?: number) => r._id || String(idx)}
          pagination={false}
          bordered
          size="small"
          dataSource={invoice.items || []}
          columns={[
            { title: '序号', width: 60, render: (_: any, __: any, i: number) => i + 1 },
            { title: '产品名称', dataIndex: 'itemName', width: 240 },
            {
              title: '规格说明',
              dataIndex: 'description',
              render: (v: string) => <div style={{ whiteSpace: 'pre-line', fontSize: 12 }}>{v || '-'}</div>,
            },
            { title: '数量', dataIndex: 'quantity', width: 80 },
            {
              title: '单价 (USD)',
              dataIndex: 'price',
              width: 110,
              render: (v: number) => `$${Number(v || 0).toFixed(2)}`,
            },
            {
              title: '小计 (USD)',
              dataIndex: 'total',
              width: 120,
              render: (v: number) => <Text strong>${Number(v || 0).toFixed(2)}</Text>,
            },
          ]}
        />
      </Card>
    </div>
  );
}
