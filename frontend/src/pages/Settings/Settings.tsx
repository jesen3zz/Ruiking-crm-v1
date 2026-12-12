import { useState, useEffect } from 'react';
import {
  Card,
  Form,
  Input,
  InputNumber,
  Button,
  Row,
  Col,
  Alert,
  Divider,
  Spin,
  Upload,
  Space,
  Table,
  Tag,
  Modal,
  Select,
  Switch,
  Popconfirm,
  Typography,
  message,
} from 'antd';
import {
  SaveOutlined,
  BankOutlined,
  GlobalOutlined,
  UploadOutlined,
  PlusOutlined,
  EditOutlined,
  DeleteOutlined,
  StarFilled,
  UndoOutlined,
} from '@ant-design/icons';
import { tradeGet, tradePatch, tradeUpload, resolveFileUrl } from '@/request/tradeApi';
import { useBrand } from '@/context/brandContext';
import { POPULAR_CURRENCIES } from '@/utils/currencies';
import defaultRuikingLogo from '@/style/images/ruiking-logo.png';

const { Text } = Typography;

export interface BankAccountItem {
  id: string;
  label: string;
  currency: string;
  beneficiary: string;
  bankName: string;
  bankAddress?: string;
  accountNo: string;
  swiftCode?: string;
  notes?: string;
  isDefault?: boolean;
}

