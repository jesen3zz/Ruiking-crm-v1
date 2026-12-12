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
  InputNumber,
  Select,
  Row,
  Col,
  Divider,
  Upload,
  Image,
  Switch,
  Popconfirm,
  Typography,
  message,
} from 'antd';
import {
  PlusOutlined,
  EditOutlined,
  DeleteOutlined,
  ReloadOutlined,
  UploadOutlined,
  DownloadOutlined,
  FileExcelOutlined,
  PictureOutlined,
} from '@ant-design/icons';
import {
  tradeGet,
  tradePost,
  tradePatch,
  tradeDelete,
  tradeUpload,
  tradeDownload,
  resolveFileUrl,
} from '@/request/tradeApi';
import { compressProductImage, formatBytes } from '@/utils/imageCompress';

const { Text } = Typography;

const DEFAULT_SPEC_FIELDS = [
  { label: 'Temperature', value: '' },
  { label: 'Function', value: '' },
  { label: 'Inner size', value: '' },
  { label: 'Tray size', value: '' },
  { label: 'Machine dimension', value: '' },
  { label: 'Net Weight', value: '' },
  { label: 'Voltage & Power', value: '' },
];

const QUICK_CUSTOM_SPECS = [
  { label: 'Accessories', placeholder: '如：Extra 4 trays / Stand / Hood' },
  { label: 'Customization', placeholder: '如：Custom Logo / 110V 60Hz / US Plug' },
  { label: 'Material', placeholder: '如：304 Stainless Steel' },
  { label: 'Certification', placeholder: '如：CE / ETL / CB' },
];

function parseSpecTextToFields(text?: string) {
  if (!text || !text.trim()) return DEFAULT_SPEC_FIELDS.map((f) => ({ ...f }));
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  return lines.map((line) => {
    const idx = line.indexOf(':');
    if (idx > 0 && idx < 28) {
      return { label: line.slice(0, idx).trim(), value: line.slice(idx + 1).trim() };
    }
    return { label: '', value: line };
  });
}

