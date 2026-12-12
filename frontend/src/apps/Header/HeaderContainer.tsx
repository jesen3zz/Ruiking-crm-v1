import { useSelector } from 'react-redux';
import { Link, useNavigate } from 'react-router-dom';
import { Avatar, Button, Dropdown, Layout, Tooltip } from 'antd';
import { LogoutOutlined, MoonOutlined, SunOutlined, ToolOutlined, UserOutlined } from '@ant-design/icons';
import TradeNotificationBell from '@/components/TradeNotificationBell';
import { useTheme } from '@/context/themeContext';

import { selectCurrentAdmin } from '@/redux/auth/selectors';

import { FILE_BASE_URL } from '@/config/serverApiConfig';

import useLanguage from '@/locale/useLanguage';

export default function HeaderContent() {
  const currentAdmin: any = useSelector(selectCurrentAdmin);
  const { isDark, toggleTheme } = useTheme();
  const { Header } = Layout;

  const translate = useLanguage();

  const ProfileDropdown = (_props?: any) => {
    const navigate = useNavigate();
    return (
      <div className="profileDropdown" onClick={() => navigate('/profile')}>
        <Avatar
          size="large"
          className="last"
          src={
            currentAdmin?.photo
              ? /^https?:\/\//i.test(currentAdmin.photo)
                ? currentAdmin.photo
                : FILE_BASE_URL + currentAdmin.photo
              : undefined
          }
          style={{
            color: '#f56a00',
            backgroundColor: currentAdmin?.photo ? 'none' : '#fde3cf',
            boxShadow: 'rgba(150, 190, 238, 0.35) 0px 0px 6px 1px',
          }}
        >
          {currentAdmin?.name?.charAt(0)?.toUpperCase()}
        </Avatar>
        <div className="profileDropdownInfo">
          <p>
            {currentAdmin?.name} {currentAdmin?.surname}
          </p>
          <p>{currentAdmin?.email}</p>
        </div>
      </div>
    );
  };

  const DropdownMenu = ({ text }: any) => {
    return <span style={{}}>{text}</span>;
  };

  const items = [
    {
      label: <ProfileDropdown className="headerDropDownMenu" />,
      key: 'ProfileDropdown',
    },
    {
      type: 'divider',
    },
    {
      icon: <UserOutlined />,
      key: 'settingProfile',
      label: (
        <Link to={'/profile'}>
          <DropdownMenu text={translate('profile_settings')} />
        </Link>
      ),
    },
    ...(currentAdmin?.role === 'owner'
      ? [
          {
            icon: <ToolOutlined />,
            key: 'settingApp',
            label: <Link to={'/settings'}>{translate('app_settings')}</Link>,
          },
        ]
      : []),

    {
      type: 'divider',
    },

    {
      icon: <LogoutOutlined />,
      key: 'logout',
      label: <Link to={'/logout'}>{translate('logout')}</Link>,
    },
  ];

  return (
    <Header
      style={{
        padding: '0 24px',
        background: isDark ? '#1e293b' : '#ffffff',
        borderBottom: isDark ? '1px solid #334155' : '1px solid #e6edf3',
        display: 'flex',
        flexDirection: 'row-reverse',
        alignItems: 'center',
        justifyContent: 'flex-start',
        gap: '14px',
      }}
    >
      <Dropdown
        menu={{
          items: items as any,
        }}
        trigger={['click']}
        placement="bottomRight"
        {...({ stye: { width: '280px', float: 'right' } } as any)}
      >
        <Avatar
          className="last"
          src={
            currentAdmin?.photo
              ? /^https?:\/\//i.test(currentAdmin.photo)
                ? currentAdmin.photo
                : FILE_BASE_URL + currentAdmin.photo
              : undefined
          }
          style={{
            color: '#0f766e',
            backgroundColor: currentAdmin?.photo ? 'none' : '#ccfbf1',
            boxShadow: 'rgba(20, 184, 166, 0.28) 0px 0px 10px 1px',
            float: 'right',
            cursor: 'pointer',
          }}
          size="large"
        >
          {currentAdmin?.name?.charAt(0)?.toUpperCase()}
        </Avatar>
      </Dropdown>
      <TradeNotificationBell />
      <Tooltip title={isDark ? '切换为白天模式' : '切换为黑夜模式'}>
        <Button
          type="text"
          shape="circle"
          size="large"
          onClick={toggleTheme}
          icon={
            isDark ? (
              <SunOutlined style={{ fontSize: 18, color: '#fbbf24' }} />
            ) : (
              <MoonOutlined style={{ fontSize: 18, color: '#475569' }} />
            )
          }
        />
      </Tooltip>
    </Header>
  );
}

//  console.log(
//    '🚀 Welcome to IDURAR ERP CRM! Did you know that we also offer commercial customization services? Contact us at hello@idurarapp.com for more information.'
//  );
