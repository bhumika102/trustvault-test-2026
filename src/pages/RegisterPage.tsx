import { Check, ShieldCheck, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { getErrorMessage } from '../api/client';
import { useAuth } from '../context/useAuth';

export function RegisterPage() {
  const { user, register } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    return <Navigate to="/dashboard" replace />;
  }

  const passwordChecks = [
    { label: 'At least 10 characters', ok: password.length >= 10 },
    { label: 'Uppercase letter (A–Z)', ok: /[A-Z]/.test(password) },
    { label: 'Lowercase letter (a–z)', ok: /[a-z]/.test(password) },
    { label: 'Number (0–9)', ok: /[0-9]/.test(password) },
    { label: 'Special character', ok: /[^A-Za-z0-9]/.test(password) },
  ];

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    if (!passwordChecks.every((c) => c.ok)) {
      setError('Password does not meet all policy requirements');
      return;
    }

    setSubmitting(true);
    try {
      await register(name, email, password);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(getErrorMessage(err, 'Registration failed'));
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
            Create your account
          </h1>
          <p className="mt-1.5 text-sm text-[#5B5850]">
            Register to store and share confidential documents.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-sm border border-[#D9D2C6] bg-[#FAF7F0] p-6 sm:p-7 space-y-4"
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
              htmlFor="reg-name"
              className="block text-xs font-semibold uppercase tracking-wider text-[#20201E]"
            >
              Full Name
            </label>
            <input
              id="reg-name"
              type="text"
              required
              minLength={2}
              maxLength={120}
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1.5 w-full rounded-sm border border-[#D9D2C6] bg-[#F5F1E8] px-3.5 py-2.5 text-sm text-[#20201E] placeholder-[#8E897F] focus:border-[#C56842] focus:bg-[#FAF7F0] focus:outline-none transition-colors"
              placeholder="Alice Vance"
            />
          </div>

          <div>
            <label
              htmlFor="reg-email"
              className="block text-xs font-semibold uppercase tracking-wider text-[#20201E]"
            >
              Email Address
            </label>
            <input
              id="reg-email"
              type="email"
              required
              maxLength={254}
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1.5 w-full rounded-sm border border-[#D9D2C6] bg-[#F5F1E8] px-3.5 py-2.5 text-sm text-[#20201E] placeholder-[#8E897F] focus:border-[#C56842] focus:bg-[#FAF7F0] focus:outline-none transition-colors"
              placeholder="alice@company.com"
            />
          </div>

          <div>
            <label
              htmlFor="reg-password"
              className="block text-xs font-semibold uppercase tracking-wider text-[#20201E]"
            >
              Password
            </label>
            <input
              id="reg-password"
              type="password"
              required
              maxLength={128}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 w-full rounded-sm border border-[#D9D2C6] bg-[#F5F1E8] px-3.5 py-2.5 text-sm text-[#20201E] focus:border-[#C56842] focus:bg-[#FAF7F0] focus:outline-none transition-colors"
            />
            <ul className="mt-2.5 grid grid-cols-1 gap-1 text-xs">
              {passwordChecks.map((check) => (
                <li
                  key={check.label}
                  className={`flex items-center gap-1.5 ${
                    check.ok ? 'text-[#3F4635] font-medium' : 'text-[#5B5850]'
                  }`}
                >
                  {check.ok ? (
                    <Check className="h-3.5 w-3.5 text-[#89917A]" />
                  ) : (
                    <X className="h-3.5 w-3.5 text-[#8E897F]" />
                  )}
                  <span>{check.label}</span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <label
              htmlFor="reg-confirm"
              className="block text-xs font-semibold uppercase tracking-wider text-[#20201E]"
            >
              Confirm Password
            </label>
            <input
              id="reg-confirm"
              type="password"
              required
              maxLength={128}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="mt-1.5 w-full rounded-sm border border-[#D9D2C6] bg-[#F5F1E8] px-3.5 py-2.5 text-sm text-[#20201E] focus:border-[#C56842] focus:bg-[#FAF7F0] focus:outline-none transition-colors"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-sm bg-[#C56842] px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-[#FAF7F0] hover:bg-[#AF5834] disabled:opacity-50 transition-colors duration-150"
          >
            {submitting ? 'Creating account...' : 'Create Account'}
          </button>
        </form>

        <p className="mt-5 text-center text-sm text-[#5B5850]">
          Already have an account?{' '}
          <Link
            to="/login"
            className="font-semibold text-[#C56842] hover:text-[#AF5834] underline underline-offset-4"
          >
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
