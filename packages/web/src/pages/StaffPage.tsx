import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BUSINESS_ROLES, BUSINESS_ROLE_LABELS, type BusinessRole } from '@kafeix/shared';
import { Plus } from 'lucide-react';
import { Badge, Button, Card, EmptyState, ErrorMessage, Field, Input, Modal, PageHeader, Select, Spinner } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useToast } from '../lib/toast';

interface StaffRow {
  userId: string;
  name: string;
  email: string;
  role: BusinessRole;
  isActive: boolean;
}
type Form = { name: string; email: string; password: string; role: BusinessRole };
const blank: Form = { name: '', email: '', password: '', role: 'staff' };

export function StaffPage() {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<Form>({ ...blank });
  const queryClient = useQueryClient();
  const { success, error: toastError } = useToast();
  const staff = useQuery({ queryKey: ['staff'], queryFn: () => api<StaffRow[]>('/staff') });

  const create = useMutation({
    mutationFn: (value: Form) => api('/staff', { method: 'POST', body: value }),
    onSuccess: () => {
      success('Personel hesabı oluşturuldu.');
      setEditing(false);
      setForm({ ...blank });
      queryClient.invalidateQueries({ queryKey: ['staff'] });
    },
    onError: (cause) => toastError(errorMessage(cause)),
  });

  const update = useMutation({
    mutationFn: (input: { userId: string; role?: BusinessRole; isActive?: boolean }) =>
      api(`/staff/${input.userId}`, {
        method: 'PATCH',
        body: { ...(input.role ? { role: input.role } : {}), ...(input.isActive !== undefined ? { isActive: input.isActive } : {}) },
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['staff'] }),
    onError: (cause) => toastError(errorMessage(cause)),
  });

  return (
    <div>
      <PageHeader title="Personel" description="Ekip üyelerini ekle ve yetkilerini belirle." action={<Button onClick={() => setEditing(true)}><Plus className="h-4 w-4" aria-hidden="true" /> Personel ekle</Button>} />

      {staff.isLoading ? <Spinner /> : staff.isError ? <ErrorMessage>{errorMessage(staff.error)}</ErrorMessage> : (staff.data ?? []).length === 0 ? (
        <EmptyState title="Personel yok" description="Garson veya mutfak ekibi için yeni hesap oluştur." />
      ) : (
        <Card className="divide-y divide-line overflow-hidden">
          {staff.data?.map((member) => (
            <div key={member.userId} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-text">{member.name}</span>
                  <Badge tone={member.isActive ? 'success' : 'neutral'}>{member.isActive ? 'Aktif' : 'Pasif'}</Badge>
                </div>
                <p className="mt-0.5 truncate text-xs text-muted">{member.email}</p>
              </div>
              <Select
                aria-label={`${member.name} rolü`}
                value={member.role}
                onChange={(event) => update.mutate({ userId: member.userId, role: event.target.value as BusinessRole })}
                className="h-9 w-36 shrink-0 py-0 text-sm sm:w-40"
              >
                {BUSINESS_ROLES.map((role) => <option key={role} value={role}>{BUSINESS_ROLE_LABELS[role]}</option>)}
              </Select>
              <Button size="sm" variant="ghost" className="shrink-0" onClick={() => update.mutate({ userId: member.userId, isActive: !member.isActive })}>
                {member.isActive ? 'Devre dışı bırak' : 'Aktifleştir'}
              </Button>
            </div>
          ))}
        </Card>
      )}

      <Modal
        open={editing}
        onClose={() => setEditing(false)}
        title="Personel ekle"
        footer={<>
          <Button variant="secondary" onClick={() => setEditing(false)}>Vazgeç</Button>
          <Button type="submit" form="staff-form" loading={create.isPending}>Oluştur</Button>
        </>}
      >
        <form id="staff-form" className="flex flex-col gap-4" onSubmit={(event: FormEvent) => { event.preventDefault(); create.mutate(form); }}>
          <Field label="Ad"><Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required /></Field>
          <Field label="E-posta"><Input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required /></Field>
          <Field label="Geçici şifre" hint="En az 8 karakter. Çalışana iletilmeli."><Input type="password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} minLength={8} required /></Field>
          <Field label="Rol">
            <Select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value as BusinessRole })}>
              {BUSINESS_ROLES.map((role) => <option key={role} value={role}>{BUSINESS_ROLE_LABELS[role]}</option>)}
            </Select>
          </Field>
        </form>
      </Modal>
    </div>
  );
}
