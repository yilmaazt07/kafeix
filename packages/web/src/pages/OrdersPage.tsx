import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ALLOWED_STATUS_TRANSITIONS,
  formatDateTime,
  formatMoney,
  ORDER_LABELS,
  ORDER_STATUSES,
  type OrderDetail,
  type OrderStatus,
  type OrderSummary,
} from '@kafeix/shared';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorMessage,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Spinner,
} from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useBranch } from '../lib/branch';
import { useToast } from '../lib/toast';

function tone(status: OrderStatus) {
  if (status === 'cancelled') return 'danger' as const;
  if (status === 'completed') return 'success' as const;
  if (status === 'ready') return 'accent' as const;
  return 'warning' as const;
}

export function OrdersPage() {
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [detailId, setDetailId] = useState<string | null>(null);
  const { user } = useAuth();
  const { branchId } = useBranch();
  const { success, error: toastError } = useToast();
  const queryClient = useQueryClient();

  const params = new URLSearchParams({ limit: '200' });
  if (branchId) params.set('branchId', branchId);
  if (status) params.set('status', status);
  if (from) params.set('from', from);
  if (to) params.set('to', to);

  const orders = useQuery({ queryKey: ['orders', params.toString()], queryFn: () => api<OrderSummary[]>(`/orders?${params}`) });
  const detail = useQuery({
    queryKey: ['order', detailId],
    queryFn: () => api<OrderDetail>(`/orders/${detailId}`),
    enabled: Boolean(detailId),
  });

  const changeStatus = useMutation({
    mutationFn: (input: { id: string; status: OrderStatus }) =>
      api<OrderDetail>(`/orders/${input.id}/status`, { method: 'PATCH', body: { status: input.status } }),
    onSuccess: () => {
      success('Sipariş durumu güncellendi.');
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['order'] });
      queryClient.invalidateQueries({ queryKey: ['kitchen-orders'] });
    },
    onError: (cause) => toastError(errorMessage(cause)),
  });

  const update = (id: string, next: OrderStatus) => {
    if (next === 'cancelled' && !window.confirm('Bu sipariş iptal edilecek. Emin misin?')) return;
    changeStatus.mutate({ id, status: next });
  };

  const canManage = user?.role === 'owner' || user?.role === 'manager' || user?.role === 'staff';

  return (
    <div>
      <PageHeader title="Siparişler" description="Gelen siparişleri görüntüle ve durumlarını güncelle." />

      <Card className="mb-5 p-4" data-tour="order-filters">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Durum">
            <Select value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">Tümü</option>
              {ORDER_STATUSES.map((value) => (
                <option key={value} value={value}>{ORDER_LABELS[value]}</option>
              ))}
            </Select>
          </Field>
          <Field label="Başlangıç">
            <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
          </Field>
          <Field label="Bitiş">
            <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
          </Field>
        </div>
      </Card>

      {orders.isLoading ? (
        <Spinner />
      ) : orders.isError ? (
        <ErrorMessage>{errorMessage(orders.error)}</ErrorMessage>
      ) : (orders.data ?? []).length === 0 ? (
        <EmptyState title="Sipariş bulunamadı" description="Filtreleri değiştirmeyi dene veya yeni bir sipariş bekle." />
      ) : (
        <Card className="divide-y divide-line overflow-hidden">
          {orders.data?.map((order) => (
            <div key={order.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-text">#{order.number}</span>
                  <Badge tone={tone(order.status)}>{ORDER_LABELS[order.status]}</Badge>
                </div>
                <p className="mt-1 text-xs text-muted">
                  {formatDateTime(order.createdAt, user?.timezone)} · {order.tableCode ? `Masa ${order.tableCode}` : 'Masasız'} · {order.itemCount} ürün
                </p>
              </div>
              <p className="text-sm font-semibold tabular-nums text-text">{formatMoney(order.totalCents, user?.currency)}</p>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="secondary" onClick={() => setDetailId(order.id)}>Detay</Button>
                {canManage &&
                  (ALLOWED_STATUS_TRANSITIONS[order.status] ?? []).map((next) => (
                    <Button key={next} size="sm" variant={next === 'cancelled' ? 'danger' : 'secondary'} onClick={() => update(order.id, next)}>
                      {ORDER_LABELS[next]}
                    </Button>
                  ))}
              </div>
            </div>
          ))}
        </Card>
      )}

      <Modal
        open={Boolean(detailId)}
        onClose={() => setDetailId(null)}
        title={detail.data ? `Sipariş #${detail.data.number}` : 'Sipariş detayı'}
        wide
      >
        {detail.isLoading ? (
          <Spinner />
        ) : detail.data ? (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
              <Badge tone={tone(detail.data.status)}>{ORDER_LABELS[detail.data.status]}</Badge>
              <span>{formatDateTime(detail.data.createdAt, user?.timezone)}</span>
              {detail.data.tableCode && <span>· Masa {detail.data.tableCode}</span>}
              {detail.data.customerName && <span>· {detail.data.customerName}</span>}
            </div>
            <div className="divide-y divide-line rounded-lg border border-line">
              {detail.data.items.map((item) => (
                <div key={item.id} className="flex items-start gap-3 px-3 py-2.5 text-sm">
                  <span className="w-6 shrink-0 text-muted">{item.quantity}×</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-text">{item.productName}</p>
                    <p className="text-xs text-muted">
                      {[item.variantName, ...item.addons.map((addon) => addon.name), item.note].filter(Boolean).join(' · ') || '—'}
                    </p>
                  </div>
                  <span className="shrink-0 text-text">{formatMoney(item.lineTotalCents, user?.currency)}</span>
                </div>
              ))}
            </div>
            {detail.data.note && <p className="text-sm text-muted">Not: {detail.data.note}</p>}
            <div className="flex justify-between border-t border-line pt-3 text-sm font-semibold">
              <span>Toplam</span>
              <span>{formatMoney(detail.data.totalCents, user?.currency)}</span>
            </div>
          </div>
        ) : (
          <ErrorMessage>{errorMessage(detail.error)}</ErrorMessage>
        )}
      </Modal>
    </div>
  );
}
