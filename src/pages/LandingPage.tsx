import {
  ArrowRight,
  Eye,
  History,
  LockKeyhole,
  ShieldCheck,
  UserX,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/useAuth';

const ARCHITECTURE_CONTROLS = [
  {
    index: '01',
    icon: LockKeyhole,
    title: 'Private Server-Side Storage',
    description:
      'Uploaded files are validated by byte signatures, assigned generated storage keys, and streamed strictly through authenticated endpoints—never public buckets.',
  },
  {
    index: '02',
    icon: Eye,
    title: 'Enforced VIEW vs DOWNLOAD',
    description:
      'Recipients granted VIEW-only permission can inspect documents inline while download endpoints enforce HTTP 403 on the server.',
  },
  {
    index: '03',
    icon: UserX,
    title: 'Immediate Access Revocation',
    description:
      'Revoking a share invalidates database authorization immediately with no-store response headers and zero long-lived presigned URLs.',
  },
  {
    index: '04',
    icon: History,
    title: 'Hash-Chained Audit Ledger',
    description:
      'Authentication, file access, sharing changes, and access denials are appended inside database transactions linked by SHA-256 hashes.',
  },
];

export function LandingPage() {
  const { user } = useAuth();

  return (
    <div className="min-h-screen bg-[#F5F1E8] text-[#20201E] flex flex-col">
      <header className="border-b border-[#D9D2C6] bg-[#FAF7F0]">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-[#C56842]" />
            <span className="font-serif text-xl font-semibold tracking-tight text-[#20201E]">
              TrustVault
            </span>
          </Link>

          <div className="flex items-center gap-3">
            {user ? (
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-2 rounded-sm bg-[#C56842] px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[#FAF7F0] hover:bg-[#AF5834] transition-colors duration-150"
              >
                <span>Open Dashboard</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="rounded-sm px-3.5 py-2 text-xs font-semibold uppercase tracking-wider text-[#20201E] hover:bg-[#EDE7DA] transition-colors duration-150"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className="rounded-sm bg-[#20201E] px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[#F5F1E8] hover:bg-[#333330] transition-colors duration-150"
                >
                  Create Account
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">
        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-12 lg:items-end border-b border-[#D9D2C6] pb-12">
            <div className="lg:col-span-8">
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-[#C56842]">
                Confidential Document Architecture
              </p>
              <h1 className="mt-4 font-serif text-4xl font-medium leading-[1.12] tracking-tight text-[#20201E] sm:text-5xl lg:text-[3.25rem]">
                Private document sharing governed by server-side truth.
              </h1>
              <p className="mt-5 max-w-2xl text-base leading-relaxed text-[#5B5850] sm:text-lg">
                TrustVault combines Argon2id authentication, HttpOnly server-side sessions,
                per-request database authorization, immediate share revocation, and a
                SHA-256 hash-chained audit ledger.
              </p>
            </div>

            <div className="lg:col-span-4 flex flex-col sm:flex-row lg:flex-col gap-3">
              {user ? (
                <Link
                  to="/dashboard"
                  className="inline-flex items-center justify-center gap-2 rounded-sm bg-[#C56842] px-6 py-3 text-xs font-semibold uppercase tracking-wider text-[#FAF7F0] hover:bg-[#AF5834] transition-colors duration-150"
                >
                  <span>Continue to Workspace</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              ) : (
                <>
                  <Link
                    to="/register"
                    className="inline-flex items-center justify-center gap-2 rounded-sm bg-[#C56842] px-6 py-3 text-xs font-semibold uppercase tracking-wider text-[#FAF7F0] hover:bg-[#AF5834] transition-colors duration-150"
                  >
                    <span>Create an Account</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link
                    to="/login"
                    className="inline-flex items-center justify-center rounded-sm border border-[#D9D2C6] bg-[#FAF7F0] px-6 py-3 text-xs font-semibold uppercase tracking-wider text-[#20201E] hover:bg-[#EDE7DA] transition-colors duration-150"
                  >
                    <span>Sign In</span>
                  </Link>
                </>
              )}
            </div>
          </div>

          <div className="mt-12 grid gap-5 sm:grid-cols-2">
            {ARCHITECTURE_CONTROLS.map((control) => {
              const Icon = control.icon;
              return (
                <article
                  key={control.title}
                  className="rounded-sm border border-[#D9D2C6] bg-[#FAF7F0] p-6 sm:p-7"
                >
                  <div className="flex items-center justify-between border-b border-[#D9D2C6] pb-4">
                    <span className="font-mono text-xs tracking-widest text-[#5B5850]">
                      {control.index}
                    </span>
                    <Icon className="h-4 w-4 text-[#C56842]" />
                  </div>
                  <h2 className="mt-5 font-serif text-xl font-medium text-[#20201E]">
                    {control.title}
                  </h2>
                  <p className="mt-2.5 text-sm leading-relaxed text-[#5B5850]">
                    {control.description}
                  </p>
                </article>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="border-t border-[#D9D2C6] bg-[#FAF7F0] py-6">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 text-xs text-[#5B5850] sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <span className="font-serif text-sm text-[#20201E]">TrustVault</span>
          <span>Server-enforced document sharing · PostgreSQL + Express + React</span>
        </div>
      </footer>
    </div>
  );
}
