import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ALLOWED_STATUS_TRANSITIONS,
  formatMoney,
  formatTime,
  ORDER_LABELS,
  PAYMENT_LABELS,
  PAYMENT_METHODS,
  type OrderDetail,
  type OrderStatus,
  type OrderSummary,
  type PaymentMethod,
  type ProductAvailability,
} from '@kafeix/shared';
import {
  Banknote,
  Check,
  CreditCard,
  Minus,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  Wallet,
} from 'lucide-react';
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

interface Category {
  id: string;
  name: string;
  branchId: string | null;
  isActive: boolean;
}
interface TableRow {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
}
interface Addon {
  id: string;
  name: string;
  priceDeltaCents: number;
  isAvailable: boolean;
}
interface AddonGroup {
  id: string;
  name: string;
  isRequired: boolean;
  maxSelections: number;
  addons: Addon[];
}
interface Variant {
  id: string;
  name: string;
  priceDeltaCents: number;
  isAvailable: boolean;
}
interface Product {
  id: string;
  categoryId: string;
  categoryName: string;
  name: string;
  priceCents: number;
  availability: ProductAvailability;
  variants: Variant[];
  addonGroups: AddonGroup[];
}
interface CartLine {
  key: string;
  product: Product;
  variantName: string | null;
  addons: Array<{ name: string; priceDeltaCents: number }>;
  note: string;
  quantity: number;
}

function statusTone(status: OrderStatus) {
  if (status === 'cancelled') return 'danger' as const;
  if (status === 'completed') return 'success' as const;
  if (status === 'ready') return 'accent' as const;
  return 'warning' as const;
}

function lineUnitPrice(line: Pick<CartLine, 'product' | 'variantName' | 'addons'>): number {
  const variantExtra = line.variantName
    ? (line.product.variants.find((variant) => variant.name === line.variantName)?.priceDeltaCents ?? 0)
    : 0;
  const addonExtra = line.addons.reduce((sum, addon) => sum + addon.priceDeltaCents, 0);
  return line.product.priceCents + variantExtra + addonExtra;
}

