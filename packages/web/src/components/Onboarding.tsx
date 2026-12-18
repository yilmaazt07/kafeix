import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Check, X } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Button } from './ui';

interface Step {
  route: string;
  target: string;
  title: string;
  description: string;
}

const steps: Step[] = [
  {
    route: '/',
    target: '[data-tour="nav"]',
    title: 'Her şey tek menüde',
    description:
      'Genel bakış, siparişler, ürünler ve raporlara buradan geçebilirsin. Telefonda üstteki menü düğmesini kullan.',
  },
  {
    route: '/',
    target: '[data-tour="stats"]',
    title: 'Günün özeti',
    description:
      'Sipariş sayısı, ciro, açık sipariş ve dolu masa rakamları gerçek kayıtlardan hesaplanır.',
  },
  {
    route: '/',
    target: '[data-tour="qr-cta"]',
    title: 'QR menünü yayına al',
    description:
      'Masalarına ayrı QR kodları oluştur, indir ve müşterilerinin menüyü telefonundan açmasını sağla.',
  },
  {
    route: '/orders',
    target: '[data-tour="order-filters"]',
    title: 'Siparişleri takip et',
    description:
      'Durum ve tarihe göre filtreleyebilir, her siparişin yanından durumunu güncelleyebilirsin.',
  },
  {
    route: '/products',
    target: '[data-tour="product-add"]',
    title: 'Menünü oluştur',
    description:
      'Kategori ekle, ürün ve fiyat gir, görselini bilgisayarından yükle. Değişiklikler QR menüye yansır.',
  },
  {
    route: '/tables',
    target: '[data-tour="tables-grid"]',
    title: 'Masalar ve QR kodları',
    description:
      'Her masanın ayrı bir QR kodu var. Kodu indirip masaya koy; müşteri kodu okutup sipariş verebilir.',
  },
];

const POPOVER_WIDTH = 328;

export function Onboarding() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [index, setIndex] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const [rect, setRect] = useState<DOMRect | null>(null);

  const finish = useCallback(() => {
    setDismissed(true);
    api('/auth/onboarding', { method: 'PATCH' })
      .then(() => {
        queryClient.setQueryData<typeof user>(['me'], (current) =>
          current ? { ...current, onboardingCompleted: true } : current,
        );
      })
      .catch(() => {
        // Rehber yine de kapanır; bir sonraki girişte tekrar gösterilir.
      });
  }, [queryClient]);

  const active = !dismissed && Boolean(user?.businessId) && user?.onboardingCompleted === false;
  const step = steps[index];

  useEffect(() => {
    if (!active || location.pathname === step.route) return;
    navigate(step.route, { replace: true });
  }, [active, location.pathname, navigate, step.route]);

  useEffect(() => {
    if (!active) return;
    let frame = 0;
    const measure = () => {
      const nodes = Array.from(document.querySelectorAll(step.target)) as HTMLElement[];
      const target = nodes.find((node) => node.getClientRects().length > 0);
      setRect(target ? target.getBoundingClientRect() : null);
      frame = requestAnimationFrame(measure);
    };
    frame = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(frame);
  }, [active, step.target, location.pathname]);

  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') finish();
      if (event.key === 'ArrowRight') setIndex((current) => Math.min(current + 1, steps.length - 1));
      if (event.key === 'ArrowLeft') setIndex((current) => Math.max(current - 1, 0));
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [active, finish]);

  if (!active) return null;

  const width = Math.min(POPOVER_WIDTH, window.innerWidth - 24);
  const fitsBelow = rect ? rect.bottom + 16 + 190 < window.innerHeight : false;
  const top = rect
    ? fitsBelow
      ? rect.bottom + 16
      : Math.max(16, rect.top - 206)
    : Math.max(16, window.innerHeight / 2 - 100);
  const left = rect
    ? Math.min(Math.max(12, rect.left + rect.width / 2 - width / 2), window.innerWidth - width - 12)
    : Math.max(12, window.innerWidth / 2 - width / 2);

  return (
    <div className="fixed inset-0 z-[70]" role="dialog" aria-modal="true" aria-label="Kafeix kullanım rehberi">
      {rect && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute rounded-xl border border-accent/70 transition-all duration-150"
          style={{
            top: rect.top - 6,
            left: rect.left - 6,
            width: rect.width + 12,
            height: rect.height + 12,
            boxShadow: '0 0 0 9999px rgba(12, 9, 6, 0.8)',
          }}
        />
      )}

      <div
        className="absolute rounded-card border border-line bg-card p-4 shadow"
        style={{ top, left, width }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-accent">
              Adım {index + 1} / {steps.length}
            </p>
            <h2 className="mt-1 text-base font-semibold text-text">{step.title}</h2>
          </div>
          <button
            type="button"
            onClick={finish}
            aria-label="Rehberi kapat"
            className="rounded-md p-1 text-muted hover:bg-surface hover:text-text"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <p className="mt-2 text-sm leading-relaxed text-muted">{step.description}</p>

        <div className="mt-4 flex items-center gap-2">
          <button
            type="button"
            onClick={finish}
            className="min-h-9 px-1 text-sm text-muted hover:text-text"
          >
            Atla
          </button>
          <div className="ml-auto flex items-center gap-1.5" aria-hidden="true">
            {steps.map((item, itemIndex) => (
              <span
                key={item.title}
                className={`h-1.5 rounded-full transition-all ${
                  itemIndex === index ? 'w-5 bg-accent' : 'w-1.5 bg-line'
                }`}
              />
            ))}
          </div>
          {index > 0 && (
            <Button size="sm" variant="secondary" onClick={() => setIndex((current) => current - 1)} aria-label="Önceki adım">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
          {index < steps.length - 1 ? (
            <Button size="sm" onClick={() => setIndex((current) => current + 1)}>
              İleri <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          ) : (
            <Button size="sm" onClick={finish}>
              <Check className="h-4 w-4" aria-hidden="true" /> Bitir
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
