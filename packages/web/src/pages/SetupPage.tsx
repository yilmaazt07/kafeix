import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { Button, Card, Field, Input, PageHeader } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useToast } from '../lib/toast';

const steps = ['Şube', 'Kategori', 'İlk ürün', 'İlk masa', 'Tamam'];

interface Entity {
  id: string;
}

export function SetupPage() {
  const [step, setStep] = useState(0);
  const [branchId, setBranchId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [code, setCode] = useState('M1');
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const { success } = useToast();

  const branch = useMutation({
    mutationFn: (value: string) =>
      api<Entity>('/branches', {
        method: 'POST',
        body: { name: value, isActive: true },
      }),
    onSuccess: (entity) => {
      setBranchId(entity.id);
      setStep(1);
    },
  });

  const category = useMutation({
    mutationFn: (value: string) =>
      api<Entity>('/categories', {
        method: 'POST',
        body: { name: value, isActive: true, sortOrder: 0 },
      }),
    onSuccess: (entity) => {
      setCategoryId(entity.id);
      setStep(2);
    },
  });

  const product = useMutation({
    mutationFn: (value: { categoryId: string; name: string; price: string }) =>
      api<Entity>('/products', {
        method: 'POST',
        body: {
          categoryId: value.categoryId,
          name: value.name,
          price: value.price,
          availability: 'available',
          sortOrder: 0,
          variants: [],
        },
      }),
    onSuccess: () => setStep(3),
  });

  const table = useMutation({
    mutationFn: (value: { branchId: string; code: string; name: string }) =>
      api<Entity>('/tables', {
        method: 'POST',
        body: { ...value, isActive: true },
      }),
    onSuccess: () => {
      success('Kurulum tamamlandı. Menün hazır.');
      setStep(4);
    },
  });

  const active = [branch, category, product, table][step];
  const submitStep = (event: FormEvent) => {
    event.preventDefault();
    setError('');
    try {
      if (step === 0) branch.mutate(name);
      else if (step === 1) category.mutate(name);
      else if (step === 2) product.mutate({ categoryId, name, price });
      else if (step === 3) table.mutate({ branchId, code, name });
    } catch (cause) {
      setError(errorMessage(cause));
    }
  };

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="İlk kurulum"
        description="İşletmeni kullanmaya başlamak için dört küçük adım. Sonra istediğin yerden düzenleyebilirsin."
      />

      <div className="mb-6 flex items-center gap-2">
        {steps.map((label, index) => (
          <div key={label} className="flex flex-1 items-center gap-2">
            <div
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs ${
                index < step
                  ? 'border-success/50 bg-success/15 text-success'
                  : index === step
                    ? 'border-accent bg-accent/15 text-accent'
                    : 'border-line text-muted'
              }`}
            >
              {index < step ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : index + 1}
            </div>
            {index < steps.length - 1 && <div className="h-px flex-1 bg-line" />}
          </div>
        ))}
      </div>

      <Card className="p-6">
        {step === 4 ? (
          <div className="flex flex-col items-center gap-4 py-8 text-center">
            <CheckCircle2 className="h-10 w-10 text-success" aria-hidden="true" />
            <div>
              <h2 className="text-lg font-semibold">Her şey hazır</h2>
              <p className="mt-1 text-sm text-muted">
                Şube, kategori, ürün ve masa oluşturuldu. QR menüyü masalardan görüntüleyebilirsin.
              </p>
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => navigate('/qr-menu')}>
                QR menüyü gör
              </Button>
              <Button onClick={() => navigate('/')}>Panele git</Button>
            </div>
          </div>
        ) : (
          <form onSubmit={submitStep} className="flex flex-col gap-4">
            <div>
              <p className="text-xs uppercase tracking-wide text-muted">Adım {step + 1} / 4</p>
              <h2 className="mt-1 text-lg font-semibold">{steps[step]}</h2>
            </div>

            {step === 0 && (
              <Field label="Şube adı" hint="Tek yerin var olsa bile bir şube oluşturman gerekir.">
                <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Ana Salon" required />
              </Field>
            )}
            {step === 1 && (
              <Field label="Kategori adı">
                <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Kahveler" required />
              </Field>
            )}
            {step === 2 && (
              <>
                <Field label="Ürün adı">
                  <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Espresso" required />
                </Field>
                <Field label="Fiyat" hint="Örn. 95,00">
                  <Input
                    inputMode="decimal"
                    value={price}
                    onChange={(event) => setPrice(event.target.value)}
                    placeholder="95,00"
                    required
                  />
                </Field>
              </>
            )}
            {step === 3 && (
              <>
                <Field label="Masa kodu" hint="QR bağlantısında kullanılır.">
                  <Input value={code} onChange={(event) => setCode(event.target.value)} required />
                </Field>
                <Field label="Masa adı">
                  <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Masa 1" required />
                </Field>
              </>
            )}

            {error && <p className="text-sm text-danger">{error}</p>}
            <div className="flex justify-between gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => navigate('/')}>
                Kurulumu bitir
              </Button>
              <Button type="submit" loading={active.isPending}>
                Devam et <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </form>
        )}
      </Card>
    </div>
  );
}
