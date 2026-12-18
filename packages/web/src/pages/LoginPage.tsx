import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Coffee } from 'lucide-react';
import { Button, Card, Field, Input } from '../components/ui';
import { useAuth } from '../lib/auth';
import { errorMessage } from '../lib/api';
import { useToast } from '../lib/toast';

export function LoginPage() {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { login, register } = useAuth();
  const { success } = useToast();
  const navigate = useNavigate();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const user =
        mode === 'login'
          ? await login(email, password)
          : await register({ businessName, name, email, password });
      success(mode === 'login' ? 'Tekrar hoş geldin.' : 'İşletmen oluşturuldu.');
      navigate(user.businessId ? '/' : '/setup', { replace: true });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-ink">
      <div className="relative hidden w-1/2 flex-col justify-between overflow-hidden border-r border-line bg-surface p-12 lg:flex">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent text-on-accent">
            <Coffee className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="text-lg font-semibold tracking-tight">Kafeix</span>
        </div>
        <div className="max-w-md">
          <h1 className="text-3xl font-semibold leading-tight tracking-tight text-text">
            Menün, masaların ve siparişlerin tek yerde.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-muted">
            QR menüyü yayına al, siparişleri mutfağa ilet, gün sonunda rakamları gör. Küçük bir kafeden
            başla, ihtiyacın oldukça büyüt.
          </p>
        </div>
      </div>

      <div className="flex w-full items-center justify-center px-4 py-10 sm:px-8 lg:w-1/2">
        <div className="w-full max-w-md">
          <div className="mb-8 flex items-center gap-2 lg:hidden">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-on-accent">
              <Coffee className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="text-lg font-semibold">Kafeix</span>
          </div>

          <Card className="p-6">
            <div className="mb-6 flex gap-1 rounded-lg bg-surface p-1" role="tablist" aria-label="Giriş yöntemi">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                onClick={() => { setMode('login'); setError(''); }}
                className={`min-h-9 flex-1 rounded-md text-sm ${
                  mode === 'login' ? 'bg-card text-text' : 'text-muted hover:text-text'
                }`}
              >
                Giriş yap
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'register'}
                onClick={() => { setMode('register'); setError(''); }}
                className={`min-h-9 flex-1 rounded-md text-sm ${
                  mode === 'register' ? 'bg-card text-text' : 'text-muted hover:text-text'
                }`}
              >
                İşletme oluştur
              </button>
            </div>

            <form onSubmit={submit} className="flex flex-col gap-4">
              {mode === 'register' && (
                <>
                  <Field label="İşletme adı">
                    <Input
                      value={businessName}
                      onChange={(event) => setBusinessName(event.target.value)}
                      placeholder="Örn. Sokak Kahvesi"
                      autoComplete="organization"
                      required
                      minLength={2}
                    />
                  </Field>
                  <Field label="Adın">
                    <Input
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      placeholder="Ad Soyad"
                      autoComplete="name"
                      required
                      minLength={2}
                    />
                  </Field>
                </>
              )}
              <Field label="E-posta">
                <Input
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="ornek@isletme.com"
                  autoComplete="email"
                  required
                />
              </Field>
              <Field label="Şifre" hint={mode === 'register' ? 'En az 8 karakter.' : undefined}>
                <Input
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  required
                  minLength={mode === 'register' ? 8 : 1}
                />
              </Field>

              {error && <p className="text-sm text-danger">{error}</p>}
              <Button type="submit" loading={busy} className="mt-1 w-full">
                {mode === 'login' ? 'Giriş yap' : 'İşletmeyi oluştur'}
              </Button>
            </form>
          </Card>
          <p className="mt-4 text-center text-xs text-muted">
            Bu bir geliştirme sürümüdür. Gerçek ödeme alınmaz.
          </p>
        </div>
      </div>
    </div>
  );
}
