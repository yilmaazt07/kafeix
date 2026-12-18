import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatMoney, PRODUCT_AVAILABILITY, type ProductAvailability } from '@kafeix/shared';
import { ImagePlus, Pencil, Plus, Trash2 } from 'lucide-react';
import { Badge, Button, Card, EmptyState, ErrorMessage, Field, Input, Modal, PageHeader, Select, Spinner, Textarea } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useBranch } from '../lib/branch';
import { useToast } from '../lib/toast';

interface Variant {
  id?: string;
  name: string;
  priceDelta: string;
  isAvailable: boolean;
}
interface AddonForm {
  id?: string;
  name: string;
  priceDelta: string;
  isAvailable: boolean;
}
interface AddonGroupForm {
  id?: string;
  name: string;
  isRequired: boolean;
  maxSelections: string;
  addons: AddonForm[];
}
interface Product {
  id: string;
  categoryId: string;
  categoryName: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  priceCents: number;
  availability: ProductAvailability;
  allergens: string | null;
  sortOrder: number;
  variants: Array<{ id: string; name: string; priceDeltaCents: number; isAvailable: boolean }>;
  addonGroups: Array<{
    id: string;
    name: string;
    isRequired: boolean;
    maxSelections: number;
    addons: Array<{ id: string; name: string; priceDeltaCents: number; isAvailable: boolean }>;
  }>;
}
type Form = {
  id?: string;
  categoryId: string;
  name: string;
  description: string;
  imageUrl: string;
  price: string;
  availability: ProductAvailability;
  allergens: string;
  sortOrder: string;
  variants: Variant[];
  addonGroups: AddonGroupForm[];
};
const blank: Form = {
  categoryId: '', name: '', description: '', imageUrl: '', price: '', availability: 'available',
  allergens: '', sortOrder: '0', variants: [], addonGroups: [],
};
const moneyInput = (cents: number) => (cents / 100).toFixed(2).replace('.', ',');

