import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { QRCodeCanvas } from 'qrcode.react';
import { Copy, Download, Pencil, Plus } from 'lucide-react';
import { Badge, Button, Card, EmptyState, ErrorMessage, Field, Input, Modal, PageHeader, Select, Spinner } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useBranch } from '../lib/branch';
import { cssVar } from '../lib/theme';
import { useToast } from '../lib/toast';

interface Branch {
  id: string;
  name: string;
  isActive: boolean;
}
interface TableRow {
  id: string;
  branchId: string;
  code: string;
  name: string;
  qrToken: string;
  qrUrl: string;
  isActive: boolean;
  branchName: string;
}
interface TableForm {
  id?: string;
  branchId: string;
  code: string;
  name: string;
  isActive: boolean;
}

const blank: TableForm = { branchId: '', code: '', name: '', isActive: true };

export function TablesPage() {
  const [editing, setEditing] = useState<TableForm | null>(null);
  const { branchId } = useBranch();
  const queryClient = useQueryClient();
  const { success, error: toastError } = useToast();

  const tables = useQuery({
    queryKey: ['tables', branchId],
    queryFn: () => api<TableRow[]>(`/tables${branchId ? `?branchId=${branchId}` : ''}`),
  });
  const branches = useQuery({ queryKey: ['branches'], queryFn: () => api<Branch[]>('/branches') });
  const defaultBranchId = branchId || branches.data?.[0]?.id || '';

  const save = useMutation({
    mutationFn: (form: TableForm) =>
      api(form.id ? `/tables/${form.id}` : '/tables', {
        method: form.id ? 'PATCH' : 'POST',
        body: { branchId: form.branchId, code: form.code, name: form.name, isActive: form.isActive },
      }),
    onSuccess: () => {
      success('Masa kaydedildi.');
      setEditing(null);
      queryClient.invalidateQueries({ queryKey: ['tables'] });
    },
    onError: (cause) => toastError(errorMessage(cause)),
  });

  const toggle = useMutation({
    mutationFn: (table: TableRow) =>
      api(`/tables/${table.id}/active`, { method: 'PATCH', body: { isActive: !table.isActive } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['tables'] }),
    onError: (cause) => toastError(errorMessage(cause)),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (editing) save.mutate(editing);
  };

  const download = (table: TableRow) => {
    const canvas = document.getElementById(`qr-${table.id}`) as HTMLCanvasElement | null;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `kafeix-${table.code}-qr.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  return (
    <div>
      <PageHeader
        title="Masalar"
        description="Her masaya ayrı QR kodu oluştur; müşteri kodu okutup menüyü açsın."
        action={
          <Button onClick={() => setEditing({ ...blank, branchId: defaultBranchId })}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Masa ekle
          </Button>
        }
      />

      {tables.isLoading ? (
        <Spinner />
      ) : tables.isError ? (
        <ErrorMessage>{errorMessage(tables.error)}</ErrorMessage>
      ) : (tables.data ?? []).length === 0 ? (
        <EmptyState
          title="Henüz masa yok"
          description="İlk masanı ekleyerek QR menüyü kullanmaya başlayabilirsin."
          action={<Button onClick={() => setEditing({ ...blank, branchId: defaultBranchId })}>Masa ekle</Button>}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-tour="tables-grid">
          {tables.data?.map((table) => (
            <Card key={table.id} className="flex items-start gap-4 p-4">
              <div className="shrink-0 rounded-lg border border-line bg-text p-2">
                <QRCodeCanvas id={`qr-${table.id}`} value={table.qrUrl} size={88} includeMargin={false} fgColor={cssVar('--color-ink')} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="truncate font-semibold text-text">{table.name}</p>
                  <Badge tone={table.isActive ? 'success' : 'neutral'}>{table.isActive ? 'Aktif' : 'Pasif'}</Badge>
                </div>
                <p className="mt-0.5 text-xs text-muted">{table.code} · {table.branchName}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <Button size="sm" variant="secondary" onClick={() => void navigator.clipboard.writeText(table.qrUrl)}>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" /> Bağlantı
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => download(table)}>
                    <Download className="h-3.5 w-3.5" aria-hidden="true" /> QR
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setEditing({ id: table.id, branchId: table.branchId, code: table.code, name: table.name, isActive: table.isActive })}
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Düzenle
                  </Button>
                </div>
                <button
                  type="button"
                  onClick={() => toggle.mutate(table)}
                  className="mt-2 text-xs text-muted underline underline-offset-2 hover:text-text"
                >
                  {table.isActive ? 'Pasife al' : 'Aktifleştir'}
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing?.id ? 'Masayı düzenle' : 'Masa ekle'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)}>Vazgeç</Button>
            <Button type="submit" form="table-form" loading={save.isPending}>Kaydet</Button>
          </>
        }
      >
        {editing && (
          <form id="table-form" onSubmit={submit} className="flex flex-col gap-4">
            <Field label="Şube">
              <Select value={editing.branchId} onChange={(event) => setEditing({ ...editing, branchId: event.target.value })} required>
                <option value="">Şube seç</option>
                {branches.data?.map((branch) => (
                  <option key={branch.id} value={branch.id}>{branch.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="Masa kodu" hint="Örn. M1, BAHCE-2">
              <Input value={editing.code} onChange={(event) => setEditing({ ...editing, code: event.target.value })} required />
            </Field>
            <Field label="Masa adı">
              <Input value={editing.name} onChange={(event) => setEditing({ ...editing, name: event.target.value })} placeholder="Masa 1" required />
            </Field>
          </form>
        )}
      </Modal>
    </div>
  );
}
