import { useState, useEffect, useMemo, useCallback } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { Badge, Button, Drawer, Layout, Menu, Tag } from 'antd';
import { tradeGet } from '@/request/tradeApi';
import { useRealtimeRefresh } from '@/realtime/tradeRealtime';

import { useAppContext } from '@/context/appContext';
import { selectCurrentAdmin } from '@/redux/auth/selectors';
import useLanguage from '@/locale/useLanguage';
import useResponsive from '@/hooks/useResponsive';
import { useTheme } from '@/context/themeContext';
import { useBrand } from '@/context/brandContext';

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
  CheckSquareOutlined,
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
  const { isDark } = useTheme();
  const { brand, logoSrc } = useBrand();
  const currentAdmin: any = useSelector(selectCurrentAdmin);
  const role: string = currentAdmin?.role || 'owner';

  const { state: stateApp, appContextAction } = useAppContext();
  const { isNavMenuClose } = stateApp;
  const { navMenu } = appContextAction;
  const [showLogoApp, setLogoApp]: any = useState(isNavMenuClose);
  const [currentPath, setCurrentPath]: any = useState(location.pathname.slice(1));

  const translate = useLanguage();
  const navigate = useNavigate();

  // Live highlight badge counts for core business menu items (new/pending PIs, fulfillment tasks, & my todos)
  const [navBadges, setNavBadges] = useState<{
    newPiCount: number;
    newTaskCount: number;
    todoCount: number;
  }>({
    newPiCount: 0,
    newTaskCount: 0,
    todoCount: 0,
  });

  const loadBadges = useCallback(async () => {
    try {
      let newPiCount = 0;
      let newTaskCount = 0;
      let todoCount = 0;
      if (role === 'owner' || role === 'sales') {
        const piRes: any = await tradeGet('salesorder/list-with-progress');
        if (piRes?.success && Array.isArray(piRes.result)) {
          newPiCount = piRes.result.filter((p: any) =>
            ['draft', 'pending', 'ready_to_ship', 'balance_paid'].includes(p.status)
          ).length;
        }
      }
      const [ftRes, wtRes, notifRes]: any[] = await Promise.all([
        tradeGet('fulfillmenttask/list?items=100&sortBy=created&sortValue=-1'),
        tradeGet('worktask/list?items=100'),
        tradeGet('notification/my'),
      ]);
      if (ftRes?.success && Array.isArray(ftRes.result)) {
        newTaskCount = ftRes.result.filter(
          (t: any) => t.status === 'pending' || (t.changeAlert && t.changeAlert !== 'none')
        ).length;
      }
      const openWt =
        wtRes?.success && Array.isArray(wtRes.result)
          ? wtRes.result.filter((t: any) => ['pending', 'in_progress'].includes(t.status)).length
          : 0;
      const bizTodoCount =
        notifRes?.success && Array.isArray(notifRes.result?.items)
          ? notifRes.result.items.filter((it: any) => !String(it.id || '').startsWith('wt-')).length
          : 0;
      todoCount = openWt + bizTodoCount;
      setNavBadges({ newPiCount, newTaskCount, todoCount });
    } catch {
      // Silent fallback for nav badges
    }
  }, [role]);

  useEffect(() => {
    loadBadges();
  }, [loadBadges, location.pathname]);

  useRealtimeRefresh(['*'], loadBadges);

  const items = useMemo(() => {
    const allItems = [
      {
        key: 'fulfillment',
        roles: ['merchandiser'],
        icon: <ToolOutlined style={{ color: '#fa8c16' }} />,
        label: (
          <Link
            to={'/fulfillment'}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontWeight: 600 }}
          >
            <span>跟单工作台（首页）</span>
            {navBadges.newTaskCount > 0 && (
              <Badge count={navBadges.newTaskCount} size="small" color="#fa8c16" />
            )}
          </Link>
        ),
      },
      {
        key: 'dashboard',
        roles: ['owner', 'sales'],
        icon: <DashboardOutlined />,
        label: <Link to={'/dashboard'}>{translate('dashboard')}</Link>,
      },
      {
        key: 'todo',
        roles: ['owner', 'sales', 'merchandiser'],
        icon: (
          <CheckSquareOutlined
            style={navBadges.todoCount > 0 ? { color: '#14b8a6' } : undefined}
          />
        ),
        label: (
          <Link
            to={'/todo'}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontWeight: navBadges.todoCount > 0 ? 600 : undefined,
            }}
          >
            <span>{role === 'owner' ? '我的待办 / 任务指派' : '我的待办'}</span>
            {navBadges.todoCount > 0 && (
              <Badge count={navBadges.todoCount} size="small" color="#14b8a6" />
            )}
          </Link>
        ),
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
        icon: <ShoppingOutlined style={navBadges.newPiCount > 0 ? { color: '#fa8c16' } : undefined} />,
        label: (
          <Link
            to={'/salesorder'}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontWeight: navBadges.newPiCount > 0 ? 600 : undefined,
            }}
          >
            <span>形式发票 (PI)</span>
            {navBadges.newPiCount > 0 && (
              <Badge count={navBadges.newPiCount} size="small" color="#faad14" />
            )}
          </Link>
        ),
      },
      {
        key: 'fulfillment',
        roles: ['owner', 'sales'],
        icon: <ToolOutlined style={navBadges.newTaskCount > 0 ? { color: '#fa8c16' } : undefined} />,
        label: (
          <Link
            to={'/fulfillment'}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontWeight: navBadges.newTaskCount > 0 ? 600 : undefined,
            }}
          >
            <span>{role === 'sales' ? '跟单进度' : '跟单工作台'}</span>
            {navBadges.newTaskCount > 0 && (
              <Badge count={navBadges.newTaskCount} size="small" color="#fa8c16" />
            )}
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
  }, [role, translate, navBadges]);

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
        overflowY: 'auto',
        overflowX: 'hidden',
        height: '100vh',
        position: isMobile ? 'relative' : 'sticky',
        top: 0,
        left: 0,
        flexShrink: 0,
        background: isDark ? '#1e293b' : '#ffffff',
        borderRight: isDark ? '1px solid #334155' : '1px solid #e6edf3',
      }}
      theme={isDark ? 'dark' : 'light'}
    >
      <div
        className="logo"
        onClick={() => navigate(role === 'merchandiser' ? '/fulfillment' : '/')}
        style={{
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-start',
          padding: '4px 0',
        }}
      >
        <img
          src={logoSrc}
          alt={brand.brandLogoText || 'RUIKING'}
          style={{
            height: 36,
            maxWidth: 185,
            objectFit: 'contain',
            display: 'block',
          }}
        />
      </div>
      {!showLogoApp && (
        <div style={{ padding: '0 20px 14px' }}>
          <Tag color={roleMeta.color} style={{ margin: 0, borderRadius: 6 }}>
            当前角色：{roleMeta.label}
          </Tag>
        </div>
      )}
      <Menu
        items={items}
        mode="inline"
        theme={isDark ? 'dark' : 'light'}
        selectedKeys={[currentPath]}
        style={{
          width: '100%',
          borderInlineEnd: 'none',
          paddingBottom: 24,
          background: 'transparent',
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
