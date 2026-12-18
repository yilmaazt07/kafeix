import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowUpRight, QrCode, ReceiptText, TrendingUp, UtensilsCrossed } from 'lucide-react';
import {
  formatDateTime,
  formatMoney,
  ORDER_LABELS,
  type OrderSummary,
} from '@kafeix/shared';
import { Badge, Card, EmptyState, PageHeader, Spinner } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useBranch } from '../lib/branch';

interface TableRow {
  id: string;
  code: string;
  isActive: boolean;
}

const openStatuses = ['new', 'confirmed', 'preparing', 'ready'];

function statusTone(status: OrderSummary['status']) {
  if (status === 'cancelled') return 'danger' as const;
  if (status === 'completed') return 'success' as const;
  if (status === 'ready') return 'accent' as const;
  return 'warning' as const;
}

export function DashboardPage() {
  const { user } = useAuth();
  const { branchId, branchName } = useBranch();
  const branchParam = branchId ? `&branchId=${branchId}` : '';
  const orders = useQuery({
    queryKey: ['orders', 'dashboard', branchId],
    queryFn: () => api<OrderSummary[]>(`/orders?limit=200${branchParam}`),
  });
  const tables = useQuery({
    queryKey: ['tables', branchId],
    queryFn: () => api<TableRow[]>(`/tables${branchId ? `?branchId=${branchId}` : ''}`),
  });

  if (orders.isLoading || tables.isLoading) return <Spinner label="Özet yükleniyor" />;
  if (orders.isError) {
    return <EmptyState title="Özet yüklenemedi" description={errorMessage(orders.error)} />;
  }

  const allOrders = orders.data ?? [];
  const todayKey = new Date().toLocaleDateString('tr-TR', { timeZone: user?.timezone ?? 'Europe/Istanbul' });
  const todayOrders = allOrders.filter(
    (order) =>
      new Date(order.createdAt).toLocaleDateString('tr-TR', {
        timeZone: user?.timezone ?? 'Europe/Istanbul',
      }) === todayKey,
  );
  const revenue = todayOrders
    .filter((order) => order.status !== 'cancelled')
    .reduce((sum, order) => sum + order.totalCents, 0);
  const openOrders = todayOrders.filter((order) => openStatuses.includes(order.status));
  const occupied = new Set(openOrders.map((order) => order.tableCode).filter(Boolean)).size;
  const totalTables = (tables.data ?? []).filter((table) => table.isActive).length;

  const stats = [
    { label: 'Bugünkü sipariş', value: String(todayOrders.length), icon: ReceiptText },
    { label: 'Bugünkü ciro', value: formatMoney(revenue, user?.currency), icon: TrendingUp },
    { label: 'Açık sipariş', value: String(openOrders.length), icon: UtensilsCrossed },
    { label: 'Dolu masa', value: `${occupied} / ${totalTables}`, icon: QrCode },
  ];

  return (
    <div>
      <PageHeader
        title="Genel bakış"
        description={`${user?.businessName ?? ''}${branchName ? ` · ${branchName}` : ''} · bugünün özeti`}
        action={
          <Link to="/qr-menu" data-tour="qr-cta" className="inline-flex h-10 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-on-accent hover:opacity-90">
            QR menüyü aç <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-tour="stats">
        {stats.map((stat) => (
          <Card key={stat.label} className="p-4">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs text-muted">{stat.label}</p>
              <stat.icon className="h-4 w-4 text-muted" aria-hidden="true" />
            </div>
            <p className="mt-3 text-xl font-semibold tabular-nums tracking-tight text-text">{stat.value}</p>
          </Card>
        ))}
      </div>

      <div className="mt-6">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold">Son siparişler</h2>
          <Link to="/orders" className="text-sm text-accent hover:underline">
            Tümünü gör
          </Link>
        </div>
        {todayOrders.length === 0 ? (
          <EmptyState
            title="Bugün henüz sipariş yok"
            description="İlk siparişin QR menüden veya personel panelinden geldiğinde burada görünür."
            action={
              <Link to="/qr-menu" className="text-sm text-accent hover:underline">
                QR menüyü kontrol et
              </Link>
            }
          />
        ) : (
          <Card className="divide-y divide-line">
            {todayOrders.slice(0, 8).map((order) => (
              <div key={order.id} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-text">
                    #{order.number} · {order.tableCode ? `Masa ${order.tableCode}` : 'Masasız'}
                  </p>
                  <p className="text-xs text-muted">
                    {formatDateTime(order.createdAt, user?.timezone)} · {order.itemCount} ürün
                  </p>
                </div>
                <Badge tone={statusTone(order.status)}>{ORDER_LABELS[order.status]}</Badge>
                <p className="w-24 shrink-0 text-right text-sm font-medium tabular-nums text-text">
                  {formatMoney(order.totalCents, user?.currency)}
                </p>
              </div>
            ))}
          </Card>
        )}
      </div>
    </div>
  );
}