export default function ProductCatalogPage() {
  const [list, setList] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [suppliersList, setSuppliersList] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchText, setSearchText] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [importing, setImporting] = useState(false);
  const [form] = Form.useForm();

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [prodRes, catRes, supRes]: any[] = await Promise.all([
        tradeGet('product/list?items=100&sortBy=created&sortValue=-1'),
        tradeGet('productcategory/list?items=100'),
        tradeGet('supplier/list?items=100'),
      ]);
      setList(prodRes?.success && Array.isArray(prodRes.result) ? prodRes.result : []);
      setCategories(catRes?.success && Array.isArray(catRes.result) ? catRes.result : []);
      setSuppliersList(supRes?.success && Array.isArray(supRes.result) ? supRes.result : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const openCreate = () => {
    setEditing(null);
    form.resetFields();
    form.setFieldsValue({
      supplyType: 'self_produced',
      unit: 'Unit',
      moq: 1,
      defaultExchangeRate: 7.2,
      defaultMarkup: 1.1,
      specFields: DEFAULT_SPEC_FIELDS.map((f) => ({ ...f })),
      suppliers: [
        { supplierName: '', supplierModel: '', moq: 1, purchasePriceRmb: 0, leadTimeDays: 15, isDefault: true },
      ],
    });
    setModalOpen(true);
  };

  const openEdit = (r: any) => {
    setEditing(r);
    form.resetFields();
    form.setFieldsValue({
      ...r,
      category: typeof r.category === 'object' && r.category ? r.category._id : r.category,
      nameEn: r.nameEn || r.description || '',
      specFields:
        Array.isArray(r.specFields) && r.specFields.length > 0
          ? r.specFields
          : parseSpecTextToFields(r.specificationEn || r.description),
      suppliers:
        Array.isArray(r.suppliers) && r.suppliers.length > 0
          ? r.suppliers
          : [
              {
                supplierName: '',
                supplierModel: '',
                moq: r.moq || 1,
                purchasePriceRmb: r.costPrice || 0,
                leadTimeDays: 15,
                isDefault: true,
              },
            ],
    });
    setModalOpen(true);
  };

  // Watch packaging L/W/H & cost/rate/markup for live auto-calculation
  const wL = Form.useWatch('pkgLengthMm', form) || 0;
  const wW = Form.useWatch('pkgWidthMm', form) || 0;
  const wH = Form.useWatch('pkgHeightMm', form) || 0;
  const liveCbm = wL > 0 && wW > 0 && wH > 0 ? Number(((wL * wW * wH) / 1_000_000_000).toFixed(4)) : 0;

  const wSuppliers = Form.useWatch('suppliers', form) || [];
  const wSpecFields = Form.useWatch('specFields', form) || [];
  const wRate = Form.useWatch('defaultExchangeRate', form) || 7.2;
  const wMarkup = Form.useWatch('defaultMarkup', form) || 1.1;
  const wImage = Form.useWatch('image', form);

  const liveSpecPreview = (wSpecFields || [])
    .filter((s: any) => s && String(s.value || '').trim())
    .map((s: any) => (String(s.label || '').trim() ? `${String(s.label).trim()}: ${String(s.value).trim()}` : String(s.value).trim()))
    .join('\n');

  const defaultSupCost = (() => {
    const def = wSuppliers.find((s: any) => s?.isDefault) || wSuppliers[0];
    return Number(def?.purchasePriceRmb || 0);
  })();

  const autoCalcUsd = () => {
    const cost = defaultSupCost || Number(form.getFieldValue('costPrice') || 0);
    if (cost <= 0) {
      message.warning('请先填写采购底价 (RMB)');
      return;
    }
    const usd = Number(((cost / Number(wRate || 7.2)) * Number(wMarkup || 1.1)).toFixed(2));
    form.setFieldsValue({ costPrice: cost, price: usd });
  };

  const handleImageUpload = async (file: File) => {
    setUploadingImg(true);
    try {
      const { file: optimizedFile, originalBytes, compressedBytes } = await compressProductImage(file);
      const res: any = await tradeUpload('product/upload-image', optimizedFile);
      if (res?.success && res.result?.url) {
        form.setFieldsValue({ image: res.result.url });
        if (compressedBytes < originalBytes) {
          message.success(
            `已自动压缩优化：${formatBytes(originalBytes)} → ${formatBytes(compressedBytes)}`
          );
        }
      }
    } finally {
      setUploadingImg(false);
    }
    return false;
  };

  const handleExcelImport = async (file: File) => {
    setImporting(true);
    try {
      const res: any = await tradeUpload('product/import-excel', file);
      if (res?.success) {
        fetchAll();
      }
    } finally {
      setImporting(false);
    }
    return false;
  };

  const handleSave = async () => {
    const values = await form.validateFields();
    setSubmitting(true);
    try {
      const catObj = categories.find((c) => c._id === values.category);
      const payload = {
        ...values,
        categoryMajor: values.categoryMajor || catObj?.name || '',
        cbmPerUnit: liveCbm > 0 ? liveCbm : Number(values.cbmPerUnit || 0),
        costPrice: defaultSupCost > 0 ? defaultSupCost : Number(values.costPrice || 0),
      };
      const res = editing
        ? await tradePatch(`product/update/${editing._id}`, payload)
        : await tradePost('product/create', payload);
      if (res?.success) {
        setModalOpen(false);
        fetchAll();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    const res = await tradeDelete(`product/delete/${id}`);
    if (res?.success) fetchAll();
  };

  const filteredList = list.filter((p) => {
    if (!searchText.trim()) return true;
    const kw = searchText.toLowerCase();
    return (
      String(p.sku || '').toLowerCase().includes(kw) ||
      String(p.name || '').toLowerCase().includes(kw) ||
      String(p.nameEn || '').toLowerCase().includes(kw) ||
      String(p.categoryMajor || p.category?.name || '').toLowerCase().includes(kw) ||
      String(p.categoryMinor || '').toLowerCase().includes(kw)
    );
  });

  const columns = [
    {
      title: 'Picture',
      dataIndex: 'image',
      width: 78,
      render: (img: string) =>
        img ? (
          <Image
            src={resolveFileUrl(img)}
            width={56}
            height={56}
            style={{ objectFit: 'contain', borderRadius: 4, border: '1px solid #f0f0f0' }}
          />
        ) : (
          <div
            style={{
              width: 56,
              height: 56,
              background: '#f5f5f5',
              borderRadius: 4,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#bbb',
            }}
          >
            <PictureOutlined />
          </div>
        ),
    },
    {
      title: '型号 (Model) & 品名',
      key: 'model',
      width: 220,
      render: (_: any, r: any) => (
        <div>
          <Text strong style={{ color: '#1677ff' }}>
            {r.sku || '-'}
          </Text>
          <div style={{ fontWeight: 500 }}>{r.nameEn || r.description || r.name}</div>
          {r.name && r.name !== r.nameEn && (
            <Text type="secondary" style={{ fontSize: 12 }}>
              {r.name}
            </Text>
          )}
        </div>
      ),
    },
    {
      title: '产品分类（大类 / 小类）',
      key: 'cat',
      width: 170,
      render: (_: any, r: any) => (
        <div style={{ fontSize: 12 }}>
          <Tag color="blue">{r.categoryMajor || r.category?.name || '未分类'}</Tag>
          {r.categoryMinor && <div style={{ marginTop: 4, color: '#666' }}>{r.categoryMinor}</div>}
        </div>
      ),
    },
    {
      title: '包装 PKGS (mm) / CBM / G.W',
      key: 'pkgs',
      width: 190,
      render: (_: any, r: any) => (
        <div style={{ fontSize: 12 }}>
          <div>
            {r.pkgLengthMm || 0} × {r.pkgWidthMm || 0} × {r.pkgHeightMm || 0} mm
          </div>
          <div style={{ color: '#555', marginTop: 2 }}>
            CBM: <b>{Number(r.cbmPerUnit || 0).toFixed(2)}</b> m³ ｜ G.W: <b>{Number(r.gwPerUnitKg || 0).toFixed(1)}</b> KG
          </div>
        </div>
      ),
    },
    {
      title: '采购来源（多供应商）',
      key: 'suppliers',
      width: 210,
      render: (_: any, r: any) => {
        const sups = Array.isArray(r.suppliers) ? r.suppliers : [];
        return (
          <div style={{ fontSize: 12 }}>
            <Tag color={r.supplyType === 'outsourced' ? 'gold' : 'green'}>
              {r.supplyType === 'outsourced' ? '外购' : '自产'}
            </Tag>
            {sups.length > 0 ? (
              sups.map((s: any, idx: number) => (
                <div key={idx} style={{ marginTop: 2 }}>
                  <b>{s.supplierName}</b>
                  {s.supplierModel ? ` (${s.supplierModel})` : ''} — ¥{s.purchasePriceRmb || 0}
                </div>
              ))
            ) : (
              <div style={{ color: '#999' }}>底价：¥{r.costPrice || 0}</div>
            )}
          </div>
        );
      },
    },
    {
      title: '参考售价 (USD)',
      dataIndex: 'price',
      width: 120,
      render: (price: number) => (
        <Text strong style={{ color: '#0958d9', fontSize: 14 }}>
          ${Number(price || 0).toFixed(2)}
        </Text>
      ),
    },
    {
      title: '操作',
      width: 130,
      fixed: 'right' as const,
      render: (_: any, r: any) => (
        <Space>
          <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(r)}>
            编辑
          </Button>
          <Popconfirm title="确定删除该产品？" onConfirm={() => handleDelete(r._id)}>
            <Button size="small" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div style={{ padding: '20px 24px' }}>
      <Card
        title="外贸产品档案库（对齐 PI 报价表）"
        extra={
          <Space wrap>
            <Input.Search
              allowClear
              placeholder="搜型号 / 品名 / 分类..."
              style={{ width: 210 }}
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
            />
            <Button
              icon={<DownloadOutlined />}
              onClick={() => tradeDownload('product/import-template', '产品批量导入模板.xlsx')}
            >
              下载导入模板
            </Button>
            <Upload accept=".xlsx,.xls" showUploadList={false} beforeUpload={handleExcelImport}>
              <Button icon={<FileExcelOutlined />} loading={importing}>
                批量导入 Excel
              </Button>
            </Upload>
            <Button icon={<ReloadOutlined />} onClick={fetchAll}>
              刷新
            </Button>
            <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
              新建产品
            </Button>
          </Space>
        }
      >
        <Table
          rowKey="_id"
          loading={loading}
          columns={columns}
          dataSource={filteredList}
          pagination={{ pageSize: 10 }}
          scroll={{ x: 1120 }}
        />
      </Card>

      <Modal
        title={editing ? `编辑产品档案：${editing.sku || editing.name}` : '新建外贸产品档案'}
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        onOk={handleSave}
        confirmLoading={submitting}
        width={960}
        okText="保存产品档案"
      >
        <Form form={form} layout="vertical">
          {/* 1. 客户可见基础区 (对应 PI 左侧 A~O) */}
          <Divider titlePlacement="start" style={{ marginTop: 0 }}>
            一、客户展示信息（做报价 / PI 时自动带入左侧蓝色区）
          </Divider>
          <Row gutter={12}>
            <Col span={6}>
              <Form.Item name="sku" label="型号 (Model)" rules={[{ required: true, message: '请输入型号' }]}>
                <Input placeholder="如：E3D-1A" />
              </Form.Item>
            </Col>
            <Col span={9}>
              <Form.Item name="nameEn" label="英文品名 (Description)" rules={[{ required: true, message: '请输入英文品名' }]}>
                <Input placeholder="如：4 tray Electric Convection Oven" />
              </Form.Item>
            </Col>
            <Col span={9}>
              <Form.Item name="name" label="中文品名" rules={[{ required: true, message: '请输入中文品名' }]}>
                <Input placeholder="如：4盘电热风炉" />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={12}>
            <Col span={6}>
              <Form.Item label="产品图片 (Picture)">
                <Space align="center">
                  {wImage ? (
                    <Image
                      src={resolveFileUrl(wImage)}
                      width={64}
                      height={64}
                      style={{ objectFit: 'contain', border: '1px solid #d9d9d9', borderRadius: 4 }}
                    />
                  ) : null}
                  <Upload accept="image/*" showUploadList={false} beforeUpload={handleImageUpload}>
                    <Button icon={<UploadOutlined />} loading={uploadingImg}>
                      上传图片
                    </Button>
                  </Upload>
                </Space>
              </Form.Item>
              <Form.Item name="image" hidden>
                <Input />
              </Form.Item>
              {liveSpecPreview && (
                <div
                  style={{
                    background: 'var(--rk-bg-subtle, #f5f7fa)',
                    border: '1px dashed var(--rk-border, #d9d9d9)',
                    borderRadius: 4,
                    padding: 8,
                    fontSize: 11,
                    whiteSpace: 'pre-wrap',
                    color: 'var(--rk-text-secondary, #555)',
                  }}
                >
                  <div style={{ fontWeight: 600, marginBottom: 4, color: '#1677ff' }}>
                    PI 导出规格预览：
                  </div>
                  {liveSpecPreview}
                </div>
              )}
            </Col>
            <Col span={18}>
              <div
                style={{
                  background: 'var(--rk-info-card-bg, #f0f5ff)',
                  border: '1px solid var(--rk-border, #adc6ff)',
                  borderRadius: 6,
                  padding: 10,
                  marginBottom: 14,
                }}
              >
                <div style={{ fontWeight: 600, marginBottom: 8 }}>
                  规格参数 & 配件定制（逐项填写，留空项不会导出；可随时追加自定义项）
                </div>
                <Form.List name="specFields">
                  {(fields, { add, remove }) => (
                    <>
                      {fields.map(({ key, name, ...rest }) => (
                        <Row key={key} gutter={8} align="middle" style={{ marginBottom: 6 }}>
                          <Col span={7}>
                            <Form.Item {...rest} name={[name, 'label']} style={{ marginBottom: 0 }}>
                              <Input size="small" placeholder="参数名（如 Temperature / 配件）" />
                            </Form.Item>
                          </Col>
                          <Col span={15}>
                            <Form.Item {...rest} name={[name, 'value']} style={{ marginBottom: 0 }}>
                              <Input size="small" placeholder="参数内容（如 Room~300℃ / 含4个烤盘）" />
                            </Form.Item>
                          </Col>
                          <Col span={2}>
                            <Button
                              type="text"
                              danger
                              size="small"
                              icon={<DeleteOutlined />}
                              onClick={() => remove(name)}
                            />
                          </Col>
                        </Row>
                      ))}
                      <Space wrap size={[6, 6]} style={{ marginTop: 6 }}>
                        <Button
                          type="dashed"
                          size="small"
                          icon={<PlusOutlined />}
                          onClick={() => add({ label: '', value: '' })}
                        >
                          自定义新增一行
                        </Button>
                        {QUICK_CUSTOM_SPECS.map((preset) => (
                          <Button
                            key={preset.label}
                            size="small"
                            onClick={() => add({ label: preset.label, value: '' })}
                          >
                            + {preset.label}
                          </Button>
                        ))}
                      </Space>
                    </>
                  )}
                </Form.List>
              </div>
            </Col>
          </Row>

          <Row gutter={12}>
            <Col span={4}>
              <Form.Item name="pkgLengthMm" label="外箱长 L (mm)">
                <InputNumber min={0} style={{ width: '100%' }} placeholder="755" />
              </Form.Item>
            </Col>
            <Col span={4}>
              <Form.Item name="pkgWidthMm" label="外箱宽 W (mm)">
                <InputNumber min={0} style={{ width: '100%' }} placeholder="710" />
              </Form.Item>
            </Col>
            <Col span={4}>
              <Form.Item name="pkgHeightMm" label="外箱高 H (mm)">
                <InputNumber min={0} style={{ width: '100%' }} placeholder="660" />
              </Form.Item>
            </Col>
            <Col span={4}>
              <Form.Item label="单台 CBM (m³)">
                <Input readOnly value={liveCbm > 0 ? liveCbm : form.getFieldValue('cbmPerUnit') || 0} />
              </Form.Item>
            </Col>
            <Col span={4}>
              <Form.Item name="gwPerUnitKg" label="单台毛重 G.W (KG)">
                <InputNumber min={0} style={{ width: '100%' }} placeholder="46.00" />
              </Form.Item>
            </Col>
            <Col span={4}>
              <Form.Item name="nwPerUnitKg" label="单台净重 N.W (KG)">
                <InputNumber min={0} style={{ width: '100%' }} placeholder="39.50" />
              </Form.Item>
            </Col>
          </Row>

          {/* 2. 内部黄色核算区 (对应 PI 右侧 P~V) */}
          <Divider titlePlacement="start">
            二、内部采购与多供应商核算（对应右侧黄色区，发给客户时自动隐藏）
          </Divider>
          <Row gutter={12}>
            <Col span={6}>
              <Form.Item name="category" label="产品大类">
                <Select
                  allowClear
                  showSearch
                  optionFilterProp="label"
                  placeholder="选择大类（如 Bakery Equipment）"
                  options={categories.map((c) => ({ value: c._id, label: c.name }))}
                  onChange={(val) => {
                    const found = categories.find((c) => c._id === val);
                    if (found) form.setFieldsValue({ categoryMajor: found.name });
                  }}
                />
              </Form.Item>
              <Form.Item name="categoryMajor" hidden>
                <Input />
              </Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item name="categoryMinor" label="产品小类">
                <Input placeholder="如：Countertop Convection Oven" />
              </Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item name="supplyType" label="供货方式">
                <Select
                  options={[
                    { value: 'self_produced', label: '自产（自营工厂）' },
                    { value: 'outsourced', label: '外购（外部供应商）' },
                  ]}
                />
              </Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item name="unit" label="计价单位">
                <Input placeholder="Unit / pcs / set" />
              </Form.Item>
            </Col>
          </Row>

          <div style={{ background: 'var(--rk-yellow-bg, #fffbe6)', padding: 12, borderRadius: 6, border: '1px solid #faad14', marginBottom: 16 }}>
            <div style={{ fontWeight: 600, marginBottom: 8 }}>采购来源 / 多供应商报价（同一产品可添加多个供应商）</div>
            <Form.List name="suppliers">
              {(fields, { add, remove }) => (
                <>
                  {fields.map(({ key, name, ...rest }) => (
                    <Row key={key} gutter={8} align="middle" style={{ marginBottom: 8 }}>
                      <Col span={6}>
                        <Form.Item
                          {...rest}
                          name={[name, 'supplierName']}
                          rules={[{ required: true, message: '请输入或选供应商' }]}
                          style={{ marginBottom: 0 }}
                        >
                          <Input
                            list="supplier-datalist"
                            placeholder="供应商或自营工厂(如 AAA / 自产4厂)"
                          />
                        </Form.Item>
                      </Col>
                      <Col span={5}>
                        <Form.Item {...rest} name={[name, 'supplierModel']} style={{ marginBottom: 0 }}>
                          <Input placeholder="供应商型号" />
                        </Form.Item>
                      </Col>
                      <Col span={3}>
                        <Form.Item {...rest} name={[name, 'moq']} style={{ marginBottom: 0 }}>
                          <InputNumber min={1} placeholder="MOQ" style={{ width: '100%' }} />
                        </Form.Item>
                      </Col>
                      <Col span={4}>
                        <Form.Item {...rest} name={[name, 'purchasePriceRmb']} style={{ marginBottom: 0 }}>
                          <InputNumber min={0} placeholder="采购底价(RMB)" style={{ width: '100%' }} />
                        </Form.Item>
                      </Col>
                      <Col span={3}>
                        <Form.Item {...rest} name={[name, 'leadTimeDays']} style={{ marginBottom: 0 }}>
                          <InputNumber min={1} placeholder="交期(天)" style={{ width: '100%' }} />
                        </Form.Item>
                      </Col>
                      <Col span={2}>
                        <Form.Item {...rest} name={[name, 'isDefault']} valuePropName="checked" style={{ marginBottom: 0 }}>
                          <Switch checkedChildren="默认" unCheckedChildren="备选" size="small" />
                        </Form.Item>
                      </Col>
                      <Col span={1}>
                        {fields.length > 1 && (
                          <Button type="text" danger icon={<DeleteOutlined />} onClick={() => remove(name)} />
                        )}
                      </Col>
                    </Row>
                  ))}
                  <datalist id="supplier-datalist">
                    {suppliersList.map((s) => (
                      <option key={s._id} value={s.name} />
                    ))}
                  </datalist>
                  <Button
                    type="dashed"
                    size="small"
                    icon={<PlusOutlined />}
                    onClick={() =>
                      add({
                        supplierName: '',
                        supplierModel: '',
                        moq: 1,
                        purchasePriceRmb: 0,
                        leadTimeDays: 15,
                        isDefault: false,
                      })
                    }
                  >
                    添加备选供应商
                  </Button>
                </>
              )}
            </Form.List>
          </div>

          <Row gutter={12} align="bottom">
            <Col span={5}>
              <Form.Item name="defaultExchangeRate" label="参考汇率 (RMB/USD)">
                <InputNumber min={1} step={0.1} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={5}>
              <Form.Item name="defaultMarkup" label="加价系数 (如 1.1)">
                <InputNumber min={0.5} step={0.05} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={5}>
              <Form.Item label="按底价自动算美金">
                <Button block onClick={autoCalcUsd}>
                  ¥{defaultSupCost} ÷ {wRate} × {wMarkup}
                </Button>
              </Form.Item>
            </Col>
            <Col span={9}>
              <Form.Item
                name="price"
                label="美金参考售价 Unit Price (USD)"
                rules={[{ required: true, message: '请输入或点击自动计算美金价' }]}
              >
                <InputNumber min={0} prefix="$" style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Modal>
    </div>
  );
}
