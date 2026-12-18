import { lazy, Suspense } from 'react';
import { Route, Routes, BrowserRouter, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './lib/auth';
import { ToastProvider } from './lib/toast';

const ProtectedLayout = lazy(() =>
  import('./components/ProtectedLayout').then((module) => ({ default: module.ProtectedLayout })),
);
const LoginPage = lazy(() => import('./pages/LoginPage').then((module) => ({ default: module.LoginPage })));
const SetupPage = lazy(() => import('./pages/SetupPage').then((module) => ({ default: module.SetupPage })));
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((module) => ({ default: module.DashboardPage })),
);
const OrdersPage = lazy(() => import('./pages/OrdersPage').then((module) => ({ default: module.OrdersPage })));
const CashierPage = lazy(() => import('./pages/CashierPage').then((module) => ({ default: module.CashierPage })));
const KitchenPage = lazy(() => import('./pages/KitchenPage').then((module) => ({ default: module.KitchenPage })));
const TablesPage = lazy(() => import('./pages/TablesPage').then((module) => ({ default: module.TablesPage })));
const QrMenuPage = lazy(() => import('./pages/QrMenuPage').then((module) => ({ default: module.QrMenuPage })));
const CategoriesPage = lazy(() =>
  import('./pages/CategoriesPage').then((module) => ({ default: module.CategoriesPage })),
);
const ProductsPage = lazy(() =>
  import('./pages/ProductsPage').then((module) => ({ default: module.ProductsPage })),
);
const BranchesPage = lazy(() =>
  import('./pages/BranchesPage').then((module) => ({ default: module.BranchesPage })),
);
const StaffPage = lazy(() => import('./pages/StaffPage').then((module) => ({ default: module.StaffPage })));
const ReportsPage = lazy(() => import('./pages/ReportsPage').then((module) => ({ default: module.ReportsPage })));
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((module) => ({ default: module.SettingsPage })),
);
const CustomerMenuPage = lazy(() =>
  import('./pages/CustomerMenuPage').then((module) => ({ default: module.CustomerMenuPage })),
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 30_000,
    },
  },
});

function PageLoader() {
  return (
    <div
      className="flex min-h-screen items-center justify-center bg-ink"
      role="status"
      aria-live="polite"
    >
      <span className="flex items-center gap-3 text-sm text-muted">
        <span
          className="h-4 w-4 animate-spin rounded-full border-2 border-line border-t-accent motion-reduce:animate-none"
          aria-hidden="true"
        />
        Yükleniyor
      </span>
    </div>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ToastProvider>
          <AuthProvider>
            <Suspense fallback={<PageLoader />}>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/m/:token" element={<CustomerMenuPage />} />
                <Route element={<ProtectedLayout />}>
                  <Route path="/setup" element={<SetupPage />} />
                  <Route index element={<DashboardPage />} />
                  <Route path="/orders" element={<OrdersPage />} />
                  <Route path="/cashier" element={<CashierPage />} />
                  <Route path="/kitchen" element={<KitchenPage />} />
                  <Route path="/tables" element={<TablesPage />} />
                  <Route path="/qr-menu" element={<QrMenuPage />} />
                  <Route path="/categories" element={<CategoriesPage />} />
                  <Route path="/products" element={<ProductsPage />} />
                  <Route path="/branches" element={<BranchesPage />} />
                  <Route path="/staff" element={<StaffPage />} />
                  <Route path="/reports" element={<ReportsPage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                </Route>
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </AuthProvider>
        </ToastProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
