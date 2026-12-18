import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, ErrorMessage, Field, Input, PageHeader, Spinner } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { cssVar, normalizeBrandColor } from '../lib/theme';
import { useToast } from '../lib/toast';

interface SettingsData {
  name: string;
  slug: string;
  currency: string;
  timezone: string;
  logoUrl: string | null;
  brandColor: string | null;
  orderAccepting: boolean;
  menuVisible: boolean;
}

export function SettingsPage() {
  const { user } = useAuth();
  const { success, error: toastError } = useToast();
  const queryClient = useQueryClient();
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => api<SettingsData>('/settings') });

  const [prefs, setPrefs] = useState({ orderAccepting: true, menuVisible: true, brandColor: '' });
  const [profile, setProfile] = useState({ name: '', currency: 'TRY', timezone: 'Europe/Istanbul', logoUrl: '' });
  const normalizedBrand = normalizeBrandColor(prefs.brandColor);
  const brandError = prefs.brandColor.trim() && !normalizedBrand ? 'Geçerli bir #RRGGBB rengi gir.' : undefined;

  useEffect(() => {
    const data = settings.data;
    if (!data) return;
    setPrefs({ orderAccepting: data.orderAccepting, menuVisible: data.menuVisible, brandColor: data.brandColor ?? '' });
    setProfile({ name: data.name, currency: data.currency, timezone: data.timezone, logoUrl: data.logoUrl ?? '' });
  }, [settings.data]);

  const savePrefs = useMutation({
    mutationFn: () => {
      if (brandError) throw new Error(brandError);
      return api('/settings/preferences', {
        method: 'PATCH',
        body: {
          orderAccepting: prefs.orderAccepting,
          menuVisible: prefs.menuVisible,
          brandColor: normalizedBrand,
        },
      });
    },
    onSuccess: () => {
      success('Ayarlar kaydedildi.');
      queryClient.invalidateQueries({ queryKey: ['settings'] });
    },
    onError: (cause) => toastError(errorMessage(cause)),
  });

  const saveProfile = useMutation({
    mutationFn: () => api('/settings/profile', {
      method: 'PATCH',
      body: { ...profile, logoUrl: profile.logoUrl || null },
    }),
    onSuccess: () => {
      success('İşletme profili güncellendi.');
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      queryClient.invalidateQueries({ queryKey: ['me'] });
    },
    onError: (cause) => toastError(errorMessage(cause)),
  });

  if (settings.isLoading) return <Spinner />;
  if (settings.isError) return <ErrorMessage>{errorMessage(settings.error)}</ErrorMessage>;

  return (
    <div>
      <PageHeader title="Ayarlar" description="İşletme profili, menü görünürlüğü ve sipariş akışı." />

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="text-base font-semibold">İşletme profili</h2>
          <p className="mt-1 text-xs text-muted">Menüde ve raporlarda görünen bilgiler.</p>
          <form className="mt-5 flex flex-col gap-4" onSubmit={(event: FormEvent) => { event.preventDefault(); saveProfile.mutate(); }}>
            <Field label="İşletme adı">
              <Input value={profile.name} onChange={(event) => setProfile({ ...profile, name: event.target.value })} required />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Para birimi">
                <Input value={profile.currency} maxLength={3} onChange={(event) => setProfile({ ...profile, currency: event.target.value.toUpperCase() })} required />
              </Field>
              <Field label="Saat dilimi">
                <Input value={profile.timezone} onChange={(event) => setProfile({ ...profile, timezone: event.target.value })} required />
              </Field>
            </div>
            <Field label="Logo bağlantısı">
              <Input value={profile.logoUrl} onChange={(event) => setProfile({ ...profile, logoUrl: event.target.value })} placeholder="https://..." />
            </Field>
            <Button type="submit" loading={saveProfile.isPending} className="self-start">Profili kaydet</Button>
          </form>
        </Card>

        <Card className="p-5">
          <h2 className="text-base font-semibold">Menü ve sipariş</h2>
          <p className="mt-1 text-xs text-muted">Bu ayarlar QR menüyü hemen etkiler.</p>
          <form className="mt-5 flex flex-col gap-4" onSubmit={(event: FormEvent) => { event.preventDefault(); savePrefs.mutate(); }}>
            <label className="flex items-center justify-between gap-4 rounded-lg border border-line bg-surface px-3 py-3">
              <span>
                <span className="block text-sm font-medium">Menüyü yayında tut</span>
                <span className="block text-xs text-muted">Kapalıyken QR bağlantısı uyarı gösterir.</span>
              </span>
              <input
                type="checkbox"
                checked={prefs.menuVisible}
                onChange={(event) => setPrefs({ ...prefs, menuVisible: event.target.checked })}
                className="h-5 w-5 accent-accent"
              />
            </label>
            <label className="flex items-center justify-between gap-4 rounded-lg border border-line bg-surface px-3 py-3">
              <span>
                <span className="block text-sm font-medium">Sipariş alma</span>
                <span className="block text-xs text-muted">Kapalıyken müşteri sipariş gönderemez.</span>
              </span>
              <input
                type="checkbox"
                checked={prefs.orderAccepting}
                onChange={(event) => setPrefs({ ...prefs, orderAccepting: event.target.checked })}
                className="h-5 w-5 accent-accent"
              />
            </label>
            <Field
              label="Marka rengi"
              hint="#RRGGBB biçiminde. Boş bırakırsan varsayılan bakır kullanılır."
              error={brandError}
            >
              <div className="flex items-center gap-2">
                <label
                  title="Renk seç"
                  className="relative h-9 w-9 shrink-0 cursor-pointer overflow-hidden rounded-lg border border-line"
                  style={{ backgroundColor: normalizedBrand ?? cssVar('--color-accent') }}
                >
                  <input
                    type="color"
                    aria-label="Marka rengi seç"
                    value={normalizedBrand ?? (cssVar('--color-accent') || '#d99a5b')}
                    onChange={(event) => setPrefs({ ...prefs, brandColor: event.target.value })}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                </label>
                <Input
                  value={prefs.brandColor}
                  onChange={(event) => setPrefs({ ...prefs, brandColor: event.target.value })}
                  placeholder={cssVar('--color-accent')}
                  aria-invalid={Boolean(brandError)}
                />
              </div>
            </Field>
            <Button type="submit" loading={savePrefs.isPending} className="self-start">Tercihleri kaydet</Button>
          </form>
        </Card>
      </div>

      <Card className="mt-5 p-5">
        <h2 className="text-base font-semibold">Hesap</h2>
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-muted">
          <span>{user?.name}</span>
          <span>·</span>
          <span>{user?.email}</span>
          {user?.role && <Badge tone="accent">{user.role}</Badge>}
        </div>
        <p className="mt-3 text-xs text-muted">Şifre sıfırlama ve e-posta bildirimleri henüz bağlanmadı; bu sürümde kullanılmıyor.</p>
      </Card>
    </div>
  );
}