export default function TradeSettingsPage() {
  const { refreshBrand } = useBrand();
  const [form] = Form.useForm();
  const [bankForm] = Form.useForm();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [logoUrl, setLogoUrl] = useState<string>('');
  const [bankAccounts, setBankAccounts] = useState<BankAccountItem[]>([]);
  const [liveCurrencies, setLiveCurrencies] = useState<any[]>([]);

  const [bankModal, setBankModal] = useState<{ open: boolean; editing: BankAccountItem | null }>({
    open: false,
    editing: null,
  });

  useEffect(() => {
    let cancelled = false;
    tradeGet('trade-profile')
      .then((res: any) => {
        if (cancelled) return;
        if (res?.success && res.result) {
          form.setFieldsValue(res.result);
          setLogoUrl(res.result.logoUrl || '');
          setBankAccounts(Array.isArray(res.result.bankAccounts) ? res.result.bankAccounts : []);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    // Load live currencies in the background without blocking the Settings form
    tradeGet('exchange-rates')
      .then((rateRes: any) => {
        if (cancelled) return;
        if (rateRes?.success && Array.isArray(rateRes.result?.currencies)) {
          setLiveCurrencies(rateRes.result.currencies);
        }
      })
      .catch(() => {
        // Fallback to POPULAR_CURRENCIES
      });

    return () => {
      cancelled = true;
    };
  }, [form]);

  const persistProfile = async (overrideAccounts?: BankAccountItem[], overrideLogoUrl?: string) => {
    const values = await form.validateFields();
    setSaving(true);
    try {
      const payload = {
        ...values,
        logoUrl: overrideLogoUrl !== undefined ? overrideLogoUrl : logoUrl,
        bankAccounts: overrideAccounts !== undefined ? overrideAccounts : bankAccounts,
      };
      const res: any = await tradePatch('trade-profile', payload);
      if (res?.success && res.result) {
        setLogoUrl(res.result.logoUrl || '');
        setBankAccounts(Array.isArray(res.result.bankAccounts) ? res.result.bankAccounts : []);
        await refreshBrand();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleUploadLogo = async (file: File) => {
    setUploadingLogo(true);
    try {
      const res: any = await tradeUpload('trade-profile/upload-logo', file);
      if (res?.success && res.result?.logoUrl) {
        setLogoUrl(res.result.logoUrl);
        await refreshBrand();
      }
    } finally {
      setUploadingLogo(false);
    }
    return false;
  };

  const handleResetLogo = async () => {
    await persistProfile(undefined, '');
    message.success('已恢复默认 RUIKING Logo');
  };

  const openBankModal = (editing: BankAccountItem | null = null) => {
    setBankModal({ open: true, editing });
  };

  useEffect(() => {
    if (!bankModal.open) return;
    bankForm.resetFields();
    if (bankModal.editing) {
      bankForm.setFieldsValue(bankModal.editing);
    } else {
      bankForm.setFieldsValue({
        currency: 'USD',
        beneficiary: form.getFieldValue('companyNameEn') || '',
        isDefault: bankAccounts.length === 0,
        notes: 'Please send T/T bank slip via email/WhatsApp after remittance.',
      });
    }
  }, [bankModal, bankForm, form, bankAccounts.length]);

  const handleSaveBankAccount = async () => {
    const vals = await bankForm.validateFields();
    let nextList: BankAccountItem[];
    if (bankModal.editing) {
      nextList = bankAccounts.map((b) =>
        b.id === bankModal.editing!.id ? { ...b, ...vals } : b
      );
    } else {
      const newItem: BankAccountItem = {
        ...vals,
        id: `bank_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      };
      nextList = [...bankAccounts, newItem];
    }

    if (vals.isDefault) {
      const targetId = bankModal.editing
        ? bankModal.editing.id
        : nextList[nextList.length - 1].id;
      nextList = nextList.map((b) => ({ ...b, isDefault: b.id === targetId }));
    } else if (nextList.length > 0 && !nextList.some((b) => b.isDefault)) {
      nextList[0].isDefault = true;
    }

    setBankModal({ open: false, editing: null });
    await persistProfile(nextList);
  };

  const handleSetDefaultBank = async (id: string) => {
    const nextList = bankAccounts.map((b) => ({ ...b, isDefault: b.id === id }));
    await persistProfile(nextList);
  };

  const handleDeleteBank = async (id: string) => {
    const nextList = bankAccounts.filter((b) => b.id !== id);
    if (nextList.length > 0 && !nextList.some((b) => b.isDefault)) {
      nextList[0].isDefault = true;
    }
    await persistProfile(nextList);
  };

  const bankColumns = [
    {
      title: '账户别名 / 适用币种',
      key: 'label',
      width: 210,
      render: (_: any, r: BankAccountItem) => (
        <div>
          <Space size={4} wrap>
            <Text strong>{r.label}</Text>
            <Tag color="cyan">{r.currency}</Tag>
            {r.isDefault && (
              <Tag color="gold" icon={<StarFilled />}>
                默认
              </Tag>
            )}
          </Space>
        </div>
      ),
    },
    {
      title: '收款人 / 开户行',
      key: 'bank',
      width: 260,
      render: (_: any, r: BankAccountItem) => (
        <div style={{ fontSize: 12 }}>
          <div style={{ fontWeight: 600 }}>{r.beneficiary || '-'}</div>
          <Text type="secondary">{r.bankName || '-'}</Text>
        </div>
      ),
    },
    {
      title: '收款账号 / SWIFT',
      key: 'acct',
      width: 240,
      render: (_: any, r: BankAccountItem) => (
        <div style={{ fontSize: 12 }}>
          <div>账号：{r.accountNo || '-'}</div>
          {r.swiftCode && <Text type="secondary">SWIFT：{r.swiftCode}</Text>}
        </div>
      ),
    },
    {
      title: '操作',
      key: 'ops',
      width: 210,
      render: (_: any, r: BankAccountItem) => (
        <Space>
          {!r.isDefault && (
            <Button size="small" onClick={() => handleSetDefaultBank(r.id)}>
              设为默认
            </Button>
          )}
          <Button size="small" icon={<EditOutlined />} onClick={() => openBankModal(r)}>
            编辑
          </Button>
          <Popconfirm title="确定删除该收款银行账户？" onConfirm={() => handleDeleteBank(r.id)}>
            <Button size="small" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div style={{ padding: '20px 24px', maxWidth: 1120 }}>
      <Spin spinning={loading}>
      <Card
        title="公司品牌（名称 & Logo）与收款银行账户设置"
        extra={
          <Button
            type="primary"
            icon={<SaveOutlined />}
            loading={saving}
            onClick={() => persistProfile()}
          >
            保存全部配置
          </Button>
        }
      >
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 20 }}
          title="此处配置的公司名称、自定义 Logo 会实时同步到左侧导航栏、登录页、浏览器标题及所有导出的报价单 / PI / 正式发票 PDF；下方添加的多个收款银行账户，在新建报价或 PI 时可直接下拉选择并自动印在单证底部。"
        />

        <Form form={form} layout="vertical">
          <Divider titlePlacement="start">
            <GlobalOutlined /> 一、公司名称与自定义 Logo
          </Divider>

          <Row gutter={16} align="middle" style={{ marginBottom: 16 }}>
            <Col xs={24} md={8}>
              <div
                style={{
                  border: '1px dashed var(--rk-border, #d9d9d9)',
                  background: 'var(--rk-bg-subtle, #fafafa)',
                  borderRadius: 10,
                  padding: 16,
                  textAlign: 'center',
                }}
              >
                <img
                  src={logoUrl ? resolveFileUrl(logoUrl) : defaultRuikingLogo}
                  alt="Company Logo"
                  style={{
                    maxHeight: 54,
                    maxWidth: '100%',
                    objectFit: 'contain',
                    display: 'block',
                    margin: '0 auto 12px',
                  }}
                />
                <Space>
                  <Upload
                    accept="image/*"
                    showUploadList={false}
                    beforeUpload={handleUploadLogo}
                  >
                    <Button size="small" type="primary" icon={<UploadOutlined />} loading={uploadingLogo}>
                      上传自定义 Logo
                    </Button>
                  </Upload>
                  {logoUrl && (
                    <Button size="small" icon={<UndoOutlined />} onClick={handleResetLogo}>
                      恢复默认
                    </Button>
                  )}
                </Space>
                <div style={{ fontSize: 11, color: 'var(--rk-text-secondary, #888)', marginTop: 6 }}>
                  建议透明底 PNG（横版），上传后全站和 PDF 自动生效
                </div>
              </div>
            </Col>
            <Col xs={24} md={16}>
              <Row gutter={12}>
                <Col span={10}>
                  <Form.Item
                    name="brandLogoText"
                    label="品牌简称"
                    rules={[{ required: true, message: '请输入品牌简称' }]}
                  >
                    <Input placeholder="RUIKING" />
                  </Form.Item>
                </Col>
                <Col span={14}>
                  <Form.Item
                    name="companyNameZh"
                    label="系统显示标题 / 公司中文名"
                    rules={[{ required: true, message: '请输入公司中文名或系统标题' }]}
                  >
                    <Input placeholder="RUIKINGCRM系统" />
                  </Form.Item>
                </Col>
              </Row>
              <Form.Item
                name="companyNameEn"
                label="公司英文全称（印在报价单 / PI / 发票抬头）"
                rules={[{ required: true, message: '请输入公司英文全称' }]}
                style={{ marginBottom: 0 }}
              >
                <Input placeholder="RUIKING TECHNOLOGY (GUANGZHOU) CO., LTD" />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item name="operationAddress" label="运营中心地址 (Operation Center)">
            <Input />
          </Form.Item>
          <Form.Item name="factoryAddress" label="工厂地址 (Industrial Park / Factory)">
            <Input />
          </Form.Item>
          <Form.Item name="defaultTradeTerm" label="默认贸易条款 (Trade Term)">
            <Input />
          </Form.Item>
          <Row gutter={16}>
            <Col span={8}>
              <Form.Item name="defaultExchangeRate" label="默认参考汇率 (RMB / USD)">
                <InputNumber min={0.01} step={0.1} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="defaultMarkupFactor" label="默认加价系数 (如 1.1)">
                <InputNumber min={0.5} step={0.05} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>

          <Divider titlePlacement="start">
            <BankOutlined /> 二、收款银行账户管理（做报价 / PI 时可自由选择对应账户）
          </Divider>

          <div
            style={{
              marginBottom: 12,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 16,
              flexWrap: 'wrap',
            }}
          >
            <Text type="secondary" style={{ flex: 1, minWidth: 260 }}>
              可添加多个收款账户（如香港美金户、大陆人民币公账、欧元户、日元户等），新建报价/PI 时会自动按币种匹配或由业务员任选。
            </Text>
            <Button type="primary" icon={<PlusOutlined />} onClick={() => openBankModal(null)}>
              新增收款银行账户
            </Button>
          </div>

          <Table
            rowKey="id"
            size="small"
            bordered
            columns={bankColumns}
            dataSource={bankAccounts}
            pagination={false}
            scroll={{ x: 860 }}
            style={{ marginBottom: 20 }}
          />

          <Button
            type="primary"
            icon={<SaveOutlined />}
            loading={saving}
            onClick={() => persistProfile()}
          >
            保存配置
          </Button>
        </Form>
      </Card>
      </Spin>

      {/* Add / Edit Bank Account Modal */}
      <Modal
        title={bankModal.editing ? '编辑收款银行账户' : '新增收款银行账户'}
        open={bankModal.open}
        forceRender
        onCancel={() => setBankModal({ open: false, editing: null })}
        onOk={handleSaveBankAccount}
        okText="保存账户"
        width={620}
      >
        <Form form={bankForm} layout="vertical">
          <Row gutter={12}>
            <Col span={14}>
              <Form.Item
                name="label"
                label="账户别名（便于业务员做 PI 时快速识别）"
                rules={[{ required: true, message: '请输入账户别名' }]}
              >
                <Input placeholder="例如：香港汇丰美金账户 / 中行人民币公账 / 欧元离岸户" />
              </Form.Item>
            </Col>
            <Col span={10}>
              <Form.Item
                name="currency"
                label="适用币种"
                rules={[{ required: true, message: '请选择适用币种' }]}
              >
                <Select
                  showSearch
                  optionFilterProp="label"
                  options={[
                    { value: 'MULTI', label: 'MULTI (多币种通用)' },
                    ...(liveCurrencies.length > 0 ? liveCurrencies : POPULAR_CURRENCIES).map((c: any) => ({
                      value: c.code,
                      label: `${c.code} (${String(c.symbol || c.code).trim()} ${c.nameZh})`,
                    })),
                  ]}
                />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item
                name="beneficiary"
                label="收款人名称 (Beneficiary Name)"
                rules={[{ required: true, message: '请输入收款人名称' }]}
              >
                <Input placeholder="RUIKING TECHNOLOGY (GUANGZHOU) CO., LTD" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item
                name="bankName"
                label="开户行名称 (Bank Name)"
                rules={[{ required: true, message: '请输入开户行名称' }]}
              >
                <Input placeholder="HSBC HONG KONG / BANK OF CHINA" />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={12}>
            <Col span={14}>
              <Form.Item
                name="accountNo"
                label="收款账号 (Account No. / IBAN)"
                rules={[{ required: true, message: '请输入收款账号' }]}
              >
                <Input placeholder="输入银行账号" />
              </Form.Item>
            </Col>
            <Col span={10}>
              <Form.Item name="swiftCode" label="SWIFT / BIC Code">
                <Input placeholder="如：HSBCHKHHHKH" />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="bankAddress" label="银行地址 (Bank Address)">
            <Input placeholder="银行英文/中文地址" />
          </Form.Item>
          <Form.Item name="notes" label="汇款附言 / 备注 (Remittance Note)">
            <Input.TextArea rows={2} placeholder="如：Please send T/T slip after remittance." />
          </Form.Item>
          <Form.Item name="isDefault" label="设为默认收款账户" valuePropName="checked">
            <Switch />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
