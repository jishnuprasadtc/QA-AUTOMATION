import { useMemo, useState } from 'react';
import {
  Users,
  Search,
  RefreshCw,
  ExternalLink,
  Mail,
  Phone,
  CheckCircle2,
  AlertCircle,
  Clock,
} from 'lucide-react';

export interface RegisteredUserDisplayRow {
  uid: string;
  displayName: string;
  email: string;
  mobile: string;
  provider: 'google' | 'password';
  alertEmail: string;
  autoEmailEnabled: boolean;
  lastAlertSentAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface UsersTableViewProps {
  users: RegisteredUserDisplayRow[];
  isLoading: boolean;
  error: string | null;
  currentUserEmail: string;
  onRefresh: () => void;
}

const FIRESTORE_USERS_CONSOLE_URL =
  'https://console.firebase.google.com/project/gen-lang-client-0713542187/firestore/databases/ai-studio-qaaimentor-2bb091bc-9c81-4058-8698-c18b66327c49/data/~2Fusers';

function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function UsersTableView({
  users,
  isLoading,
  error,
  currentUserEmail,
  onRefresh,
}: UsersTableViewProps) {
  const [search, setSearch] = useState('');

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.alertEmail.toLowerCase().includes(q) ||
        u.mobile.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q)
    );
  }, [users, search]);

  const googleCount = users.filter((u) => u.provider === 'google').length;
  const passwordCount = users.filter((u) => u.provider === 'password').length;

  return (
    <main className="flex-1 overflow-y-auto bg-[#FAFAF9]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#F97316]">
              <Users className="w-3.5 h-3.5" />
              <span>Admin Directory · Registered Users</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#18181B]">
              Registered Users
            </h1>
            <p className="text-sm text-zinc-600">
              View everyone registered in QA AI Mentor, including their email, login method, alert preferences, and activity dates.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={onRefresh}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#18181B] bg-white border border-stone-200 rounded-lg hover:bg-stone-50 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <a
              href={FIRESTORE_USERS_CONSOLE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#3730A3] rounded-lg hover:bg-[#312E81] transition-colors"
            >
              <span>Open in Firebase Console</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white border border-stone-200 rounded-xl p-4">
            <p className="text-xs font-medium text-zinc-500">Total Registered Users</p>
            <p className="mt-1 font-mono text-2xl font-bold text-[#18181B] tabular-nums">
              {users.length}
            </p>
          </div>
          <div className="bg-white border border-stone-200 rounded-xl p-4">
            <p className="text-xs font-medium text-zinc-500">Google Cloud Accounts</p>
            <p className="mt-1 font-mono text-2xl font-bold text-[#10B981] tabular-nums">
              {googleCount}
            </p>
            {passwordCount > 0 && (
              <p className="text-[11px] text-zinc-500 mt-0.5">
                + {passwordCount} local password account{passwordCount === 1 ? '' : 's'}
              </p>
            )}
          </div>
          <div className="bg-white border border-stone-200 rounded-xl p-4">
            <p className="text-xs font-medium text-zinc-500">Auto-Mail Alerts Active</p>
            <p className="mt-1 font-mono text-2xl font-bold text-[#3730A3] tabular-nums">
              {users.filter((u) => u.autoEmailEnabled).length}
            </p>
          </div>
        </div>

        {/* Search + Table Card */}
        <section className="bg-white border border-stone-200 rounded-xl overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name, email, mobile, or ID..."
                className="w-full pl-8 pr-3 py-2 text-xs bg-[#FAFAF9] border border-stone-200 rounded-lg text-[#18181B] placeholder:text-zinc-400 focus:outline-none focus:bg-white focus:border-[#3730A3]"
              />
            </div>
            <span className="text-xs text-zinc-500 font-mono tabular-nums">
              Showing {filteredUsers.length} of {users.length}
            </span>
          </div>

          {error && (
            <div className="m-4 flex items-start gap-2.5 p-3.5 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#EF4444]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {isLoading && users.length === 0 ? (
            <div className="p-8 text-center text-sm text-zinc-500">
              Loading registered users...
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="p-8 text-center space-y-1.5">
              <p className="text-sm font-medium text-[#18181B]">No matching users found</p>
              <p className="text-xs text-zinc-500">
                Users appear here automatically as soon as they register or sign in with Google.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 bg-[#FAFAF9] text-[11px] font-semibold text-zinc-500 uppercase tracking-wider">
                    <th className="py-3 px-4">User</th>
                    <th className="py-3 px-4">Login Email &amp; Mobile</th>
                    <th className="py-3 px-4">Account Type</th>
                    <th className="py-3 px-4">Alert Email</th>
                    <th className="py-3 px-4">Auto-Mail</th>
                    <th className="py-3 px-4">Registered</th>
                    <th className="py-3 px-4">Last Active</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 text-xs">
                  {filteredUsers.map((u) => {
                    const isSelf = u.email.toLowerCase() === currentUserEmail.toLowerCase();
                    return (
                      <tr key={u.uid} className="hover:bg-[#FAFAF9]/80 transition-colors">
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-[#18181B] flex items-center gap-1.5">
                            <span>{u.displayName}</span>
                            {isSelf && (
                              <span className="text-[10px] font-mono font-semibold text-[#3730A3] bg-[#3730A3]/10 px-1.5 py-0.5 rounded">
                                Admin
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-[11px] text-zinc-400 mt-0.5 max-w-[180px] truncate" title={u.uid}>
                            {u.uid}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-mono text-[#18181B]">{u.email}</div>
                          {u.mobile && (
                            <div className="inline-flex items-center gap-1 text-[11px] text-zinc-500 mt-0.5 font-mono">
                              <Phone className="w-3 h-3 text-zinc-400" />
                              <span>{u.mobile}</span>
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {u.provider === 'google' ? (
                            <span className="text-xs font-medium text-[#10B981]">
                              Google · Cloud
                            </span>
                          ) : (
                            <span className="text-xs font-medium text-zinc-600">
                              Email &amp; Password
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="inline-flex items-center gap-1.5 font-mono text-zinc-700">
                            <Mail className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                            <span>{u.alertEmail}</span>
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          {u.autoEmailEnabled ? (
                            <span className="inline-flex items-center gap-1 font-medium text-[#10B981]">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>ON</span>
                            </span>
                          ) : (
                            <span className="text-zinc-400 font-medium">OFF</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-zinc-600 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3 text-zinc-400" />
                            {formatDateTime(u.createdAt)}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-zinc-600 whitespace-nowrap">
                          {formatDateTime(u.updatedAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
