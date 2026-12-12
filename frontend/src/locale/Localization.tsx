import { ConfigProvider, theme as antdTheme } from 'antd';
import zhCN from 'antd/es/locale/zh_CN';
import dayjs from 'dayjs';
import 'dayjs/locale/zh-cn';
import { useTheme } from '@/context/themeContext';

dayjs.locale('zh-cn');

export default function Localization({ children }: any) {
  const { isDark } = useTheme();

  return (
    <ConfigProvider
      locale={zhCN}
      theme={{
        algorithm: isDark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
        token: {
          colorPrimary: '#14b8a6',
          colorInfo: '#14b8a6',
          colorLink: isDark ? '#2dd4bf' : '#0f766e',
          borderRadius: 8,
          ...(isDark
            ? {
                colorBgLayout: '#0f172a',
                colorBgContainer: '#1e293b',
                colorBgElevated: '#1e293b',
                colorBorderSecondary: '#334155',
              }
            : {
                colorBgLayout: '#f4f7f9',
                colorBgContainer: '#ffffff',
              }),
        },
        components: {
          Card: {
            borderRadiusLG: 12,
          },
          Table: {
            borderRadius: 8,
          },
          Menu: {
            itemBorderRadius: 8,
          },
        },
      }}
    >
      {children}
    </ConfigProvider>
  );
}
