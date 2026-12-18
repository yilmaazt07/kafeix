import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Banknote,
  BarChart3,
  Coffee,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  QrCode,
  ReceiptText,
  Settings,
  Store,
  Sun,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import type { BusinessRole } from '@kafeix/shared';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useBranch } from '../lib/branch';
import { applyTheme, getStoredTheme, useBrandTheme, type ThemeMode } from '../lib/theme';
import { Select } from './ui';

function BrandMark({ logoUrl }: { logoUrl: string | null | undefined }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => setFailed(false), [logoUrl]);

  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-accent text-on-accent">
      {logoUrl && !failed ? (
        <img
          src={logoUrl}
          alt=""
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <Coffee className="h-5 w-5" aria-hidden="true" />
      )}
    </span>
  );
}

const allNav = [
  { to: '/', label: 'Genel Bakış', icon: LayoutDashboard, roles: ['owner', 'manager', 'staff'] },
  { to: '/orders', label: 'Siparişler', icon: ReceiptText, roles: ['owner', 'manager', 'staff'] },
  { to: '/cashier', label: 'Kasiyer', icon: Banknote, roles: ['owner', 'manager', 'staff'] },
  { to: '/kitchen', label: 'Mutfak / Bar', icon: UtensilsCrossed, roles: ['owner', 'manager', 'staff', 'kitchen'] },
  { to: '/tables', label: 'Masalar', icon: Coffee, roles: ['owner', 'manager', 'staff'] },
  { to: '/qr-menu', label: 'QR Menü', icon: QrCode, roles: ['owner', 'manager', 'staff'] },
  { to: '/categories', label: 'Kategoriler', icon: Store, roles: ['owner', 'manager'] },
  { to: '/products', label: 'Ürünler', icon: Coffee, roles: ['owner', 'manager'] },
  { to: '/branches', label: 'Şubeler', icon: Store, roles: ['owner', 'manager'] },
  { to: '/staff', label: 'Personel', icon: Users, roles: ['owner', 'manager'] },
  { to: '/reports', label: 'Raporlar', icon: BarChart3, roles: ['owner', 'manager'] },
  { to: '/settings', label: 'Ayarlar', icon: Settings, roles: ['owner', 'manager'] },
] as const;

