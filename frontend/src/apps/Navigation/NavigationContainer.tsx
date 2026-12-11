import { useState, useEffect, useMemo } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { Button, Drawer, Layout, Menu, Tag } from 'antd';

import { useAppContext } from '@/context/appContext';
import { selectCurrentAdmin } from '@/redux/auth/selectors';
import useLanguage from '@/locale/useLanguage';
import logoIcon from '@/style/images/logo-icon.svg';
import logoText from '@/style/images/logo-text.svg';
import useResponsive from '@/hooks/useResponsive';

import {
  SettingOutlined,
  CustomerServiceOutlined,
  ContainerOutlined,
  DashboardOutlined,
  MenuOutlined,
  FileOutlined,
  ProductOutlined,
  TeamOutlined,
  UserSwitchOutlined,
  ShoppingOutlined,
  ToolOutlined,
  SafetyCertificateOutlined,
  ShopOutlined,
  HistoryOutlined,
} from '@ant-design/icons';

const { Sider } = Layout;

const ROLE_META: Record<string, { label: string; color: string }> = {
  owner: { label: '外贸经理', color: 'purple' },
  sales: { label: '普通业务员', color: 'blue' },
  merchandiser: { label: '跟单 / 采购端', color: 'orange' },
};

export default function Navigation() {
  const { isMobile }: any = useResponsive();
  return isMobile ? <MobileSidebar /> : <Sidebar collapsible={false} />;
}

function Sidebar({ collapsible, isMobile = false }: any) {
  const location = useLocation();
  const currentAdmin: any = useSelector(selectCurrentAdmin);
  const role: string = currentAdmin?.role || 'owner';

  const { state: stateApp, appContextAction } = useAppContext();
  const { isNavMenuClose } = stateApp;
  const { navMenu } = appContextAction;
  const [showLogoApp, setLogoApp]: any = useState(isNavMenuClose);
  const [currentPath, setCurrentPath]: any = useState(location.pathname.slice(1));

  const translate = useLanguage();
  const navigate = useNavigate();

  const items = useMemo(() => {
    const allItems = [
      {
        key: 'dashboard',
        roles: ['owner', 'sales'],
        icon: <DashboardOutlined />,
        label: <Link to={'/dashboard'}>{translate('dashboard')}</Link>,
      },
      {
        key: 'customer',
        roles: ['owner', 'sales'],
        icon: <CustomerServiceOutlined />,
        label: <Link to={'/customer'}>{translate('customers')}</Link>,
      },
      {
        key: 'lead',
        roles: ['owner', 'sales'],
        icon: <UserSwitchOutlined />,
        label: <Link to={'/lead'}>{translate('leads')}</Link>,
      },
      {
        key: 'productcategory',
        roles: ['owner', 'sales', 'merchandiser'],
        icon: <TeamOutlined />,
        label: <Link to={'/productcategory'}>{translate('products_category')}</Link>,
      },
      {
        key: 'product',
        roles: ['owner', 'sales', 'merchandiser'],
        icon: <ProductOutlined />,
        label: <Link to={'/product'}>{translate('products')}</Link>,
      },
      {
        key: 'supplier',
        roles: ['owner', 'merchandiser'],
        icon: <ShopOutlined />,
        label: <Link to={'/supplier'}>供应商 / 工厂</Link>,
      },
      {
        key: 'quote',
        roles: ['owner', 'sales'],
        icon: <FileOutlined />,
        label: <Link to={'/quote'}>{translate('quotes')}</Link>,
      },
      {
        key: 'salesorder',
        roles: ['owner', 'sales'],
        icon: <ShoppingOutlined />,
        label: <Link to={'/salesorder'}>形式发票 (PI)</Link>,
      },
      {
        key: 'fulfillment',
        roles: ['owner', 'sales', 'merchandiser'],
        icon: <ToolOutlined />,
        label: (
          <Link to={'/fulfillment'}>
            {role === 'sales' ? '跟单进度' : '跟单工作台'}
          </Link>
        ),
      },
      {
        key: 'invoice',
        roles: ['owner', 'sales', 'merchandiser'],
        icon: <ContainerOutlined />,
        label: <Link to={'/invoice'}>正式发票 (Invoice)</Link>,
      },
      {
        key: 'auditlog',
        roles: ['owner', 'sales', 'merchandiser'],
        icon: <HistoryOutlined />,
        label: <Link to={'/auditlog'}>操作日志</Link>,
      },
      {
        key: 'admin',
        roles: ['owner'],
        icon: <SafetyCertificateOutlined />,
        label: <Link to={'/admin'}>成员与权限</Link>,
      },
      {
        key: 'settings',
        roles: ['owner'],
        icon: <SettingOutlined />,
        label: <Link to={'/settings'}>{translate('settings')}</Link>,
      },
    ];

    return allItems
      .filter((item) => item.roles.includes(role))
      .map(({ roles: _roles, ...menuItem }) => menuItem);
  }, [role, translate]);

  useEffect(() => {
    if (location) {
      const seg = location.pathname.split('/')[1] || (role === 'merchandiser' ? 'fulfillment' : 'dashboard');
      if (currentPath !== seg) {
        setCurrentPath(seg);
      }
    }
  }, [location, currentPath, role]);

  useEffect(() => {
    if (isNavMenuClose) {
      setLogoApp(isNavMenuClose);
    }
    const timer = setTimeout(() => {
      if (!isNavMenuClose) {
        setLogoApp(isNavMenuClose);
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [isNavMenuClose]);

  const onCollapse = () => {
    navMenu.collapse();
  };

  const roleMeta = ROLE_META[role] || ROLE_META.owner;

  return (
    <Sider
      collapsible={collapsible}
      collapsed={collapsible ? isNavMenuClose : collapsible}
      onCollapse={onCollapse}
      className="navigation"
      width={240}
      style={{
        overflow: 'auto',
        height: '100vh',
        position: isMobile ? 'absolute' : 'relative',
        bottom: '20px',
        ...(!isMobile && {
          left: '20px',
          top: '20px',
        }),
      }}
      theme={'light'}
    >
      <div
        className="logo"
        onClick={() => navigate(role === 'merchandiser' ? '/fulfillment' : '/')}
        style={{
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
        }}
      >
        <img src={logoIcon} alt="Logo" style={{ marginLeft: '-5px', height: '36px' }} />
        {!showLogoApp && (
          <img
            src={logoText}
            alt="Logo"
            style={{
              marginTop: '3px',
              marginLeft: '10px',
              height: '32px',
            }}
          />
        )}
      </div>
      {!showLogoApp && (
        <div style={{ padding: '0 20px 12px' }}>
          <Tag color={roleMeta.color} style={{ margin: 0 }}>
            当前角色：{roleMeta.label}
          </Tag>
        </div>
      )}
      <Menu
        items={items}
        mode="inline"
        theme={'light'}
        selectedKeys={[currentPath]}
        style={{
          width: 240,
        }}
      />
    </Sider>
  );
}

function MobileSidebar() {
  const [visible, setVisible]: any = useState(false);

  return (
    <>
      <Button
        type="text"
        size="large"
        onClick={() => setVisible(true)}
        className="mobile-sidebar-btn"
        style={{ marginLeft: 25 }}
      >
        <MenuOutlined style={{ fontSize: 18 }} />
      </Button>
      <Drawer
        width={250}
        placement={'left'}
        closable={false}
        onClose={() => setVisible(false)}
        open={visible}
      >
        <Sidebar collapsible={false} isMobile={true} />
      </Drawer>
    </>
  );
}
