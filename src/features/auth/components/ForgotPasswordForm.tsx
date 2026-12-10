import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { supabase } from '@/lib/supabase';
import { forgotPasswordSchema } from '../schemas';

export function ForgotPasswordForm() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Masukkan email yang valid.');
      return;
    }

    setSubmitting(true);
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
        redirectTo: `${window.location.origin}/atur-sandi`,
      });
      if (resetError) {
        setError(resetError.message);
        return;
      }
      setSent(true);
    } finally {
      setSubmitting(false);
    }
  }

  if (sent) {
    return (
      <Alert variant="success" title="Tautan terkirim">
        <p>
          Jika email <strong>{email}</strong> terdaftar, tautan untuk mengatur ulang kata sandi
          telah dikirim ke kotak masuk Anda.
        </p>
        <p className="mt-3">
          <Link to="/masuk" className="font-semibold underline">
            Kembali ke halaman masuk
          </Link>
        </p>
      </Alert>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <FormField label="Email" required error={error ?? undefined}>
        <Input
          name="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </FormField>

      <Button type="submit" size="lg" className="w-full" loading={submitting} loadingText="Mengirim…">
        Kirim tautan atur ulang
      </Button>
    </form>
  );
}
