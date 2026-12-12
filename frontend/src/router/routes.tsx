import { lazy } from 'react';
import { Navigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { selectCurrentAdmin } from '@/redux/auth/selectors';

const Logout = lazy(() => import('@/pages/Logout'));
const NotFound = lazy(() => import('@/pages/NotFound'));

const Customer = lazy(() => import('@/pages/Customer'));
const Lead = lazy(() => import('@/pages/Lead'));
const Invoice = lazy(() => import('@/pages/Invoice'));
const InvoiceCreate = lazy(() => import('@/pages/Invoice/InvoiceCreate'));
const InvoiceRead = lazy(() => import('@/pages/Invoice/InvoiceRead'));
const InvoiceUpdate = lazy(() => import('@/pages/Invoice/InvoiceUpdate'));

const Product = lazy(() => import('@/pages/Product'));
const ProductCategory = lazy(() => import('@/pages/ProductCategory'));
const Supplier = lazy(() => import('@/pages/Supplier'));

const Quote = lazy(() => import('@/pages/Quote'));
const QuoteCreate = lazy(() => import('@/pages/Quote/QuoteCreate'));
const QuoteRead = lazy(() => import('@/pages/Quote/QuoteRead'));
const QuoteUpdate = lazy(() => import('@/pages/Quote/QuoteUpdate'));

const SalesOrder = lazy(() => import('@/pages/SalesOrder'));
const Fulfillment = lazy(() => import('@/pages/Fulfillment'));
const MyTodo = lazy(() => import('@/pages/Todo'));
const AuditLog = lazy(() => import('@/pages/AuditLog'));
const AdminManagement = lazy(() => import('@/pages/Admin'));
const Settings = lazy(() => import('@/pages/Settings/Settings'));
const Dashboard = lazy(() => import('@/pages/Dashboard'));
const Profile = lazy(() => import('@/pages/Profile'));

function RoleHome() {
  const admin: any = useSelector(selectCurrentAdmin);
  if (admin?.role === 'merchandiser') {
    return <Navigate to="/fulfillment" replace />;
  }
  return <Dashboard />;
}

function RoleGuard({
  roles,
  children,
}: {
  roles: string[];
  children: any;
}) {
  const admin: any = useSelector(selectCurrentAdmin);
  const role = admin?.role || 'owner';
  if (!roles.includes(role)) {
    return <Navigate to={role === 'merchandiser' ? '/fulfillment' : '/dashboard'} replace />;
  }
  return children;
}

const routes: Record<string, any> = {
  expense: [],
  default: [
    { path: '/login', element: <Navigate to="/" /> },
    { path: '/logout', element: <Logout /> },
    { path: '/', element: <RoleHome /> },
    {
      path: '/dashboard',
      element: (
        <RoleGuard roles={['owner', 'sales']}>
          <Dashboard />
        </RoleGuard>
      ),
    },
    {
      path: '/customer',
      element: (
        <RoleGuard roles={['owner', 'sales']}>
          <Customer />
        </RoleGuard>
      ),
    },
    {
      path: '/lead',
      element: (
        <RoleGuard roles={['owner', 'sales']}>
          <Lead />
        </RoleGuard>
      ),
    },
    { path: '/product', element: <Product /> },
    { path: '/productcategory', element: <ProductCategory /> },
    {
      path: '/supplier',
      element: (
        <RoleGuard roles={['owner', 'merchandiser']}>
          <Supplier />
        </RoleGuard>
      ),
    },
    {
      path: '/quote',
      element: (
        <RoleGuard roles={['owner', 'sales']}>
          <Quote />
        </RoleGuard>
      ),
    },
    {
      path: '/quote/create',
      element: (
        <RoleGuard roles={['owner', 'sales']}>
          <QuoteCreate />
        </RoleGuard>
      ),
    },
    {
      path: '/quote/read/:id',
      element: (
        <RoleGuard roles={['owner', 'sales']}>
          <QuoteRead />
        </RoleGuard>
      ),
    },
    {
      path: '/quote/update/:id',
      element: (
        <RoleGuard roles={['owner', 'sales']}>
          <QuoteUpdate />
        </RoleGuard>
      ),
    },
    {
      path: '/salesorder',
      element: (
        <RoleGuard roles={['owner', 'sales']}>
          <SalesOrder />
        </RoleGuard>
      ),
    },
    { path: '/fulfillment', element: <Fulfillment /> },
    { path: '/todo', element: <MyTodo /> },
    { path: '/auditlog', element: <AuditLog /> },
    { path: '/invoice', element: <Invoice /> },
    { path: '/invoice/create', element: <InvoiceCreate /> },
    { path: '/invoice/read/:id', element: <InvoiceRead /> },
    { path: '/invoice/update/:id', element: <InvoiceUpdate /> },
    {
      path: '/admin',
      element: (
        <RoleGuard roles={['owner']}>
          <AdminManagement />
        </RoleGuard>
      ),
    },
    {
      path: '/settings',
      element: (
        <RoleGuard roles={['owner']}>
          <Settings />
        </RoleGuard>
      ),
    },
    {
      path: '/settings/edit/:settingsKey',
      element: (
        <RoleGuard roles={['owner']}>
          <Settings />
        </RoleGuard>
      ),
    },
    { path: '/profile', element: <Profile /> },
    { path: '*', element: <NotFound /> },
  ],
};

export default routes;
