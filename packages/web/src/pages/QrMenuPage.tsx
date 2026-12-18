import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { QRCodeCanvas } from 'qrcode.react';
import { Copy, Download, ExternalLink, QrCode } from 'lucide-react';
import { Badge, Button, Card, EmptyState, ErrorMessage, PageHeader, Select, Spinner } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useBranch } from '../lib/branch';
import { cssVar } from '../lib/theme';
import { useToast } from '../lib/toast';

interface TableRow {
  id: string;
  code: string;
  name: string;
  qrUrl: string;
  isActive: boolean;
}
interface Settings {
  orderAccepting: boolean;
  menuVisible: boolean;
}

export function QrMenuPage() {
  const [selectedId, setSelectedId] = useState('');
  const { branchId } = useBranch();
  const { success, error: toastError } = useToast();
  const tables = useQuery({
    queryKey: ['tables', branchId],
    queryFn: () => api<TableRow[]>(`/tables${branchId ? `?branchId=${branchId}` : ''}`),
  });
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => api<Settings>('/settings') });

  const list = tables.data ?? [];
  const active = list.find((table) => table.id === selectedId) ?? list[0];

  const download = () => {
    if (!active) return;
    const canvas = document.getElementById('qr-menu-canvas') as HTMLCanvasElement | null;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `kafeix-${active.code}-qr.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  return (
    <div>
      <PageHeader title="QR menü" description="Müşterilerin telefonunda açılan menü ve masa bağlantıları." />

      {settings.isLoading || tables.isLoading ? (
        <Spinner />
      ) : settings.isError || tables.isError ? (
        <ErrorMessage>{errorMessage(settings.error ?? tables.error)}</ErrorMessage>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[1fr_1.3fr]">
          <Card className="p-5">
            <h2 className="text-base font-semibold">Menü durumu</h2>
            <div className="mt-4 flex flex-wrap gap-2">
              <Badge tone={settings.data?.menuVisible ? 'success' : 'danger'}>
                Menü {settings.data?.menuVisible ? 'yayında' : 'kapalı'}
              </Badge>
              <Badge tone={settings.data?.orderAccepting ? 'success' : 'warning'}>
                Sipariş {settings.data?.orderAccepting ? 'açık' : 'kapalı'}
              </Badge>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-muted">
              QR kodunu yazdırıp masaya koyabilirsin. Müşteri kodu okuttuğunda bu masaya bağlı menüyü görür.
              Menü ve sipariş ayarlarını Ayarlar sayfasından değiştirebilirsin.
            </p>
            {list.length > 1 && (
              <div className="mt-5">
                <label className="text-sm font-medium text-muted" htmlFor="table-select">Masa seç</label>
                <Select id="table-select" value={active?.id ?? ''} onChange={(event) => setSelectedId(event.target.value)} className="mt-1.5">
                  {list.map((table) => (
                    <option key={table.id} value={table.id}>{table.name} ({table.code})</option>
                  ))}
                </Select>
              </div>
            )}
          </Card>

          {active ? (
            <Card className="flex flex-col items-center gap-4 p-5">
              <div className="rounded-lg border border-line bg-text p-4">
                <QRCodeCanvas id="qr-menu-canvas" value={active.qrUrl} size={200} fgColor={cssVar('--color-ink')} />
              </div>
              <div className="w-full">
                <p className="text-sm font-medium text-text">{active.name}</p>
                <input
                  readOnly
                  value={active.qrUrl}
                  aria-label="Menü bağlantısı"
                  className="mt-2 w-full rounded-lg border border-line bg-surface px-3 py-2 text-xs text-muted"
                />
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                <Button variant="secondary" onClick={() => window.open(active.qrUrl, '_blank', 'noopener,noreferrer')}>
                  <ExternalLink className="h-4 w-4" aria-hidden="true" /> Menüyü aç
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => {
                    void navigator.clipboard.writeText(active.qrUrl).then(
                      () => success('Bağlantı kopyalandı.'),
                      () => toastError('Bağlantı kopyalanamadı.'),
                    );
                  }}
                >
                  <Copy className="h-4 w-4" aria-hidden="true" /> Kopyala
                </Button>
                <Button onClick={download}>
                  <Download className="h-4 w-4" aria-hidden="true" /> QR indir
                </Button>
              </div>
            </Card>
          ) : (
            <EmptyState
              title="Henüz masa yok"
              description="QR menüyü kullanmak için önce bir masa oluştur."
            />
          )}
        </div>
      )}

      <p className="mt-5 flex items-center gap-2 text-xs text-muted">
        <QrCode className="h-4 w-4" aria-hidden="true" />
        QR kod yalnızca herkese açık menü bağlantısı taşır; yönetim erişimi vermez.
      </p>
    </div>
  );
}