export function CashierPage() {
  const { user } = useAuth();
  const { branchId } = useBranch();
  const { success, error: toastError } = useToast();
  const queryClient = useQueryClient();

  const [categoryId, setCategoryId] = useState('');
  const [search, setSearch] = useState('');
  const [tableId, setTableId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [orderNote, setOrderNote] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [selected, setSelected] = useState<Product | null>(null);
  const [variant, setVariant] = useState('');
  const [addonMap, setAddonMap] = useState<Record<string, string[]>>({});
  const [itemNote, setItemNote] = useState('');
  const [addonError, setAddonError] = useState('');
  const [detailId, setDetailId] = useState<string | null>(null);
  const [discountInput, setDiscountInput] = useState('');

  const categories = useQuery({ queryKey: ['categories'], queryFn: () => api<Category[]>('/categories') });
  const products = useQuery({ queryKey: ['products'], queryFn: () => api<Product[]>('/products') });
  const tables = useQuery({
    queryKey: ['tables', branchId],
    queryFn: () => api<TableRow[]>(`/tables${branchId ? `?branchId=${branchId}` : ''}`),
  });
  const orders = useQuery({
    queryKey: ['orders', 'cashier', branchId],
    queryFn: () => api<OrderSummary[]>(`/orders?limit=300${branchId ? `&branchId=${branchId}` : ''}`),
    refetchInterval: 30_000,
  });
  const detail = useQuery({
    queryKey: ['order', detailId],
    queryFn: () => api<OrderDetail>(`/orders/${detailId}`),
    enabled: Boolean(detailId),
  });

  const branchCategories = (categories.data ?? []).filter(
    (category) => category.isActive && (!branchId || !category.branchId || category.branchId === branchId),
  );
  const branchCategoryIds = new Set(branchCategories.map((category) => category.id));
  const menuProducts = (products.data ?? []).filter(
    (product) => product.availability !== 'hidden' && (!branchId || branchCategoryIds.has(product.categoryId)),
  );
  const searchText = search.trim().toLocaleLowerCase('tr-TR');
  const filteredProducts = menuProducts.filter(
    (product) =>
      (!categoryId || product.categoryId === categoryId) &&
      (!searchText || product.name.toLocaleLowerCase('tr-TR').includes(searchText)),
  );
  const activeTables = (tables.data ?? []).filter((table) => table.isActive);
  const openOrders = (orders.data ?? []).filter(
    (order) => order.status !== 'completed' && order.status !== 'cancelled',
  );

  const cartTotal = useMemo(
    () => cart.reduce((sum, line) => sum + lineUnitPrice(line) * line.quantity, 0),
    [cart],
  );

  const canDiscount = user?.role === 'owner' || user?.role === 'manager';
  const nextStatuses = detail.data
    ? ALLOWED_STATUS_TRANSITIONS[detail.data.status].filter((next) => {
        if (next === 'cancelled') return canDiscount;
        if (user?.role === 'staff') return ['confirmed', 'served', 'completed'].includes(next);
        return true;
      })
    : [];

  const addItem = (
    product: Product,
    variantName: string | null,
    addons: Array<{ name: string; priceDeltaCents: number }>,
    note: string,
  ) => {
    const key = `${product.id}|${variantName ?? ''}|${addons.map((addon) => addon.name).sort().join(',')}|${note}`;
    setCart((current) => {
      const existing = current.find((line) => line.key === key);
      if (existing) {
        return current.map((line) =>
          line.key === key ? { ...line, quantity: line.quantity + 1 } : line,
        );
      }
      return [...current, { key, product, variantName, addons, note, quantity: 1 }];
    });
  };

  const openProduct = (product: Product) => {
    if (product.availability !== 'available') return;
    if (product.variants.length === 0 && product.addonGroups.length === 0) {
      addItem(product, null, [], '');
      return;
    }
    setSelected(product);
    setVariant('');
    setAddonMap({});
    setItemNote('');
    setAddonError('');
  };

  const toggleAddon = (groupId: string, name: string, maxSelections: number) => {
    const chosen = addonMap[groupId] ?? [];
    if (chosen.includes(name)) {
      setAddonMap({ ...addonMap, [groupId]: chosen.filter((entry) => entry !== name) });
      setAddonError('');
      return;
    }
    if (chosen.length >= maxSelections) {
      setAddonError(`Bu gruba en fazla ${maxSelections} ek malzeme seçebilirsin.`);
      return;
    }
    setAddonMap({ ...addonMap, [groupId]: [...chosen, name] });
    setAddonError('');
  };

  const confirmSelection = () => {
    if (!selected) return;
    for (const group of selected.addonGroups) {
      const available = group.addons.filter((addon) => addon.isAvailable);
      if (group.isRequired && available.length > 0 && (addonMap[group.id] ?? []).length === 0) {
        setAddonError(`"${group.name}" seçeneğinden bir tane seç.`);
        return;
      }
    }
    const addons = selected.addonGroups.flatMap((group) =>
      (addonMap[group.id] ?? []).map((name) => ({
        name,
        priceDeltaCents: group.addons.find((addon) => addon.name === name)?.priceDeltaCents ?? 0,
      })),
    );
    addItem(selected, variant || null, addons, itemNote.trim());
    setSelected(null);
  };

  const changeQuantity = (key: string, delta: number) => {
    setCart((current) =>
      current
        .map((line) => (line.key === key ? { ...line, quantity: line.quantity + delta } : line))
        .filter((line) => line.quantity > 0),
    );
  };

  const submit = useMutation({
    mutationFn: () =>
      api<OrderDetail>('/orders', {
        method: 'POST',
        body: {
          tableId: tableId || null,
          customerName: customerName.trim() || null,
          note: orderNote.trim() || null,
          items: cart.map((line) => ({
            productId: line.product.id,
            quantity: line.quantity,
            variantName: line.variantName,
            addons: line.addons.map((addon) => ({
              name: addon.name,
              priceDeltaCents: addon.priceDeltaCents,
            })),
            note: line.note || null,
          })),
        },
      }),
    onSuccess: (order) => {
      success(`Adisyon #${order.number} açıldı.`);
      setCart([]);
      setOrderNote('');
      setCustomerName('');
      setTableId('');
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['kitchen-orders'] });
    },
    onError: (cause) => toastError(errorMessage(cause)),
  });

  const changeStatus = useMutation({
    mutationFn: (input: { id: string; status: OrderStatus }) =>
      api<OrderDetail>(`/orders/${input.id}/status`, { method: 'PATCH', body: { status: input.status } }),
    onSuccess: (updated) => {
      success('Sipariş durumu güncellendi.');
      queryClient.setQueryData(['order', updated.id], updated);
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['kitchen-orders'] });
    },
    onError: (cause) => toastError(errorMessage(cause)),
  });

  const applyDiscount = useMutation({
    mutationFn: (input: { id: string; discountCents: number }) =>
      api<OrderDetail>(`/orders/${input.id}/discount`, {
        method: 'PATCH',
        body: { discountCents: input.discountCents },
      }),
    onSuccess: (updated) => {
      success(updated.discountCents > 0 ? 'İndirim uygulandı.' : 'İndirim kaldırıldı.');
      setDiscountInput('');
      queryClient.setQueryData(['order', updated.id], updated);
      queryClient.invalidateQueries({ queryKey: ['orders'] });
    },
    onError: (cause) => toastError(errorMessage(cause)),
  });

  const pay = useMutation({
    mutationFn: (input: { id: string; method: PaymentMethod }) =>
      api<OrderDetail>(`/orders/${input.id}/payment`, { method: 'POST', body: { method: input.method } }),
    onSuccess: (updated) => {
      success(`Ödeme alındı: ${PAYMENT_LABELS[updated.paymentMethod ?? 'other']}.`);
      queryClient.setQueryData(['order', updated.id], updated);
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['kitchen-orders'] });
      setDetailId(null);
    },
    onError: (cause) => toastError(errorMessage(cause)),
  });

  const submitDiscount = (id: string) => {
    const text = discountInput.trim();
    if (!text) return;
    let discountCents = 0;
    if (/^\d+([.,]\d{1,2})?$/.test(text)) {
      discountCents = Math.round(Number(text.replace(',', '.')) * 100);
    } else {
      toastError('Geçerli bir indirim tutarı gir. Örn. 25 veya 12,50');
      return;
    }
    applyDiscount.mutate({ id, discountCents });
  };

  return (
    <div>
      <PageHeader
        title="Kasiyer"
        description="Tezgahta sipariş al, açık adisyonları takip et ve ödemeyi kapat."
      />

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex flex-col gap-5">
          <Card className="p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-text">Açık adisyonlar</h2>
              <Badge tone="neutral">{openOrders.length}</Badge>
            </div>
            {orders.isLoading ? (
              <Spinner label="Adisyonlar yükleniyor" />
            ) : orders.isError ? (
              <ErrorMessage>{errorMessage(orders.error)}</ErrorMessage>
            ) : openOrders.length === 0 ? (
              <p className="mt-3 text-sm text-muted">
                Şu anda açık adisyon yok. Menüden yeni sipariş açtığında burada görünür.
              </p>
            ) : (
              <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {openOrders.map((order) => (
                  <button
                    key={order.id}
                    type="button"
                    onClick={() => {
                      setDetailId(order.id);
                      setDiscountInput('');
                    }}
                    className="rounded-lg border border-line bg-surface px-3 py-2.5 text-left transition-colors hover:bg-card-hover"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-text">#{order.number}</span>
                      <Badge tone={statusTone(order.status)}>{ORDER_LABELS[order.status]}</Badge>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-xs text-muted">
                      <span>{order.tableCode ? `Masa ${order.tableCode}` : 'Tezgah / paket'}</span>
                      <span className="tabular-nums">{formatTime(order.createdAt, user?.timezone)}</span>
                    </div>
                    <p className="mt-1 text-sm font-medium tabular-nums text-text">
                      {formatMoney(order.totalCents, user?.currency)}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-4">
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Ürün ara…"
                aria-label="Ürün ara"
                className="pl-9"
              />
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setCategoryId('')}
                className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                  categoryId === '' ? 'border-accent/40 bg-accent/10 text-accent' : 'border-line text-muted hover:text-text'
                }`}
              >
                Tümü
              </button>
              {branchCategories.map((category) => (
                <button
                  key={category.id}
                  type="button"
                  onClick={() => setCategoryId(category.id)}
                  className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                    categoryId === category.id ? 'border-accent/40 bg-accent/10 text-accent' : 'border-line text-muted hover:text-text'
                  }`}
                >
                  {category.name}
                </button>
              ))}
            </div>

            {products.isLoading || categories.isLoading ? (
              <Spinner label="Menü yükleniyor" />
            ) : products.isError ? (
              <ErrorMessage>{errorMessage(products.error)}</ErrorMessage>
            ) : filteredProducts.length === 0 ? (
              <EmptyState
                title="Ürün bulunamadı"
                description="Aramayı temizle veya farklı bir kategori seç."
              />
            ) : (
              <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {filteredProducts.map((product) => (
                  <button
                    key={product.id}
                    type="button"
                    disabled={product.availability !== 'available'}
                    onClick={() => openProduct(product)}
                    className="flex flex-col rounded-lg border border-line bg-surface p-3 text-left transition-colors hover:bg-card-hover disabled:cursor-not-allowed disabled:opacity-55"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-medium text-text">{product.name}</span>
                      {product.availability === 'sold_out' && <Badge tone="warning">Tükendi</Badge>}
                    </div>
                    <p className="mt-0.5 text-xs text-muted">{product.categoryName}</p>
                    <p className="mt-2 text-sm font-semibold tabular-nums text-accent">
                      {formatMoney(product.priceCents, user?.currency)}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </Card>
        </div>

        <Card className="flex flex-col overflow-hidden xl:sticky xl:top-20">
          <div className="border-b border-line px-4 py-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-text">Yeni adisyon</h2>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCart([])}
                  className="text-xs text-muted hover:text-danger"
                >
                  Temizle
                </button>
              )}
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
              <Select value={tableId} onChange={(event) => setTableId(event.target.value)} aria-label="Masa">
                <option value="">Masa seçmeden (tezgah)</option>
                {activeTables.map((table) => (
                  <option key={table.id} value={table.id}>
                    {table.name} ({table.code})
                  </option>
                ))}
              </Select>
              <Input
                value={customerName}
                onChange={(event) => setCustomerName(event.target.value)}
                placeholder="Müşteri adı (isteğe bağlı)"
                aria-label="Müşteri adı"
              />
            </div>
          </div>

          <div className="max-h-[45vh] flex-1 divide-y divide-line overflow-y-auto">
            {cart.length === 0 ? (
              <p className="px-4 py-10 text-center text-sm text-muted">
                Menüden ürün seçerek adisyona ekle.
              </p>
            ) : (
              cart.map((line) => (
                <div key={line.key} className="flex items-start gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-text">{line.product.name}</p>
                    <p className="truncate text-xs text-muted">
                      {[line.variantName, ...line.addons.map((addon) => addon.name), line.note]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </p>
                    <div className="mt-1.5 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => changeQuantity(line.key, -1)}
                        aria-label="Azalt"
                        className="rounded-md border border-line p-1 text-muted hover:text-text"
                      >
                        <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <span className="w-5 text-center text-sm tabular-nums">{line.quantity}</span>
                      <button
                        type="button"
                        onClick={() => changeQuantity(line.key, 1)}
                        aria-label="Artır"
                        className="rounded-md border border-line p-1 text-muted hover:text-text"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setCart((current) => current.filter((entry) => entry.key !== line.key))}
                        aria-label="Kaldır"
                        className="ml-1 text-muted hover:text-danger"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <span className="text-sm font-medium tabular-nums text-text">
                    {formatMoney(lineUnitPrice(line) * line.quantity, user?.currency)}
                  </span>
                </div>
              ))
            )}
          </div>

          <div className="border-t border-line px-4 py-3">
            <Field label="Adisyon notu">
              <Input
                value={orderNote}
                onChange={(event) => setOrderNote(event.target.value)}
                placeholder="Örn. terasta oturuyor"
              />
            </Field>
            <div className="mt-3 flex items-center justify-between text-sm">
              <span className="text-muted">Toplam</span>
              <span className="text-lg font-semibold tabular-nums text-text">
                {formatMoney(cartTotal, user?.currency)}
              </span>
            </div>
            <Button
              className="mt-3 w-full"
              loading={submit.isPending}
              disabled={cart.length === 0}
              onClick={() => submit.mutate()}
            >
              <ShoppingCart className="h-4 w-4" aria-hidden="true" /> Adisyonu aç
            </Button>
          </div>
        </Card>
      </div>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.name ?? 'Ürün'}
        footer={<Button onClick={confirmSelection}>Adisyona ekle</Button>}
      >
        {selected && (
          <div className="flex flex-col gap-4">
            <p className="text-lg font-semibold tabular-nums text-accent">
              {formatMoney(selected.priceCents, user?.currency)}
            </p>
            {selected.variants.length > 0 && (
              <div>
                <p className="mb-2 text-sm font-medium text-muted">Boyut / seçenek</p>
                <div className="flex flex-wrap gap-2">
                  {selected.variants.filter((entry) => entry.isAvailable).map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => setVariant(entry.name)}
                      className={`rounded-lg border px-3 py-2 text-sm ${
                        variant === entry.name ? 'border-accent bg-accent/10 text-accent' : 'border-line text-muted'
                      }`}
                    >
                      {entry.name}
                      {entry.priceDeltaCents ? ` +${formatMoney(entry.priceDeltaCents, user?.currency)}` : ''}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {selected.addonGroups.map((group) =>
              group.addons.filter((addon) => addon.isAvailable).length === 0 ? null : (
                <div key={group.id}>
                  <p className="mb-2 text-sm font-medium text-muted">
                    {group.name}
                    {group.isRequired && <span className="text-danger"> · zorunlu</span>}
                    {group.maxSelections > 1 && (
                      <span className="text-muted/70"> · en fazla {group.maxSelections}</span>
                    )}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {group.addons.filter((addon) => addon.isAvailable).map((addon) => {
                      const checked = (addonMap[group.id] ?? []).includes(addon.name);
                      return (
                        <button
                          key={addon.id}
                          type="button"
                          aria-pressed={checked}
                          onClick={() => toggleAddon(group.id, addon.name, group.maxSelections)}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm ${
                            checked ? 'border-accent bg-accent/10 text-accent' : 'border-line text-muted'
                          }`}
                        >
                          {checked && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                          {addon.name}
                          {addon.priceDeltaCents ? ` +${formatMoney(addon.priceDeltaCents, user?.currency)}` : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ),
            )}
            {addonError && <p className="text-xs text-danger">{addonError}</p>}
            <Field label="Ürün notu">
              <Input
                value={itemNote}
                onChange={(event) => setItemNote(event.target.value)}
                placeholder="Örn. sütsüz"
              />
            </Field>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(detailId)}
        onClose={() => setDetailId(null)}
        title={detail.data ? `Adisyon #${detail.data.number}` : 'Adisyon'}
        wide
      >
        {detail.isLoading ? (
          <Spinner />
        ) : detail.data ? (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
              <Badge tone={statusTone(detail.data.status)}>{ORDER_LABELS[detail.data.status]}</Badge>
              <span>{formatTime(detail.data.createdAt, user?.timezone)}</span>
              {detail.data.tableCode && <span>· Masa {detail.data.tableCode}</span>}
              {detail.data.customerName && <span>· {detail.data.customerName}</span>}
              {detail.data.paidAt && (
                <Badge tone="success">Ödendi · {PAYMENT_LABELS[detail.data.paymentMethod ?? 'other']}</Badge>
              )}
            </div>

            <div className="divide-y divide-line rounded-lg border border-line">
              {detail.data.items.map((item) => (
                <div key={item.id} className="flex items-start gap-3 px-3 py-2.5 text-sm">
                  <span className="w-6 shrink-0 text-muted">{item.quantity}×</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-text">{item.productName}</p>
                    <p className="text-xs text-muted">
                      {[item.variantName, ...item.addons.map((addon) => addon.name), item.note]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </p>
                  </div>
                  <span className="shrink-0 text-text">
                    {formatMoney(item.lineTotalCents, user?.currency)}
                  </span>
                </div>
              ))}
            </div>

            {detail.data.note && <p className="text-sm text-muted">Not: {detail.data.note}</p>}

            <div className="flex flex-col gap-1 border-t border-line pt-3 text-sm">
              <div className="flex justify-between text-muted">
                <span>Ara toplam</span>
                <span>{formatMoney(detail.data.subtotalCents, user?.currency)}</span>
              </div>
              {detail.data.discountCents > 0 && (
                <div className="flex justify-between text-success">
                  <span>İndirim</span>
                  <span>-{formatMoney(detail.data.discountCents, user?.currency)}</span>
                </div>
              )}
              <div className="flex justify-between font-semibold">
                <span>Toplam</span>
                <span>{formatMoney(detail.data.totalCents, user?.currency)}</span>
              </div>
            </div>

            {canDiscount && !detail.data.paidAt && detail.data.status !== 'cancelled' && (
              <form
                className="flex items-end gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (detailId) submitDiscount(detailId);
                }}
              >
                <div className="flex-1">
                  <Field label="İndirim (₺)">
                    <Input
                      inputMode="decimal"
                      placeholder={detail.data.discountCents > 0 ? formatMoney(detail.data.discountCents, user?.currency) : 'örn. 25'}
                      value={discountInput}
                      onChange={(event) => setDiscountInput(event.target.value)}
                    />
                  </Field>
                </div>
                <Button type="submit" variant="secondary" loading={applyDiscount.isPending}>Uygula</Button>
                {detail.data.discountCents > 0 && (
                  <Button
                    type="button"
                    variant="danger"
                    onClick={() => detailId && applyDiscount.mutate({ id: detailId, discountCents: 0 })}
                  >
                    Kaldır
                  </Button>
                )}
              </form>
            )}

            {!detail.data.paidAt && detail.data.status !== 'cancelled' && (
              <div className="rounded-lg border border-line bg-surface/50 p-3">
                <p className="text-sm font-medium text-text">Ödeme al</p>
                <p className="mt-0.5 text-xs text-muted">
                  Ödeme alındığında adisyon kapanır ve sipariş tamamlanır.
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {PAYMENT_METHODS.map((method) => (
                    <Button
                      key={method}
                      size="sm"
                      variant={method === 'cash' ? 'primary' : 'secondary'}
                      loading={pay.isPending}
                      onClick={() => detailId && pay.mutate({ id: detailId, method })}
                    >
                      {method === 'cash' ? (
                        <Banknote className="h-4 w-4" aria-hidden="true" />
                      ) : method === 'card' ? (
                        <CreditCard className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Wallet className="h-4 w-4" aria-hidden="true" />
                      )}
                      {PAYMENT_LABELS[method]}
                    </Button>
                  ))}
                </div>
              </div>
            )}

            {nextStatuses.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
                <span className="text-xs text-muted">Durum:</span>
                {nextStatuses.map((next) => (
                  <Button
                    key={next}
                    size="sm"
                    variant={next === 'cancelled' ? 'danger' : 'secondary'}
                    onClick={() => detailId && changeStatus.mutate({ id: detailId, status: next })}
                  >
                    {ORDER_LABELS[next]}
                  </Button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <ErrorMessage>{errorMessage(detail.error)}</ErrorMessage>
        )}
      </Modal>
    </div>
  );
}