export function ProductsPage() {
  const [categoryFilter, setCategoryFilter] = useState('');
  const [editing, setEditing] = useState<Form | null>(null);
  const [uploading, setUploading] = useState(false);
  const { user } = useAuth();
  const { branchId } = useBranch();
  const { success, error: toastError } = useToast();
  const queryClient = useQueryClient();
  const products = useQuery({ queryKey: ['products'], queryFn: () => api<Product[]>('/products') });
  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: () => api<Array<{ id: string; name: string; branchId: string | null }>>('/categories'),
  });

  // Seçili şubede geçerli kategoriler: şubeye özel olanlar + tüm şubelerde geçerli olanlar.
  const branchCategories = (categories.data ?? []).filter(
    (category) => !branchId || !category.branchId || category.branchId === branchId,
  );
  const branchCategoryIds = new Set(branchCategories.map((category) => category.id));
  const effectiveCategoryFilter = branchCategories.some((category) => category.id === categoryFilter)
    ? categoryFilter
    : '';

  const uploadImage = async (file: File) => {
    setUploading(true);
    try {
      const body = new FormData();
      body.append('image', file);
      const response = await fetch('/api/v1/uploads/image', {
        method: 'POST',
        body,
        credentials: 'same-origin',
      });
      const payload = (await response.json()) as {
        ok: boolean;
        data?: { url: string };
        error?: { message: string };
      };
      const url = payload.data?.url;
      if (!payload.ok || !url) throw new Error(payload.error?.message ?? 'Görsel yüklenemedi.');
      setEditing((current) => (current ? { ...current, imageUrl: url } : current));
      success('Görsel yüklendi.');
    } catch (cause) {
      toastError(errorMessage(cause));
    } finally {
      setUploading(false);
    }
  };

  const save = useMutation({
    mutationFn: (form: Form) =>
      api(form.id ? `/products/${form.id}` : '/products', {
        method: form.id ? 'PATCH' : 'POST',
        body: {
          categoryId: form.categoryId,
          name: form.name,
          description: form.description || null,
          imageUrl: form.imageUrl || null,
          price: form.price,
          availability: form.availability,
          allergens: form.allergens || null,
          sortOrder: Number(form.sortOrder) || 0,
          variants: form.variants.map((variant) => ({
            ...(variant.id ? { id: variant.id } : {}),
            name: variant.name,
            priceDelta: variant.priceDelta,
            isAvailable: variant.isAvailable,
          })),
          addonGroups: form.addonGroups.map((group) => ({
            ...(group.id ? { id: group.id } : {}),
            name: group.name,
            isRequired: group.isRequired,
            maxSelections: Number(group.maxSelections) || 1,
            addons: group.addons.map((addon) => ({
              ...(addon.id ? { id: addon.id } : {}),
              name: addon.name,
              priceDelta: addon.priceDelta,
              isAvailable: addon.isAvailable,
            })),
          })),
        },
      }),
    onSuccess: () => {
      success('Ürün kaydedildi.');
      setEditing(null);
      queryClient.invalidateQueries({ queryKey: ['products'] });
    },
    onError: (cause) => toastError(errorMessage(cause)),
  });

  const availability = useMutation({
    mutationFn: (input: { id: string; value: ProductAvailability }) =>
      api(`/products/${input.id}/availability`, { method: 'PATCH', body: { availability: input.value } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['products'] }),
    onError: (cause) => toastError(errorMessage(cause)),
  });

  const openEdit = (product: Product) => setEditing({
    id: product.id,
    categoryId: product.categoryId,
    name: product.name,
    description: product.description ?? '',
    imageUrl: product.imageUrl ?? '',
    price: moneyInput(product.priceCents),
    availability: product.availability,
    allergens: product.allergens ?? '',
    sortOrder: String(product.sortOrder),
    variants: product.variants.map((variant) => ({
      id: variant.id,
      name: variant.name,
      priceDelta: moneyInput(variant.priceDeltaCents),
      isAvailable: variant.isAvailable,
    })),
    addonGroups: product.addonGroups.map((group) => ({
      id: group.id,
      name: group.name,
      isRequired: group.isRequired,
      maxSelections: String(group.maxSelections),
      addons: group.addons.map((addon) => ({
        id: addon.id,
        name: addon.name,
        priceDelta: moneyInput(addon.priceDeltaCents),
        isAvailable: addon.isAvailable,
      })),
    })),
  });

  const updateGroup = (index: number, patch: Partial<AddonGroupForm>) => {
    if (!editing) return;
    const addonGroups = [...editing.addonGroups];
    addonGroups[index] = { ...addonGroups[index], ...patch };
    setEditing({ ...editing, addonGroups });
  };

  const updateAddon = (groupIndex: number, addonIndex: number, patch: Partial<AddonForm>) => {
    if (!editing) return;
    const addonGroups = [...editing.addonGroups];
    const addons = [...addonGroups[groupIndex].addons];
    addons[addonIndex] = { ...addons[addonIndex], ...patch };
    addonGroups[groupIndex] = { ...addonGroups[groupIndex], addons };
    setEditing({ ...editing, addonGroups });
  };

  const rows = (products.data ?? [])
    .filter((product) => !branchId || branchCategoryIds.has(product.categoryId))
    .filter((product) => !effectiveCategoryFilter || product.categoryId === effectiveCategoryFilter);

  return (
    <div>
      <PageHeader
        title="Ürünler"
        description="Menü ürünlerini, fiyatlarını ve varyantlarını yönet."
        action={
          <span data-tour="product-add">
            <Button onClick={() => setEditing({ ...blank, categoryId: branchCategories[0]?.id ?? '' })}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Ürün ekle
            </Button>
          </span>
        }
      />

      <div className="mb-4 max-w-xs">
        <Select value={effectiveCategoryFilter} onChange={(event) => setCategoryFilter(event.target.value)} aria-label="Kategori filtresi">
          <option value="">Tüm kategoriler</option>
          {branchCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
        </Select>
      </div>

      {products.isLoading ? (
        <Spinner />
      ) : products.isError ? (
        <ErrorMessage>{errorMessage(products.error)}</ErrorMessage>
      ) : rows.length === 0 ? (
        <EmptyState title="Ürün bulunamadı" description="Kategori filtresini değiştir veya yeni bir ürün ekle." />
      ) : (
        <Card className="divide-y divide-line overflow-hidden">
          {rows.map((product) => (
            <div key={product.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-text">{product.name}</span>
                  {product.availability === 'sold_out' && <Badge tone="warning">Tükendi</Badge>}
                  {product.availability === 'hidden' && <Badge tone="neutral">Gizli</Badge>}
                  {product.variants.length > 0 && <Badge tone="accent">{product.variants.length} varyant</Badge>}
                  {product.addonGroups.length > 0 && <Badge tone="neutral">{product.addonGroups.length} ek malzeme grubu</Badge>}
                </div>
                <p className="mt-0.5 text-xs text-muted">{product.categoryName}{product.allergens ? ` · ${product.allergens}` : ''}</p>
              </div>
              <span className="text-sm font-semibold text-text">{formatMoney(product.priceCents, user?.currency)}</span>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" onClick={() => openEdit(product)}><Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Düzenle</Button>
                <Select
                  aria-label={`${product.name} bulunabilirliği`}
                  value={product.availability}
                  onChange={(event) => availability.mutate({ id: product.id, value: event.target.value as ProductAvailability })}
                  className="h-8 w-28 shrink-0 py-0 text-xs"
                >
                  {PRODUCT_AVAILABILITY.map((value) => <option key={value} value={value}>{value === 'available' ? 'Mevcut' : value === 'sold_out' ? 'Tükendi' : 'Gizli'}</option>)}
                </Select>
              </div>
            </div>
          ))}
        </Card>
      )}

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing?.id ? 'Ürünü düzenle' : 'Ürün ekle'}
        wide
        footer={<>
          <Button variant="secondary" onClick={() => setEditing(null)}>Vazgeç</Button>
          <Button type="submit" form="product-form" loading={save.isPending}>Kaydet</Button>
        </>}
      >
        {editing && (
          <form id="product-form" className="flex flex-col gap-4" onSubmit={(event: FormEvent) => { event.preventDefault(); save.mutate(editing); }}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Ürün adı">
                <Input value={editing.name} onChange={(event) => setEditing({ ...editing, name: event.target.value })} required />
              </Field>
              <Field label="Kategori">
                <Select value={editing.categoryId} onChange={(event) => setEditing({ ...editing, categoryId: event.target.value })} required>
                  <option value="">Kategori seç</option>
                  {branchCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                </Select>
              </Field>
            </div>
            <Field label="Açıklama">
              <Textarea value={editing.description} onChange={(event) => setEditing({ ...editing, description: event.target.value })} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Fiyat">
                <Input inputMode="decimal" value={editing.price} onChange={(event) => setEditing({ ...editing, price: event.target.value })} placeholder="95,00" required />
              </Field>
              <Field label="Alerjenler">
                <Input value={editing.allergens} onChange={(event) => setEditing({ ...editing, allergens: event.target.value })} placeholder="Süt, gluten" />
              </Field>
            </div>
            <Field label="Ürün görseli" hint="PNG, JPG, WEBP veya GIF · en fazla 2 MB">
              <div className="flex items-center gap-3">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-surface text-muted">
                  {editing.imageUrl ? (
                    <img src={editing.imageUrl} alt="Ürün görseli önizlemesi" className="h-full w-full object-cover" />
                  ) : (
                    <ImagePlus className="h-5 w-5" aria-hidden="true" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    aria-label="Ürün görseli seç"
                    disabled={uploading}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void uploadImage(file);
                      event.target.value = '';
                    }}
                    className="w-full text-xs text-muted file:mr-3 file:rounded-lg file:border file:border-line file:bg-surface file:px-3 file:py-2 file:text-sm file:text-text hover:file:bg-card-hover disabled:opacity-50"
                  />
                  {uploading && <p className="mt-1 text-xs text-accent">Görsel yükleniyor…</p>}
                  {editing.imageUrl && !uploading && (
                    <button
                      type="button"
                      onClick={() => setEditing({ ...editing, imageUrl: '' })}
                      className="mt-1 flex items-center gap-1 text-xs text-muted hover:text-danger"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Görseli kaldır
                    </button>
                  )}
                </div>
              </div>
            </Field>
            <Field label="Sıra numarası">
              <Input type="number" min={0} value={editing.sortOrder} onChange={(event) => setEditing({ ...editing, sortOrder: event.target.value })} />
            </Field>

            <div className="border-t border-line pt-4">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm font-medium text-muted">Varyantlar</p>
                <Button type="button" size="sm" variant="secondary" onClick={() => setEditing({ ...editing, variants: [...editing.variants, { name: '', priceDelta: '0,00', isAvailable: true }] })}>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Varyant ekle
                </Button>
              </div>
              <div className="flex flex-col gap-3">
                {editing.variants.map((variant, index) => (
                  <div key={index} className="grid grid-cols-[1fr_110px_auto] items-end gap-2">
                    <Field label="Ad">
                      <Input value={variant.name} onChange={(event) => {
                        const variants = [...editing.variants]; variants[index] = { ...variant, name: event.target.value }; setEditing({ ...editing, variants });
                      }} placeholder="Çift" required />
                    </Field>
                    <Field label="Fark">
                      <Input inputMode="decimal" value={variant.priceDelta} onChange={(event) => {
                        const variants = [...editing.variants]; variants[index] = { ...variant, priceDelta: event.target.value }; setEditing({ ...editing, variants });
                      }} />
                    </Field>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setEditing({ ...editing, variants: editing.variants.filter((_, i) => i !== index) })}>Kaldır</Button>
                  </div>
                ))}
              </div>
            </div>

            <div className="border-t border-line pt-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium text-muted">Ek malzeme grupları</p>
                <Button type="button" size="sm" variant="secondary" onClick={() => setEditing({ ...editing, addonGroups: [...editing.addonGroups, { name: '', isRequired: false, maxSelections: '1', addons: [] }] })}>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Grup ekle
                </Button>
              </div>
              {editing.addonGroups.length === 0 && (
                <p className="text-xs text-muted">Ürüne süt, şeker gibi ekstralar eklemek için bir grup oluştur. Örn. "Süt seçeneği".</p>
              )}
              <div className="flex flex-col gap-3">
                {editing.addonGroups.map((group, groupIndex) => (
                  <div key={groupIndex} className="rounded-lg border border-line bg-surface/40 p-3">
                    <div className="flex flex-wrap items-end gap-2">
                      <div className="min-w-[140px] flex-1">
                        <Field label="Grup adı">
                          <Input value={group.name} onChange={(event) => updateGroup(groupIndex, { name: event.target.value })} placeholder="Süt seçeneği" required />
                        </Field>
                      </div>
                      <div className="w-24">
                        <Field label="En fazla">
                          <Input type="number" min={1} max={20} value={group.maxSelections} onChange={(event) => updateGroup(groupIndex, { maxSelections: event.target.value })} />
                        </Field>
                      </div>
                      <label className="mb-2 flex items-center gap-2 text-sm text-muted">
                        <input type="checkbox" checked={group.isRequired} onChange={(event) => updateGroup(groupIndex, { isRequired: event.target.checked })} className="h-4 w-4 accent-accent" />
                        Zorunlu
                      </label>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setEditing({ ...editing, addonGroups: editing.addonGroups.filter((_, i) => i !== groupIndex) })}>Grubu kaldır</Button>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs text-muted">Ek malzemeler</p>
                      <Button type="button" size="sm" variant="secondary" onClick={() => updateGroup(groupIndex, { addons: [...group.addons, { name: '', priceDelta: '0,00', isAvailable: true }] })}>
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Ek malzeme ekle
                      </Button>
                    </div>
                    <div className="mt-2 flex flex-col gap-2">
                      {group.addons.map((addon, addonIndex) => (
                        <div key={addonIndex} className="flex flex-wrap items-end gap-2">
                          <div className="min-w-[120px] flex-1">
                            <Field label="Ad">
                              <Input value={addon.name} onChange={(event) => updateAddon(groupIndex, addonIndex, { name: event.target.value })} placeholder="Tam yağlı süt" required />
                            </Field>
                          </div>
                          <div className="w-24">
                            <Field label="Fark">
                              <Input inputMode="decimal" value={addon.priceDelta} onChange={(event) => updateAddon(groupIndex, addonIndex, { priceDelta: event.target.value })} />
                            </Field>
                          </div>
                          <label className="mb-2 flex items-center gap-2 text-xs text-muted">
                            <input type="checkbox" checked={addon.isAvailable} onChange={(event) => updateAddon(groupIndex, addonIndex, { isAvailable: event.target.checked })} className="h-4 w-4 accent-accent" />
                            Mevcut
                          </label>
                          <Button type="button" size="sm" variant="ghost" onClick={() => updateGroup(groupIndex, { addons: group.addons.filter((_, i) => i !== addonIndex) })}>Kaldır</Button>
                        </div>
                      ))}
                      {group.addons.length === 0 && <p className="text-xs text-muted">Bu gruba henüz ek malzeme eklenmedi.</p>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
