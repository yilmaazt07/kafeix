import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus } from 'lucide-react';
import { Badge, Button, Card, EmptyState, ErrorMessage, Field, Input, Modal, PageHeader, Spinner, Textarea } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useToast } from '../lib/toast';

interface Branch {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
  isActive: boolean;
}
type Form = { id?: string; name: string; address: string; phone: string; isActive: boolean };
const blank: Form = { name: '', address: '', phone: '', isActive: true };

export function BranchesPage() {
  const [editing, setEditing] = useState<Form | null>(null);
  const queryClient = useQueryClient();
  const { success, error: toastError } = useToast();
  const branches = useQuery({ queryKey: ['branches'], queryFn: () => api<Branch[]>('/branches') });

  const save = useMutation({
    mutationFn: (form: Form) =>
      api(form.id ? `/branches/${form.id}` : '/branches', {
        method: form.id ? 'PATCH' : 'POST',
        body: { name: form.name, address: form.address || null, phone: form.phone || null, isActive: form.isActive },
      }),
    onSuccess: () => {
      success('Şube kaydedildi.');
      setEditing(null);
      queryClient.invalidateQueries({ queryKey: ['branches'] });
    },
    onError: (cause) => toastError(errorMessage(cause)),
  });

  const toggle = useMutation({
    mutationFn: (branch: Branch) => api(`/branches/${branch.id}/active`, { method: 'PATCH', body: { isActive: !branch.isActive } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['branches'] }),
    onError: (cause) => toastError(errorMessage(cause)),
  });

  return (
    <div>
      <PageHeader title="Şubeler" description="Birden fazla yerin varsa buradan yönetebilirsin." action={<Button onClick={() => setEditing({ ...blank })}><Plus className="h-4 w-4" aria-hidden="true" /> Şube ekle</Button>} />

      {branches.isLoading ? <Spinner /> : branches.isError ? <ErrorMessage>{errorMessage(branches.error)}</ErrorMessage> : (branches.data ?? []).length === 0 ? (
        <EmptyState title="Şube yok" description="İlk şubeni ekleyerek masaları menüye bağla." action={<Button onClick={() => setEditing({ ...blank })}>Şube ekle</Button>} />
      ) : (
        <Card className="divide-y divide-line overflow-hidden">
          {branches.data?.map((branch) => (
            <div key={branch.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-text">{branch.name}</span>
                  <Badge tone={branch.isActive ? 'success' : 'neutral'}>{branch.isActive ? 'Aktif' : 'Pasif'}</Badge>
                </div>
                <p className="mt-0.5 truncate text-xs text-muted">{[branch.address, branch.phone].filter(Boolean).join(' · ') || 'Adres ve telefon eklenmedi'}</p>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => setEditing({ id: branch.id, name: branch.name, address: branch.address ?? '', phone: branch.phone ?? '', isActive: branch.isActive })}>
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Düzenle
                </Button>
                <Button size="sm" variant="ghost" onClick={() => toggle.mutate(branch)}>{branch.isActive ? 'Pasife al' : 'Aktifleştir'}</Button>
              </div>
            </div>
          ))}
        </Card>
      )}

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing?.id ? 'Şubeyi düzenle' : 'Şube ekle'}
        footer={<>
          <Button variant="secondary" onClick={() => setEditing(null)}>Vazgeç</Button>
          <Button type="submit" form="branch-form" loading={save.isPending}>Kaydet</Button>
        </>}
      >
        {editing && (
          <form id="branch-form" className="flex flex-col gap-4" onSubmit={(event: FormEvent) => { event.preventDefault(); save.mutate(editing); }}>
            <Field label="Şube adı"><Input value={editing.name} onChange={(event) => setEditing({ ...editing, name: event.target.value })} required /></Field>
            <Field label="Adres"><Textarea value={editing.address} onChange={(event) => setEditing({ ...editing, address: event.target.value })} /></Field>
            <Field label="Telefon"><Input value={editing.phone} onChange={(event) => setEditing({ ...editing, phone: event.target.value })} placeholder="0212 000 00 00" /></Field>
          </form>
        )}
      </Modal>
    </div>
  );
}
