import {
  FileText,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Share2,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/useAuth';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/documents', label: 'My Documents', icon: FileText },
  { to: '/shared', label: 'Shared With Me', icon: Share2 },
  { to: '/upload', label: 'Upload Document', icon: Upload },
  { to: '/audit', label: 'Audit History', icon: History },
  { to: '/settings', label: 'Account Settings', icon: Settings },
];

export function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await logout();
      navigate('/login');
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F5F1E8] text-[#20201E] flex">
      {/* Desktop Obsidian Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col bg-[#20201E] text-[#F5F1E8] border-r border-[#2E2E2A]">
        <div className="flex h-16 items-center gap-2.5 border-b border-[#31312D] px-6">
          <ShieldCheck className="h-5 w-5 text-[#C56842]" />
          <Link
            to="/dashboard"
            className="font-serif text-xl font-semibold tracking-tight text-[#F5F1E8]"
          >
            TrustVault
          </Link>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-5" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-sm border-l-2 px-3.5 py-2.5 text-sm font-medium transition-colors duration-150 ${
                    isActive
                      ? 'border-[#C56842] bg-[#2B2B28] text-[#F5F1E8]'
                      : 'border-transparent text-[#C7C1B6] hover:bg-[#282825] hover:text-[#F5F1E8]'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isActive ? 'text-[#C56842]' : 'text-[#8E897F]'
                      }`}
                    />
                    <span>{item.label}</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-[#31312D] p-4 space-y-3">
          <div className="rounded-sm border border-[#343430] bg-[#272724] px-3 py-2.5">
            <p className="truncate text-sm font-medium text-[#F5F1E8]">{user?.name}</p>
            <p className="truncate text-xs text-[#A8A297]">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="flex w-full items-center justify-center gap-2 rounded-sm border border-[#3C3C37] bg-transparent px-3 py-2 text-xs font-medium uppercase tracking-wider text-[#E2DDD3] hover:bg-[#2B2B28] hover:text-white disabled:opacity-50 transition-colors duration-150"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>{loggingOut ? 'Signing out...' : 'Sign out'}</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-[#20201E]/60"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-72 flex-col bg-[#20201E] text-[#F5F1E8] border-r border-[#31312D]">
            <div className="flex h-16 items-center justify-between border-b border-[#31312D] px-5">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-[#C56842]" />
                <span className="font-serif text-xl font-semibold text-[#F5F1E8]">
                  TrustVault
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-sm p-1.5 text-[#A8A297] hover:bg-[#2B2B28] hover:text-[#F5F1E8]"
                aria-label="Close navigation menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="flex-1 space-y-1 px-3 py-4" aria-label="Mobile navigation">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-3 rounded-sm border-l-2 px-3.5 py-2.5 text-sm font-medium transition-colors duration-150 ${
                        isActive
                          ? 'border-[#C56842] bg-[#2B2B28] text-[#F5F1E8]'
                          : 'border-transparent text-[#C7C1B6] hover:bg-[#282825] hover:text-[#F5F1E8]'
                      }`
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>

            <div className="border-t border-[#31312D] p-4 space-y-3">
              <div className="rounded-sm border border-[#343430] bg-[#272724] px-3 py-2">
                <p className="truncate text-sm font-medium text-[#F5F1E8]">{user?.name}</p>
                <p className="truncate text-xs text-[#A8A297]">{user?.email}</p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                className="flex w-full items-center justify-center gap-2 rounded-sm border border-[#3C3C37] px-3 py-2 text-xs font-medium uppercase tracking-wider text-[#E2DDD3] hover:bg-[#2B2B28]"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>{loggingOut ? 'Signing out...' : 'Sign out'}</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Workspace */}
      <div className="flex flex-1 flex-col min-w-0">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-[#D9D2C6] bg-[#FAF7F0] px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 lg:hidden">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-sm border border-[#D9D2C6] bg-[#F5F1E8] p-2 text-[#20201E] hover:bg-[#EDE7DA] transition-colors"
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <Link
              to="/dashboard"
              className="font-serif text-lg font-semibold text-[#20201E]"
            >
              TrustVault
            </Link>
          </div>

          <div className="hidden lg:flex items-center gap-2 text-xs text-[#5B5850]">
            <span className="font-mono uppercase tracking-wider text-[#20201E]">
              {user?.role ?? 'USER'}
            </span>
            <span aria-hidden="true">·</span>
            <span>{user?.email}</span>
          </div>

          <div className="flex items-center gap-3">
            <Link
              to="/upload"
              className="inline-flex items-center gap-1.5 rounded-sm bg-[#C56842] px-3.5 py-2 text-xs font-semibold tracking-wide text-[#FAF7F0] hover:bg-[#AF5834] transition-colors duration-150"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Upload</span>
            </Link>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-8 max-w-6xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
