import { Layout, Typography, Tag, Space } from 'antd';
import { useBrand } from '@/context/brandContext';

const { Content } = Layout;
const { Title, Text } = Typography;

export default function SideContent() {
  const { brand, logoSrc } = useBrand();

  return (
    <Content
      style={{
        padding: '130px 36px 36px',
        width: '100%',
        maxWidth: '460px',
        margin: '0 auto',
      }}
      className="sideContent"
    >
      <div style={{ width: '100%' }}>
        <img
          src={logoSrc}
          alt={brand.brandLogoText || 'RUIKING'}
          style={{ margin: '0 0 28px', display: 'block', maxWidth: 230, maxHeight: 72, objectFit: 'contain' }}
        />

        <Title level={2} style={{ fontSize: 26, marginBottom: 12 }}>
          {brand.companyNameZh || 'RUIKINGCRM系统'}
        </Title>
        {brand.companyNameEn && (
          <Text type="secondary" style={{ fontSize: 13, display: 'block', marginBottom: 10 }}>
            {brand.companyNameEn}
          </Text>
        )}
        <Text type="secondary" style={{ fontSize: 14, lineHeight: 1.8, display: 'block' }}>
          面向外贸团队的一体化业务协作平台：客户线索、多供应商产品库、选品报价、形式发票 (PI)、生产采购跟单、商业发票与箱单实时联动。
        </Text>
        <Space wrap style={{ marginTop: 20 }}>
          <Tag color="cyan">外贸经理全局视图</Tag>
          <Tag color="blue">业务员按客户跟进</Tag>
          <Tag color="orange">跟单实时推单提醒</Tag>
        </Space>
      </div>
    </Content>
  );
}
