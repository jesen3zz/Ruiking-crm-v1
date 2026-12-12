import { Suspense, useLayoutEffect, useEffect, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { Layout, notification, Button } from 'antd';
import { selectCurrentAdmin } from '@/redux/auth/selectors';
import {
  startTradeRealtime,
  stopTradeRealtime,
  subscribeTradeRealtime,
} from '@/realtime/tradeRealtime';

import { useAppContext } from '@/context/appContext';

import Navigation from '@/apps/Navigation/NavigationContainer';

import HeaderContent from '@/apps/Header/HeaderContainer';
import PageLoader from '@/components/PageLoader';

import { settingsAction } from '@/redux/settings/actions';

import { selectSettings } from '@/redux/settings/selectors';

import AppRouter from '@/router/AppRouter';

import useResponsive from '@/hooks/useResponsive';
import { useTheme } from '@/context/themeContext';

import storePersist from '@/redux/storePersist';

function RealtimeBridge() {
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  const currentAdmin: any = useSelector(selectCurrentAdmin);
  const myId = String(currentAdmin?._id || '');

  useEffect(() => {
    if (!myId) return;
    startTradeRealtime();
    const unsubscribe = subscribeTradeRealtime((event) => {
      if (event.type !== 'trade_event' || event.silent) return;
      // Don't pop a toast for your own action (your pages still auto-refresh)
      if (event.operatorId && event.operatorId === myId) return;

      const level = event.level || 'info';
      const notifyFn =
        level === 'error'
          ? notification.error
          : level === 'warning'
          ? notification.warning
          : level === 'success'
          ? notification.success
          : notification.info;

      const key = `rt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      notifyFn({
        key,
        message: event.title || event.action || '业务实时动态',
        description: event.detail || '',
        placement: 'topRight',
        duration: 6,
        btn: event.link ? (
          <Button
            type="primary"
            size="small"
            onClick={() => {
              notification.destroy(key);
              navigateRef.current(event.link!);
            }}
          >
            立即查看
          </Button>
        ) : undefined,
      });
    });

    return () => {
      unsubscribe();
      stopTradeRealtime();
    };
  }, [myId]);

  return null;
}

export default function ErpCrmApp() {
  const { Content } = Layout;
  const { isDark } = useTheme();

  // const { state: stateApp, appContextAction } = useAppContext();
  // // const { app } = appContextAction;
  // const { isNavMenuClose, currentApp } = stateApp;

  const { isMobile }: any = useResponsive();

  const dispatch: any = useDispatch();

  useLayoutEffect(() => {
    dispatch(settingsAction.list({ entity: 'setting' }));
  }, []);

  // const appSettings = useSelector(selectAppSettings);

  const { isSuccess: settingIsloaded }: any = useSelector(selectSettings);

  // useEffect(() => {
  //   const { loadDefaultLang } = storePersist.get('firstVisit');
  //   if (appSettings.idurar_app_language && !loadDefaultLang) {
  //     window.localStorage.setItem('firstVisit', JSON.stringify({ loadDefaultLang: true }));
  //   }
  // }, [appSettings]);

  if (settingIsloaded)
    return (
      <Layout hasSider>
        <RealtimeBridge />
        <Navigation />

        {isMobile ? (
          <Layout style={{ marginLeft: 0 }}>
            <HeaderContent />
            <Content
              style={{
                margin: '40px auto 30px',
                overflow: 'initial',
                width: '100%',
                padding: '0 25px',
                maxWidth: 'none',
              }}
            >
              <Suspense fallback={<PageLoader />}>
                <AppRouter />
              </Suspense>
            </Content>
          </Layout>
        ) : (
          <Layout
            style={{
              minWidth: 0,
              minHeight: '100vh',
              background: isDark ? '#0f172a' : '#f4f7f9',
            }}
          >
            <HeaderContent />
            <Content
              style={{
                margin: '12px auto 24px',
                overflow: 'initial',
                width: '100%',
                padding: '0 24px',
                maxWidth: 1600,
              }}
            >
              <Suspense fallback={<PageLoader />}>
                <AppRouter />
              </Suspense>
            </Content>
          </Layout>
        )}
      </Layout>
    );
  else return <PageLoader />;
}