function NavItems({
  onNavigate,
  role,
  collapsed = false,
}: {
  onNavigate?: () => void;
  role: string;
  collapsed?: boolean;
}) {
  const items = allNav.filter((item) => (item.roles as readonly string[]).includes(role));
  return (
    <nav className="flex flex-col gap-1" aria-label="Ana menü">
      {items.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.to === '/'}
          onClick={onNavigate}
          title={collapsed ? item.label : undefined}
          aria-label={collapsed ? item.label : undefined}
          className={({ isActive }) =>
            `flex min-h-11 items-center rounded-lg text-sm transition-colors ${
              collapsed ? 'justify-center px-2' : 'gap-3 px-3'
            } ${isActive ? 'bg-accent/15 text-accent' : 'text-muted hover:bg-surface hover:text-text'}`
          }
        >
          <item.icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
          {!collapsed && item.label}
        </NavLink>
      ))}
    </nav>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('kafeix_sidebar_collapsed') === 'true');
  const [theme, setTheme] = useState<ThemeMode>(getStoredTheme);
  const { user, logout } = useAuth();
  const { branchId, setBranchId, branches } = useBranch();
  const navigate = useNavigate();
  const role = user?.role ?? 'staff';
  const settings = useQuery({
    queryKey: ['settings'],
    queryFn: () => api<{ name: string; logoUrl: string | null; brandColor: string | null }>('/settings'),
    staleTime: 60_000,
  });
  useBrandTheme(settings.data?.brandColor);
  const logoUrl = settings.data?.logoUrl ?? null;
  const businessName = settings.data?.name ?? user?.businessName ?? '';

  const toggleCollapsed = () => {
    setCollapsed((current) => {
      localStorage.setItem('kafeix_sidebar_collapsed', String(!current));
      return !current;
    });
  };

  const onLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const toggleTheme = () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    applyTheme(next);
  };

  return (
    <div className="min-h-screen bg-ink">
      <aside
        className={`fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-line bg-surface py-5 transition-[width] duration-200 lg:flex ${
          collapsed ? 'w-[76px] px-3' : 'w-60 px-4'
        }`}
      >
        <div className={`relative flex items-center ${collapsed ? 'justify-center' : 'gap-3 px-1 pr-9'}`}>
          <BrandMark logoUrl={logoUrl} />
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-text">{businessName}</p>
              <p className="truncate text-xs text-muted">İşletme paneli</p>
            </div>
          )}
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? 'Menüyü genişlet' : 'Menüyü daralt'}
            title={collapsed ? 'Menüyü genişlet' : 'Menüyü daralt'}
            className={`flex h-8 w-8 items-center justify-center rounded-md text-muted hover:bg-card hover:text-text ${
              collapsed ? 'absolute top-12 left-1/2 -translate-x-1/2' : 'absolute right-0'
            }`}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
        <div className={`flex-1 ${collapsed ? 'mt-16' : 'mt-8'}`} data-tour="nav">
          <NavItems role={role} collapsed={collapsed} />
        </div>
        <div className="border-t border-line pt-4">
          {!collapsed && (
            <>
              <p className="px-2 text-sm font-semibold tracking-tight text-text">Kafeix</p>
              <p className="mt-1 truncate px-2 text-xs text-muted">{user?.name}</p>
            </>
          )}
          <button
            type="button"
            onClick={onLogout}
            title="Çıkış yap"
            className={`mt-1 flex min-h-10 w-full items-center rounded-lg text-sm text-muted hover:bg-card hover:text-text ${
              collapsed ? 'justify-center px-2' : 'gap-3 px-2'
            }`}
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            {!collapsed && 'Çıkış yap'}
          </button>
        </div>
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-ink/80" onClick={() => setOpen(false)} aria-hidden="true" />
          <aside className="relative flex h-full w-72 max-w-[85vw] flex-col border-r border-line bg-surface px-4 py-5">
            <div className="mb-6 flex items-center justify-between gap-3 px-2">
              <div className="flex min-w-0 items-center gap-3">
                <BrandMark logoUrl={logoUrl} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-text">{businessName}</p>
                  <p className="truncate text-xs text-muted">İşletme paneli</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Menüyü kapat"
                className="rounded-md p-1 text-muted hover:text-text"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1" data-tour="nav">
              <NavItems role={role} onNavigate={() => setOpen(false)} />
            </div>
            <div className="mt-4 border-t border-line pt-4">
              <p className="px-3 text-sm font-semibold tracking-tight text-text">Kafeix</p>
              <p className="mt-1 truncate px-3 text-xs text-muted">{user?.name}</p>
              <button
                type="button"
                onClick={onLogout}
                className="mt-2 flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm text-muted hover:bg-card hover:text-text"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Çıkış yap
              </button>
            </div>
          </aside>
        </div>
      )}

      <div className={collapsed ? 'lg:pl-[76px]' : 'lg:pl-60'}>
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-line bg-ink/95 px-4 backdrop-blur sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="Menüyü aç"
            data-tour="nav"
            className="rounded-md p-2 text-muted hover:bg-surface hover:text-text lg:hidden"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
          <p className="truncate text-sm font-medium text-text lg:hidden">{user?.businessName}</p>
          <Select
            aria-label="Şube seç"
            value={branchId}
            onChange={(event) => setBranchId(event.target.value)}
            className="ml-auto h-8 w-auto max-w-[150px] py-0 text-xs sm:ml-0"
          >
            <option value="">Tüm şubeler</option>
            {branches.filter((branch) => branch.isActive).map((branch) => (
              <option key={branch.id} value={branch.id}>{branch.name}</option>
            ))}
          </Select>
          <div className="ml-auto hidden items-center gap-2 text-xs text-muted sm:flex">
            <span className="rounded-md border border-line bg-card px-2 py-1">{roleLabel(role as BusinessRole)}</span>
            <span>{user?.businessName}</span>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Açık temaya geç' : 'Koyu temaya geç'}
            title={theme === 'dark' ? 'Açık temaya geç' : 'Koyu temaya geç'}
            className="rounded-md p-2 text-muted hover:bg-surface hover:text-text"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </header>
        <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}

function roleLabel(role: BusinessRole): string {
  const labels: Record<BusinessRole, string> = {
    owner: 'Sahip',
    manager: 'Yönetici',
    staff: 'Personel',
    kitchen: 'Mutfak/Bar',
  };
  return labels[role] ?? role;
}
