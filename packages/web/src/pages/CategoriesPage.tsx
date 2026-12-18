import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus } from 'lucide-react';
import { Badge, Button, Card, EmptyState, ErrorMessage, Field, Input, Modal, PageHeader, Select, Spinner, Textarea } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useBranch } from '../lib/branch';
import { useToast } from '../lib/toast';

interface Category {
  id: string;
  name: string;
  description: string | null;
  branchId: string | null;
  sortOrder: number;
  isActive: boolean;
}
interface Branch { id: string; name: string }
type Form = { id?: string; name: string; description: string; branchId: string; sortOrder: string; isActive: boolean };
const blank: Form = { name: '', description: '', branchId: '', sortOrder: '0', isActive: true };

export function CategoriesPage() {
  const [editing, setEditing] = useState<Form | null>(null);
  const { branchId } = useBranch();
  const queryClient = useQueryClient();
  const { success, error: toastError } = useToast();
  const categories = useQuery({ queryKey: ['categories'], queryFn: () => api<Category[]>('/categories') });
  const branches = useQuery({ queryKey: ['branches'], queryFn: () => api<Branch[]>('/branches') });

  // Seçili şubede geçerli kategoriler: şubeye özel olanlar + tüm şubelerde geçerli olanlar.
  const visibleCategories = (categories.data ?? []).filter(
    (category) => !branchId || !category.branchId || category.branchId === branchId,
  );

  const save = useMutation({
    mutationFn: (form: Form) =>
      api(form.id ? `/categories/${form.id}` : '/categories', {
        method: form.id ? 'PATCH' : 'POST',
        body: {
          name: form.name,
          description: form.description || null,
          branchId: form.branchId || null,
          sortOrder: Number(form.sortOrder) || 0,
          isActive: form.isActive,
        },
      }),
    onSuccess: () => {
      success('Kategori kaydedildi.');
      setEditing(null);
      queryClient.invalidateQueries({ queryKey: ['categories'] });
    },
    onError: (cause) => toastError(errorMessage(cause)),
  });

  const toggle = useMutation({
    mutationFn: (category: Category) =>
      api(`/categories/${category.id}/active`, { method: 'PATCH', body: { isActive: !category.isActive } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['categories'] }),
    onError: (cause) => toastError(errorMessage(cause)),
  });

  return (
    <div>
      <PageHeader
        title="Kategoriler"
        description="Menündeki bölümleri oluştur ve sırala."
        action={<Button onClick={() => setEditing({ ...blank, branchId })}><Plus className="h-4 w-4" aria-hidden="true" /> Kategori ekle</Button>}
      />

      {categories.isLoading ? (
        <Spinner />
      ) : categories.isError ? (
        <ErrorMessage>{errorMessage(categories.error)}</ErrorMessage>
      ) : visibleCategories.length === 0 ? (
        <EmptyState title="Kategori yok" description="Ürünlerini gruplamak için ilk kategoriyi ekle." action={<Button onClick={() => setEditing({ ...blank, branchId })}>Kategori ekle</Button>} />
      ) : (
        <Card className="divide-y divide-line overflow-hidden">
          {visibleCategories.map((category) => (
            <div key={category.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-text">{category.name}</span>
                  <Badge tone={category.isActive ? 'success' : 'neutral'}>{category.isActive ? 'Aktif' : 'Pasif'}</Badge>
                </div>
                {category.description && <p className="mt-0.5 truncate text-xs text-muted">{category.description}</p>}
              </div>
              <span className="text-xs text-muted">Sıra {category.sortOrder}</span>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => setEditing({ id: category.id, name: category.name, description: category.description ?? '', branchId: category.branchId ?? '', sortOrder: String(category.sortOrder), isActive: category.isActive })}>
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Düzenle
                </Button>
                <Button size="sm" variant="ghost" onClick={() => toggle.mutate(category)}>
                  {category.isActive ? 'Pasife al' : 'Aktifleştir'}
                </Button>
              </div>
            </div>
          ))}
        </Card>
      )}

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing?.id ? 'Kategoriyi düzenle' : 'Kategori ekle'}
        footer={<>
          <Button variant="secondary" onClick={() => setEditing(null)}>Vazgeç</Button>
          <Button type="submit" form="category-form" loading={save.isPending}>Kaydet</Button>
        </>}
      >
        {editing && (
          <form id="category-form" className="flex flex-col gap-4" onSubmit={(event: FormEvent) => { event.preventDefault(); save.mutate(editing); }}>
            <Field label="Kategori adı">
              <Input value={editing.name} onChange={(event) => setEditing({ ...editing, name: event.target.value })} required />
            </Field>
            <Field label="Açıklama">
              <Textarea value={editing.description} onChange={(event) => setEditing({ ...editing, description: event.target.value })} />
            </Field>
            <Field label="Şube" hint="Boş bırakırsan tüm şubelerde görünür.">
              <Select value={editing.branchId} onChange={(event) => setEditing({ ...editing, branchId: event.target.value })}>
                <option value="">Tüm şubeler</option>
                {branches.data?.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
              </Select>
            </Field>
            <Field label="Sıra numarası">
              <Input type="number" min={0} value={editing.sortOrder} onChange={(event) => setEditing({ ...editing, sortOrder: event.target.value })} />
            </Field>
          </form>
        )}
      </Modal>
    </div>
  );
}
