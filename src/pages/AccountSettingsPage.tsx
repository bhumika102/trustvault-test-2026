import { KeyRound, Laptop, Trash2, UserCheck } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiClient, getErrorMessage, setCsrfToken } from '../api/client';
import { useAuth } from '../context/useAuth';
import type { SessionInfo } from '../types/api';
import { formatDateTime } from '../utils/format';

export function AccountSettingsPage() {
  const { user } = useAuth();

  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [sessionError, setSessionError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSuccess, setPwSuccess] = useState<string | null>(null);
  const [savingPw, setSavingPw] = useState(false);

  const loadSessions = useCallback(async () => {
    setLoadingSessions(true);
    try {
      const res = await apiClient.get<{ sessions: SessionInfo[] }>('/auth/sessions');
      setSessions(res.data.sessions);
      setSessionError(null);
    } catch (err) {
      setSessionError(getErrorMessage(err, 'Failed to load active sessions'));
    } finally {
      setLoadingSessions(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function initSessions() {
      try {
        const res = await apiClient.get<{ sessions: SessionInfo[] }>('/auth/sessions');
        if (active) {
          setSessions(res.data.sessions);
          setSessionError(null);
        }
      } catch (err) {
        if (active) {
          setSessionError(getErrorMessage(err, 'Failed to load active sessions'));
        }
      } finally {
        if (active) {
          setLoadingSessions(false);
        }
      }
    }
    void initSessions();
    return () => {
      active = false;
    };
  }, []);

  async function handlePasswordChange(e: FormEvent) {
    e.preventDefault();
    setPwError(null);
    setPwSuccess(null);

    if (newPassword !== confirmPassword) {
      setPwError('New passwords do not match');
      return;
    }

    setSavingPw(true);
    try {
      const res = await apiClient.post<{ message: string; csrfToken: string }>(
        '/auth/change-password',
        {
          currentPassword,
          newPassword,
        },
      );
      setCsrfToken(res.data.csrfToken);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwSuccess(res.data.message);
      await loadSessions();
    } catch (err) {
      setPwError(getErrorMessage(err, 'Failed to update password'));
    } finally {
      setSavingPw(false);
    }
  }

  async function handleRevokeSession(sessionId: string) {
    try {
      await apiClient.delete(`/auth/sessions/${sessionId}`);
      await loadSessions();
    } catch (err) {
      setSessionError(getErrorMessage(err, 'Failed to revoke session'));
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="border-b border-[#D9D2C6] pb-5">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#5B5850]">
          Identity &amp; Sessions
        </p>
        <h1 className="mt-1 font-serif text-3xl font-medium text-[#20201E]">
          Account Settings
        </h1>
        <p className="mt-1 text-sm text-[#5B5850]">
          Manage your account profile, password credentials, and active server-side sessions.
        </p>
      </div>

      {/* Profile */}
      <section className="rounded-sm border border-[#D9D2C6] bg-[#FAF7F0] p-6">
        <div className="flex items-center gap-2.5 border-b border-[#D9D2C6] pb-3.5">
          <UserCheck className="h-4 w-4 text-[#C56842]" />
          <h2 className="font-serif text-xl font-medium text-[#20201E]">Profile Details</h2>
        </div>
        <dl className="mt-4 grid gap-4 sm:grid-cols-2 text-sm">
          <div>
            <dt className="text-xs uppercase tracking-wider text-[#5B5850]">Name</dt>
            <dd className="mt-1 font-medium text-[#20201E]">{user?.name}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wider text-[#5B5850]">Email</dt>
            <dd className="mt-1 font-medium text-[#20201E]">{user?.email}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wider text-[#5B5850]">Role</dt>
            <dd className="mt-1 font-mono text-xs text-[#20201E]">{user?.role}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wider text-[#5B5850]">
              Account Created
            </dt>
            <dd className="mt-1 font-mono text-xs text-[#20201E]">
              {user?.createdAt ? formatDateTime(user.createdAt) : '—'}
            </dd>
          </div>
        </dl>
      </section>

      {/* Password */}
      <form
        onSubmit={handlePasswordChange}
        className="rounded-sm border border-[#D9D2C6] bg-[#FAF7F0] p-6 space-y-4"
      >
        <div className="flex items-center gap-2.5 border-b border-[#D9D2C6] pb-3.5">
          <KeyRound className="h-4 w-4 text-[#C56842]" />
          <h2 className="font-serif text-xl font-medium text-[#20201E]">Change Password</h2>
        </div>
        <p className="text-xs text-[#5B5850]">
          Changing your password revokes all other active sessions on your account.
        </p>

        {pwError && (
          <div
            role="alert"
            className="rounded-sm border border-[#A43B2E]/35 bg-[#A43B2E]/10 px-4 py-3 text-sm text-[#8F3025]"
          >
            {pwError}
          </div>
        )}

        {pwSuccess && (
          <div className="rounded-sm border border-[#89917A]/45 bg-[#89917A]/15 px-4 py-3 text-sm text-[#3F4635]">
            {pwSuccess}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label
              htmlFor="cur-pw"
              className="block text-xs font-semibold uppercase tracking-wider text-[#20201E]"
            >
              Current Password
            </label>
            <input
              id="cur-pw"
              type="password"
              required
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="mt-1.5 w-full rounded-sm border border-[#D9D2C6] bg-[#F5F1E8] px-3 py-2 text-sm text-[#20201E] focus:border-[#C56842] focus:bg-[#FAF7F0] focus:outline-none"
            />
          </div>
          <div>
            <label
              htmlFor="new-pw"
              className="block text-xs font-semibold uppercase tracking-wider text-[#20201E]"
            >
              New Password
            </label>
            <input
              id="new-pw"
              type="password"
              required
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="mt-1.5 w-full rounded-sm border border-[#D9D2C6] bg-[#F5F1E8] px-3 py-2 text-sm text-[#20201E] focus:border-[#C56842] focus:bg-[#FAF7F0] focus:outline-none"
            />
          </div>
          <div>
            <label
              htmlFor="conf-pw"
              className="block text-xs font-semibold uppercase tracking-wider text-[#20201E]"
            >
              Confirm New
            </label>
            <input
              id="conf-pw"
              type="password"
              required
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="mt-1.5 w-full rounded-sm border border-[#D9D2C6] bg-[#F5F1E8] px-3 py-2 text-sm text-[#20201E] focus:border-[#C56842] focus:bg-[#FAF7F0] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex justify-end border-t border-[#D9D2C6] pt-4">
          <button
            type="submit"
            disabled={savingPw}
            className="rounded-sm bg-[#C56842] px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[#FAF7F0] hover:bg-[#AF5834] disabled:opacity-50 transition-colors"
          >
            {savingPw ? 'Updating...' : 'Update Password'}
          </button>
        </div>
      </form>

      {/* Active Sessions */}
      <section className="rounded-sm border border-[#D9D2C6] bg-[#FAF7F0] overflow-hidden">
        <div className="flex items-center gap-2.5 border-b border-[#D9D2C6] px-6 py-4">
          <Laptop className="h-4 w-4 text-[#C56842]" />
          <h2 className="font-serif text-xl font-medium text-[#20201E]">Active Sessions</h2>
        </div>

        {sessionError && (
          <div className="m-4 rounded-sm border border-[#A43B2E]/35 bg-[#A43B2E]/10 px-4 py-3 text-sm text-[#8F3025]">
            {sessionError}
          </div>
        )}

        {loadingSessions ? (
          <div className="p-6 text-sm text-[#5B5850]">Loading active sessions...</div>
        ) : sessions.length === 0 ? (
          <div className="p-6 text-sm text-[#5B5850]">No active sessions found.</div>
        ) : (
          <ul className="divide-y divide-[#D9D2C6]">
            {sessions.map((s) => (
              <li
                key={s.id}
                className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="text-xs space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-medium text-[#20201E]">
                      {s.ipAddress || 'Unknown IP'}
                    </span>
                    {s.isCurrent && (
                      <span className="rounded-sm border border-[#89917A]/45 bg-[#89917A]/15 px-2 py-0.5 text-[11px] font-medium text-[#3F4635]">
                        Current Session
                      </span>
                    )}
                  </div>
                  <p className="truncate text-[#5B5850]">
                    {s.userAgent || 'Unknown client'}
                  </p>
                  <p className="font-mono text-[11px] text-[#5B5850]">
                    Last active: {formatDateTime(s.lastAccessedAt)} · Expires:{' '}
                    {formatDateTime(s.expiresAt)}
                  </p>
                </div>
                {!s.isCurrent && (
                  <button
                    type="button"
                    onClick={() => void handleRevokeSession(s.id)}
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-sm border border-[#A43B2E]/35 bg-[#A43B2E]/10 px-3 py-1.5 text-xs font-medium text-[#8F3025] hover:bg-[#A43B2E]/20 transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Revoke</span>
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
