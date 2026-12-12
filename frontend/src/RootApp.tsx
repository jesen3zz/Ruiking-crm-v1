import './style/app.css';

import { Suspense, lazy } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { Provider } from 'react-redux';
import store from '@/redux/store';
import PageLoader from '@/components/PageLoader';
import { ThemeProvider } from '@/context/themeContext';
import { BrandProvider } from '@/context/brandContext';

const IdurarOs = lazy(() => import('./apps/IdurarOs'));

export default function RoutApp() {
  return (
    <BrowserRouter>
      <ThemeProvider>
        <BrandProvider>
          <Provider store={store}>
            <Suspense fallback={<PageLoader />}>
              <IdurarOs />
            </Suspense>
          </Provider>
        </BrandProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
}
