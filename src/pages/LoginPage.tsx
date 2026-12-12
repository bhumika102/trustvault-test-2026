import { ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { getErrorMessage } from '../api/client';
import { useAuth } from '../context/useAuth';

export function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from || '/dashboard';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    return <Navigate to={from} replace />;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email, password);
      navigate(from, { replace: true });
    } catch (err) {
      setError(getErrorMessage(err, 'Invalid email or password'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F5F1E8] flex flex-col justify-center px-4 py-12">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-8 text-center">
          <Link to="/" className="inline-flex items-center gap-2 text-[#20201E]">
            <ShieldCheck className="h-6 w-6 text-[#C56842]" />
            <span className="font-serif text-2xl font-semibold tracking-tight">
              TrustVault
            </span>
          </Link>
          <h1 className="mt-5 font-serif text-3xl font-medium text-[#20201E]">
            Sign in to your vault
          </h1>
          <p className="mt-1.5 text-sm text-[#5B5850]">
            Enter your credentials to start an authenticated session.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-sm border border-[#D9D2C6] bg-[#FAF7F0] p-6 sm:p-7 space-y-5"
        >
          {error && (
            <div
              role="alert"
              className="rounded-sm border border-[#A43B2E]/35 bg-[#A43B2E]/10 px-4 py-3 text-sm text-[#8F3025]"
            >
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="login-email"
              className="block text-xs font-semibold uppercase tracking-wider text-[#20201E]"
            >
              Email Address
            </label>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-2 w-full rounded-sm border border-[#D9D2C6] bg-[#F5F1E8] px-3.5 py-2.5 text-sm text-[#20201E] placeholder-[#8E897F] focus:border-[#C56842] focus:bg-[#FAF7F0] focus:outline-none transition-colors"
              placeholder="alice@company.com"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-xs font-semibold uppercase tracking-wider text-[#20201E]"
            >
              Password
            </label>
            <input
              id="login-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-2 w-full rounded-sm border border-[#D9D2C6] bg-[#F5F1E8] px-3.5 py-2.5 text-sm text-[#20201E] placeholder-[#8E897F] focus:border-[#C56842] focus:bg-[#FAF7F0] focus:outline-none transition-colors"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-sm bg-[#C56842] px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-[#FAF7F0] hover:bg-[#AF5834] disabled:opacity-50 transition-colors duration-150"
          >
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <p className="mt-5 text-center text-sm text-[#5B5850]">
          Need an account?{' '}
          <Link
            to="/register"
            className="font-semibold text-[#C56842] hover:text-[#AF5834] underline underline-offset-4"
          >
            Register
          </Link>
        </p>
      </div>
    </div>
  );
}
