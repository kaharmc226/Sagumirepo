import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, Clock, Loader2, Lock } from 'lucide-react';
import { loginOwner, parseApiError } from '../lib/api';
import { getOwnerToken, setOwnerSession } from '../lib/auth';
import { useCart } from '../lib/CartContext';
import { Button, Card, Input } from '../components/ui';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function AdminLoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { showToast } = useCart();

  const redirectTo = location.state?.from || '/admin';
  const existingToken = getOwnerToken();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (existingToken) {
    return <Navigate to={redirectTo} replace />;
  }

  function clearError(field) {
    if (formError) setFormError('');
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  async function handleSubmit(e) {
    e.preventDefault();

    const trimmedEmail = email.trim();
    const nextErrors = {};

    if (!trimmedEmail) {
      nextErrors.email = 'Email wajib diisi.';
    } else if (!EMAIL_REGEX.test(trimmedEmail)) {
      nextErrors.email = 'Format email tidak valid.';
    }

    if (!password) {
      nextErrors.password = 'Password wajib diisi.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setFormError('');
      return;
    }

    setSubmitting(true);
    setFieldErrors({});
    setFormError('');

    try {
      const result = await loginOwner({ email: trimmedEmail, password });
      setOwnerSession(result.token, result.user);
      showToast('Login Owner berhasil');
      navigate(redirectTo, { replace: true });
    } catch (err) {
      const parsed = parseApiError(err);
      if (Object.keys(parsed.fieldErrors).length > 0) {
        setFieldErrors(parsed.fieldErrors);
      }
      setFormError(parsed.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-md py-8">
      <Card className="space-y-5 p-6">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-sagumi-100 text-sagumi-700">
            <Lock className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-lg font-bold text-stone-900">Login Owner Sagumi</h1>
            <p className="text-xs text-stone-500">Dashboard Antrian FIFO &amp; Analytics</p>
          </div>
        </div>

        {location.state?.reason === 'expired' && !formError && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"
          >
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <span>Sesi login Anda telah berakhir. Silakan masuk kembali.</span>
          </div>
        )}

        {formError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{formError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <Input
            id="owner-email"
            name="email"
            label="Email Owner"
            type="email"
            autoComplete="email"
            disabled={submitting}
            value={email}
            error={fieldErrors.email}
            onChange={(e) => {
              setEmail(e.target.value);
              clearError('email');
            }}
            placeholder="owner@sagumi.id"
          />
          <Input
            id="owner-password"
            name="password"
            label="Password"
            type="password"
            autoComplete="current-password"
            disabled={submitting}
            value={password}
            error={fieldErrors.password}
            onChange={(e) => {
              setPassword(e.target.value);
              clearError('password');
            }}
            placeholder="••••••••"
          />
          <Button type="submit" className="w-full" size="lg" disabled={submitting}>
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Memverifikasi...</span>
              </>
            ) : (
              <span>Masuk Dashboard</span>
            )}
          </Button>
        </form>
      </Card>
    </div>
  );
}
