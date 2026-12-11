import { useState, useEffect } from 'react';
import { Card, Form, Input, InputNumber, Button, Row, Col, Alert, Divider, Spin } from 'antd';
import { SaveOutlined, BankOutlined, GlobalOutlined } from '@ant-design/icons';
import { tradeGet, tradePatch } from '@/request/tradeApi';

export default function TradeSettingsPage() {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    tradeGet('trade-profile')
      .then((res: any) => {
        if (res?.success && res.result) {
          form.setFieldsValue(res.result);
        }
      })
      .finally(() => setLoading(false));
  }, [form]);

  const handleSave = async () => {
    const values = await form.validateFields();
    setSaving(true);
    try {
      await tradePatch('trade-profile', values);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div style={{ padding: 80, textAlign: 'center' }}>
        <Spin size="large" />
      </div>
    );
  }

  return (
    <div style={{ padding: '20px 24px', maxWidth: 1020 }}>
      <Card
        title="外贸单证抬头与美金收款账户设置（外贸经理专属）"
        extra={
          <Button type="primary" icon={<SaveOutlined />} loading={saving} onClick={handleSave}>
            保存全部配置
          </Button>
        }
      >
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 20 }}
          message="此处保存的公司英文抬头、工厂地址、贸易条款和美金收款银行信息，会自动印在每一次导出的报价单 (Quotation)、形式发票 (PI) 和正式商业发票 (Commercial Invoice) PDF / Excel 中。"
        />

        <Form form={form} layout="vertical">
          <Divider orientation="left">
            <GlobalOutlined /> 一、公司英文抬头与默认外贸参数
          </Divider>
          <Row gutter={16}>
            <Col span={8}>
              <Form.Item name="brandLogoText" label="品牌标识文字（抬头顶部大字）" rules={[{ required: true }]}>
                <Input placeholder="RUIKING" />
              </Form.Item>
            </Col>
            <Col span={16}>
              <Form.Item name="companyNameEn" label="公司英文全称" rules={[{ required: true }]}>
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
                <InputNumber min={1} step={0.1} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="defaultMarkupFactor" label="默认加价系数 (如 1.1)">
                <InputNumber min={0.5} step={0.05} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>

          <Divider orientation="left">
            <BankOutlined /> 二、美金收款银行账户 (USD Bank Details — 自动印在 PI & Invoice 底部)
          </Divider>
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="bankBeneficiary" label="收款人英文名 (Beneficiary Name)">
                <Input placeholder="RUIKING TECHNOLOGY (GUANGZHOU) CO., LTD" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="bankName" label="开户行名称 (Bank Name)">
                <Input placeholder="BANK OF CHINA GUANGZHOU BRANCH" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="bankAccountNo" label="美金账号 (Account No.)">
                <Input placeholder="输入公司公账美金账号，留空则不打印账号行" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="bankSwiftCode" label="SWIFT Code / BIC">
                <Input placeholder="如：BKCHCNBJ400" />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="bankAddress" label="银行英文地址 (Bank Address)">
            <Input />
          </Form.Item>
          <Form.Item name="bankNotes" label="汇款附言提示 (Remittance Note)">
            <Input.TextArea rows={2} />
          </Form.Item>

          <Button type="primary" icon={<SaveOutlined />} loading={saving} onClick={handleSave}>
            保存配置
          </Button>
        </Form>
      </Card>
    </div>
  );
}
