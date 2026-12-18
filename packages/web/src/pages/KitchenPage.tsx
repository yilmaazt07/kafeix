import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatMoney, ORDER_LABELS, type OrderDetail } from '@kafeix/shared';
import { Button, Card, EmptyState, ErrorMessage, PageHeader, Spinner } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useBranch } from '../lib/branch';
import { useToast } from '../lib/toast';

type KitchenOrder = OrderDetail & { elapsedMinutes: number };

export function KitchenPage() {
  const { user } = useAuth();
  const { branchId } = useBranch();
  const { success, error: toastError } = useToast();
  const queryClient = useQueryClient();
  const orders = useQuery({
    queryKey: ['kitchen-orders', branchId],
    queryFn: () => api<KitchenOrder[]>(`/kitchen/orders${branchId ? `?branchId=${branchId}` : ''}`),
    // SSE canlı akar; bağlantı koparsa yedek yenileme devreye girer.
    refetchInterval: 60_000,
  });

  useEffect(() => {
    const source = new EventSource('/api/v1/kitchen/events');
    source.onmessage = () => {
      queryClient.invalidateQueries({ queryKey: ['kitchen-orders'] });
    };
    return () => source.close();
  }, [queryClient]);

  const advance = useMutation({
    mutationFn: (input: { id: string; status: 'preparing' | 'ready' }) =>
      api(`/kitchen/orders/${input.id}/status`, { method: 'PATCH', body: { status: input.status } }),
    onSuccess: () => {
      success('Sipariş durumu güncellendi.');
      queryClient.invalidateQueries({ queryKey: ['kitchen-orders'] });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
    },
    onError: (cause) => toastError(errorMessage(cause)),
  });

  return (
    <div>
      <PageHeader title="Mutfak / Bar" description="Yeni siparişler anında görünür; bağlantı koparsa dakikada bir yenilenir." />

      {orders.isLoading ? (
        <Spinner />
      ) : orders.isError ? (
        <ErrorMessage>{errorMessage(orders.error)}</ErrorMessage>
      ) : (orders.data ?? []).length === 0 ? (
        <EmptyState title="Bekleyen sipariş yok" description="Yeni siparişler burada otomatik görünür." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {orders.data?.map((order) => (
            <Card key={order.id} className="flex flex-col overflow-hidden">
              <div className="flex items-center justify-between border-b border-line px-4 py-3">
                <div>
                  <p className="font-semibold text-text">#{order.number}</p>
                  <p className="text-xs text-muted">
                    {order.tableCode ? `Masa ${order.tableCode}` : 'Masasız'} · {ORDER_LABELS[order.status]}
                  </p>
                </div>
                <span
                  className={`rounded-md border px-2 py-1 text-xs ${order.elapsedMinutes >= 15 ? 'border-danger/40 text-danger' : 'border-line text-muted'}`}
                >
                  {order.elapsedMinutes} dk
                </span>
              </div>
              <div className="flex-1 divide-y divide-line px-4">
                {order.items.map((item) => (
                  <div key={item.id} className="flex items-start gap-3 py-2.5">
                    <span className="w-6 shrink-0 font-semibold tabular-nums text-text">{item.quantity}×</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-text">{item.productName}</p>
                      {item.variantName && <p className="text-xs text-muted">{item.variantName}</p>}
                      {item.addons.length > 0 && (
                        <p className="text-xs text-muted">+ {item.addons.map((addon) => addon.name).join(', ')}</p>
                      )}
                      {item.note && <p className="mt-0.5 text-xs text-warning">{item.note}</p>}
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-line px-4 py-3">
                <span className="text-xs text-muted">{formatMoney(order.totalCents, user?.currency)}</span>
                <div className="flex gap-2">
                  {order.status === 'confirmed' && (
                    <Button size="sm" variant="secondary" loading={advance.isPending} onClick={() => advance.mutate({ id: order.id, status: 'preparing' })}>
                      Hazırlanıyor
                    </Button>
                  )}
                  {order.status === 'preparing' && (
                    <Button size="sm" loading={advance.isPending} onClick={() => advance.mutate({ id: order.id, status: 'ready' })}>
                      Hazır
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
