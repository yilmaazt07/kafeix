import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  formatMoney,
  ORDER_LABELS,
  type OrderStatus,
  type PublicMenu,
  type PublicMenuProduct,
} from '@kafeix/shared';
import { Check, CheckCircle2, Coffee, Minus, Plus, ShoppingBag, X } from 'lucide-react';
import { Badge, Button, Card, EmptyState, ErrorMessage, Modal, Spinner, Textarea } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useBrandTheme } from '../lib/theme';
import { useToast } from '../lib/toast';

interface CartItem {
  key: string;
  product: PublicMenuProduct;
  variantName: string | null;
  addonNames: string[];
  quantity: number;
  note: string;
}
interface CreatedOrder {
  id: string;
  number: number;
  status: OrderStatus;
}
interface OrderStatusResponse {
  id: string;
  number: number;
  status: OrderStatus;
  totalCents: number;
}

export function CustomerMenuPage() {
  const { token = '' } = useParams();
  const { success, error: toastError } = useToast();
  const menu = useQuery({ queryKey: ['public-menu', token], queryFn: () => api<PublicMenu>(`/public/menu/${token}`), retry: 1 });
  useBrandTheme(menu.data?.brandColor);
  const [selected, setSelected] = useState<PublicMenuProduct | null>(null);
  const [variant, setVariant] = useState('');
  const [addons, setAddons] = useState<Record<string, string[]>>({});
  const [addonError, setAddonError] = useState('');
  const [productNote, setProductNote] = useState('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [orderNote, setOrderNote] = useState('');
  const [orderId, setOrderId] = useState<string | null>(null);
  const idempotencyKey = useRef(crypto.randomUUID());
  const queryClient = useQueryClient();

  const status = useQuery({
    queryKey: ['public-order-status', token, orderId],
    queryFn: () => api<OrderStatusResponse>(`/public/orders/${token}/${orderId}`),
    enabled: Boolean(orderId),
    // SSE canlı akar; bağlantı koparsa yedek yenileme devreye girer.
    refetchInterval: 30_000,
  });

  useEffect(() => {
    if (!orderId) return;
    const source = new EventSource(`/api/v1/public/orders/${token}/${orderId}/events`);
    source.onmessage = () => {
      queryClient.invalidateQueries({ queryKey: ['public-order-status', token, orderId] });
    };
    return () => source.close();
  }, [orderId, token, queryClient]);

  const submit = useMutation({
    mutationFn: () =>
      api<CreatedOrder>(`/public/orders/${token}`, {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey.current },
        body: {
          customerName: customerName || null,
          note: orderNote || null,
          items: cart.map((item) => ({
            productId: item.product.id,
            quantity: item.quantity,
            variantName: item.variantName,
            addons: item.addonNames.map((name) => ({ name, priceDeltaCents: 0 })),
            note: item.note || null,
          })),
        },
      }),
    onSuccess: (order) => {
      success('Siparişin mutfağa iletildi.');
      setCart([]);
      setCartOpen(false);
      setOrderId(order.id);
    },
    onError: (cause) => {
      toastError(errorMessage(cause));
      idempotencyKey.current = crypto.randomUUID();
    },
  });

  const toggleAddon = (groupId: string, name: string, maxSelections: number) => {
    const chosen = addons[groupId] ?? [];
    if (chosen.includes(name)) {
      setAddons({ ...addons, [groupId]: chosen.filter((entry) => entry !== name) });
      setAddonError('');
      return;
    }
    if (chosen.length >= maxSelections) {
      setAddonError(`Bu gruba en fazla ${maxSelections} ek malzeme seçebilirsin.`);
      return;
    }
    setAddons({ ...addons, [groupId]: [...chosen, name] });
    setAddonError('');
  };

  const addToCart = () => {
    if (!selected) return;
    for (const group of selected.addonGroups) {
      if (group.isRequired && group.addons.length > 0 && (addons[group.id] ?? []).length === 0) {
        setAddonError(`"${group.name}" seçeneğinden bir tane seç.`);
        return;
      }
    }
    const addonNames = selected.addonGroups.flatMap((group) => addons[group.id] ?? []);
    const key = `${selected.id}|${variant}|${[...addonNames].sort().join(',')}`;
    setCart((current) => {
      const found = current.find((item) => item.key === key);
      if (found) {
        return current.map((item) => (item.key === key ? { ...item, quantity: item.quantity + 1, note: productNote || item.note } : item));
      }
      return [...current, { key, product: selected, variantName: variant || null, addonNames, quantity: 1, note: productNote }];
    });
    setSelected(null);
    setVariant('');
    setAddons({});
    setAddonError('');
    setProductNote('');
  };

  const changeQuantity = (key: string, delta: number) => {
    setCart((current) =>
      current
        .map((item) => (item.key === key ? { ...item, quantity: item.quantity + delta } : item))
        .filter((item) => item.quantity > 0),
    );
  };

  const totalCents = cart.reduce((sum, item) => {
    const variantExtra = item.variantName
      ? (item.product.variants.find((entry) => entry.name === item.variantName)?.priceDeltaCents ?? 0)
      : 0;
    const addonExtra = item.addonNames.reduce((extra, name) => {
      const addon = item.product.addonGroups
        .flatMap((group) => group.addons)
        .find((entry) => entry.name === name);
      return extra + (addon?.priceDeltaCents ?? 0);
    }, 0);
    return sum + (item.product.priceCents + variantExtra + addonExtra) * item.quantity;
  }, 0);

  if (menu.isLoading) return <div className="flex min-h-screen items-center justify-center"><Spinner label="Menü yükleniyor" /></div>;
  if (menu.isError) {
    return (
      <div className="mx-auto flex min-h-screen max-w-md items-center px-4">
        <EmptyState title="Menü açılamadı" description={errorMessage(menu.error)} />
      </div>
    );
  }

  const data = menu.data;

  return (
    <div className="min-h-screen bg-ink pb-28">
      <header className="sticky top-0 z-20 border-b border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-on-accent">
            <Coffee className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-text">{data?.businessName}</p>
            <p className="text-xs text-muted">Masa {data?.tableCode}</p>
          </div>
          {data && !data.orderAccepting && <Badge tone="warning">Sipariş kapalı</Badge>}
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 py-5">
        {orderId && status.data && (
          <Card className="mb-6 border-success/30 p-5 text-center">
            <CheckCircle2 className="mx-auto h-9 w-9 text-success" aria-hidden="true" />
            <h2 className="mt-3 text-lg font-semibold">Siparişin alındı</h2>
            <p className="mt-1 text-sm text-muted">#{status.data.number} · {ORDER_LABELS[status.data.status]}</p>
            <p className="mt-1 text-xs text-muted">Durum anlık güncellenir.</p>
            <Button variant="secondary" size="sm" className="mt-4" onClick={() => setOrderId(null)}>Yeni sipariş ver</Button>
          </Card>
        )}

        {(data?.categories ?? []).length === 0 ? (
          <EmptyState title="Menü henüz boş" description="Bu işletme ürünlerini eklemedi. Daha sonra tekrar dene." />
        ) : data?.categories.map((category) => (
          <section key={category.id} className="mb-7">
            <h2 className="mb-3 text-base font-semibold tracking-tight text-text">{category.name}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {category.products.map((product) => (
                <button
                  type="button"
                  key={product.id}
                  disabled={product.availability !== 'available' || !data.orderAccepting}
                  onClick={() => { setSelected(product); setVariant(''); setAddons({}); setAddonError(''); setProductNote(''); }}
                  className="flex gap-3 rounded-card border border-line bg-card p-3 text-left transition-colors hover:bg-card-hover disabled:opacity-55"
                >
                  <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-surface">
                    {product.imageUrl ? (
                      <img src={product.imageUrl} alt={product.name} loading="lazy" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-muted"><Coffee className="h-6 w-6" aria-hidden="true" /></div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-text">{product.name}</p>
                    {product.description && <p className="mt-0.5 line-clamp-2 text-xs text-muted">{product.description}</p>}
                    <div className="mt-1.5 flex items-center gap-2">
                      <span className="text-sm font-semibold tabular-nums text-accent">{formatMoney(product.priceCents, data.currency)}</span>
                      {product.availability === 'sold_out' && <Badge tone="danger">Tükendi</Badge>}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        ))}
      </main>

      {cart.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur">
          <div className="mx-auto flex max-w-2xl items-center gap-3">
            <span className="text-xs text-muted">{cart.reduce((sum, item) => sum + item.quantity, 0)} ürün</span>
            <Button className="ml-auto" onClick={() => setCartOpen(true)}>
              <ShoppingBag className="h-4 w-4" aria-hidden="true" /> Sepet · {formatMoney(totalCents, data?.currency)}
            </Button>
          </div>
        </div>
      )}

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.name ?? 'Ürün'}
        footer={<Button onClick={addToCart}>Sepete ekle</Button>}
      >
        {selected && (
          <div className="flex flex-col gap-4">
            {selected.description && <p className="text-sm text-muted">{selected.description}</p>}
            <p className="text-lg font-semibold tabular-nums text-accent">{formatMoney(selected.priceCents, data?.currency)}</p>
            {selected.allergens && <p className="text-xs text-warning">Alerjenler: {selected.allergens}</p>}
            {selected.variants.length > 0 && (
              <div>
                <p className="mb-2 text-sm font-medium text-muted">Boyut / seçenek</p>
                <div className="flex flex-wrap gap-2">
                  {selected.variants.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => setVariant(entry.name)}
                      className={`rounded-lg border px-3 py-2 text-sm ${variant === entry.name ? 'border-accent bg-accent/10 text-accent' : 'border-line text-muted'}`}
                    >
                      {entry.name}{entry.priceDeltaCents ? ` +${formatMoney(entry.priceDeltaCents, data?.currency)}` : ''}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {selected.addonGroups.map((group) => (
              group.addons.length > 0 && (
                <div key={group.id}>
                  <p className="mb-2 text-sm font-medium text-muted">
                    {group.name}
                    {group.isRequired && <span className="text-danger"> · zorunlu</span>}
                    {group.maxSelections > 1 && <span className="text-muted/70"> · en fazla {group.maxSelections}</span>}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {group.addons.map((addon) => {
                      const checked = (addons[group.id] ?? []).includes(addon.name);
                      return (
                        <button
                          key={addon.id}
                          type="button"
                          aria-pressed={checked}
                          onClick={() => toggleAddon(group.id, addon.name, group.maxSelections)}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm ${checked ? 'border-accent bg-accent/10 text-accent' : 'border-line text-muted'}`}
                        >
                          {checked && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                          {addon.name}{addon.priceDeltaCents ? ` +${formatMoney(addon.priceDeltaCents, data?.currency)}` : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )
            ))}
            {addonError && <p className="text-xs text-danger">{addonError}</p>}
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-medium text-muted">Not (isteğe bağlı)</span>
              <Textarea value={productNote} onChange={(event) => setProductNote(event.target.value)} placeholder="Örn. şekersiz" />
            </label>
          </div>
        )}
      </Modal>

      <Modal
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        title="Sepet"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCartOpen(false)}>Kapat</Button>
            <Button loading={submit.isPending} onClick={() => submit.mutate()}>Siparişi gönder</Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="divide-y divide-line rounded-lg border border-line">
            {cart.map((item) => (
              <div key={item.key} className="flex items-center gap-3 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-text">{item.product.name}</p>
                  <p className="truncate text-xs text-muted">{[item.variantName, ...item.addonNames, item.note].filter(Boolean).join(' · ') || '—'}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => changeQuantity(item.key, -1)} aria-label="Azalt" className="rounded-md border border-line p-1 text-muted hover:text-text"><Minus className="h-3.5 w-3.5" /></button>
                  <span className="w-4 text-center text-sm">{item.quantity}</span>
                  <button type="button" onClick={() => changeQuantity(item.key, 1)} aria-label="Artır" className="rounded-md border border-line p-1 text-muted hover:text-text"><Plus className="h-3.5 w-3.5" /></button>
                </div>
                <button type="button" onClick={() => setCart((current) => current.filter((entry) => entry.key !== item.key))} aria-label="Kaldır" className="text-muted hover:text-danger"><X className="h-4 w-4" /></button>
              </div>
            ))}
          </div>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-muted">Adın (isteğe bağlı)</span>
            <input value={customerName} onChange={(event) => setCustomerName(event.target.value)} className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm" />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-muted">Sipariş notu</span>
            <Textarea value={orderNote} onChange={(event) => setOrderNote(event.target.value)} placeholder="Masaya not bırak..." />
          </label>
          <div className="flex justify-between border-t border-line pt-3 text-sm font-semibold">
            <span>Toplam</span><span>{formatMoney(totalCents, data?.currency)}</span>
          </div>
        </div>
      </Modal>
    </div>
  );
}
