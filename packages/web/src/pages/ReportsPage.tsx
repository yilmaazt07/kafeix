import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { formatMoney, type ReportRow, type ReportSummary } from '@kafeix/shared';
import { Download } from 'lucide-react';
import { Button, Card, ErrorMessage, Field, Input, PageHeader, Spinner } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useBranch } from '../lib/branch';

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function ReportsPage() {
  const { user } = useAuth();
  const { branchId } = useBranch();
  const today = new Date();
  const monthAgo = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000);
  const [from, setFrom] = useState(isoDay(monthAgo));
  const [to, setTo] = useState(isoDay(today));
  const branchParam = branchId ? `&branchId=${branchId}` : '';

  const report = useQuery({
    queryKey: ['reports', from, to, branchId],
    queryFn: () => api<ReportSummary>(`/reports/summary?from=${from}&to=${to}${branchParam}`),
  });

  const stats = report.data
    ? [
        { label: 'Sipariş', value: String(report.data.orders) },
        { label: 'İptal', value: String(report.data.cancelledOrders) },
        { label: 'Toplam ciro', value: formatMoney(report.data.totalCents, user?.currency) },
        { label: 'Ortalama sipariş', value: formatMoney(report.data.averageCents, user?.currency) },
      ]
    : [];

  const table = (rows: ReportRow[]) => (
    <Card className="overflow-hidden">
      <div className="grid grid-cols-[1fr_auto_auto] gap-2 border-b border-line px-4 py-2 text-xs text-muted">
        <span>Ürün / Kategori</span><span className="text-right">Adet</span><span className="text-right">Toplam</span>
      </div>
      <div className="divide-y divide-line">
        {rows.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-muted">Bu aralıkta veri yok.</p>
        ) : rows.map((row) => (
          <div key={row.label} className="grid grid-cols-[1fr_auto_auto] items-center gap-2 px-4 py-2.5 text-sm">
            <span className="truncate text-text">{row.label}</span>
            <span className="text-right text-muted">{row.orders}</span>
            <span className="text-right font-medium text-text">{formatMoney(row.totalCents, user?.currency)}</span>
          </div>
        ))}
      </div>
    </Card>
  );

  return (
    <div>
      <PageHeader
        title="Raporlar"
        description="Gerçek sipariş kayıtlarından basit özetler."
        action={
          <Button variant="secondary" onClick={() => { window.location.href = `/api/v1/reports/export.csv?from=${from}&to=${to}${branchParam}`; }}>
            <Download className="h-4 w-4" aria-hidden="true" /> CSV indir
          </Button>
        }
      />

      <Card className="mb-6 p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Başlangıç"><Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></Field>
          <Field label="Bitiş"><Input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></Field>
        </div>
      </Card>

      {report.isLoading ? <Spinner /> : report.isError ? <ErrorMessage>{errorMessage(report.error)}</ErrorMessage> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {stats.map((stat) => (
              <Card key={stat.label} className="p-4">
                <p className="text-xs text-muted">{stat.label}</p>
                <p className="mt-2 text-xl font-semibold tabular-nums text-text">{stat.value}</p>
              </Card>
            ))}
          </div>
          <div className="mt-6 grid gap-5 lg:grid-cols-2">
            <div>
              <h2 className="mb-3 text-base font-semibold">En çok satanlar</h2>
              {table(report.data?.topProducts ?? [])}
            </div>
            <div>
              <h2 className="mb-3 text-base font-semibold">Kategori bazlı</h2>
              {table(report.data?.byCategory ?? [])}
            </div>
          </div>
          <p className="mt-5 text-xs text-muted">İptal edilen siparişler toplama dahil edilmez, ayrı olarak sayılır.</p>
        </>
      )}
    </div>
  );
}
