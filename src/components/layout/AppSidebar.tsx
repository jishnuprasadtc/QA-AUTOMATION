import { useEffect } from 'react';
import {
  BookOpen,
  Bot,
  ClipboardCheck,
  ClipboardList,
  Clapperboard,
  FileCode2,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Sparkles,
  Table2,
  Users,
  X,
} from 'lucide-react';
import type { MentorTab, WorkspaceView } from '../../types/qa';

interface AppSidebarProps {
  open: boolean;
  onClose: () => void;
  workspaceView: WorkspaceView;
  mentorTab: MentorTab;
  isMentorMinimized: boolean;
  pendingRedmineCount: number;
  isAdminUser: boolean;
  userName: string;
  userEmail: string;
  onNavigate: (target: {
    view: WorkspaceView;
    mentorTab?: MentorTab;
    openMentor?: boolean;
  }) => void;
  onSignOut: () => void;
}

export function AppSidebar({
  open,
  onClose,
  workspaceView,
  mentorTab,
  isMentorMinimized,
  pendingRedmineCount,
  isAdminUser,
  userName,
  userEmail,
  onNavigate,
  onSignOut,
}: AppSidebarProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const handleSelect = (target: {
    view: WorkspaceView;
    mentorTab?: MentorTab;
    openMentor?: boolean;
  }) => {
    onNavigate(target);
    onClose();
  };

  const navItemClass = (active: boolean) =>
    `w-full flex items-center justify-between gap-2.5 px-3 py-2 min-h-[38px] rounded-lg text-[13px] transition-colors cursor-pointer whitespace-nowrap ${
      active
        ? 'bg-[#EEF2FF] text-[#3730A3] font-semibold'
        : 'text-zinc-600 hover:text-[#18181B] hover:bg-stone-100/80 font-medium'
    }`;

  const sidebarContent = (
    <div className="h-full flex flex-col bg-white border-r border-stone-200 select-none">
      {/* Brand */}
      <div className="h-14 px-4 flex items-center justify-between border-b border-stone-200/80 shrink-0">
        <button
          type="button"
          onClick={() => handleSelect({ view: 'dashboard' })}
          className="font-display text-[15px] font-bold tracking-tight text-[#3730A3] whitespace-nowrap cursor-pointer"
        >
          QA AI Mentor
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close navigation menu"
          className="lg:hidden min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-md text-zinc-500 hover:text-[#18181B] hover:bg-stone-100 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation Groups */}
      <nav aria-label="Workspace navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        <div className="space-y-1">
          <p className="px-3 pb-1 text-[11px] font-semibold text-zinc-400">Workspace</p>
          <button
            type="button"
            onClick={() => handleSelect({ view: 'dashboard' })}
            className={navItemClass(workspaceView === 'dashboard')}
          >
            <span className="inline-flex items-center gap-2.5 min-w-0">
              <LayoutDashboard className="w-4 h-4 shrink-0" />
              <span className="truncate">Dashboard</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleSelect({ view: 'testsuites' })}
            className={navItemClass(workspaceView === 'testsuites')}
          >
            <span className="inline-flex items-center gap-2.5 min-w-0">
              <ClipboardList className="w-4 h-4 shrink-0" />
              <span className="truncate">Test Suites &amp; Runs</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleSelect({ view: 'redmine' })}
            className={navItemClass(workspaceView === 'redmine')}
          >
            <span className="inline-flex items-center gap-2.5 min-w-0">
              <ListChecks className="w-4 h-4 shrink-0" />
              <span className="truncate">Redmine Issues</span>
            </span>
            {pendingRedmineCount > 0 && (
              <span className="font-mono text-[11px] font-semibold text-[#C2410C] tabular-nums">
                {pendingRedmineCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() =>
              handleSelect({
                view: 'sheets',
                mentorTab:
                  mentorTab === 'media' || mentorTab === 'pwdocs' || mentorTab === 'agent'
                    ? 'review'
                    : mentorTab,
              })
            }
            className={navItemClass(
              workspaceView === 'sheets' &&
                mentorTab !== 'media' &&
                mentorTab !== 'pwdocs' &&
                mentorTab !== 'agent'
            )}
          >
            <span className="inline-flex items-center gap-2.5 min-w-0">
              <Table2 className="w-4 h-4 shrink-0" />
              <span className="truncate">Sheets QA</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleSelect({ view: 'sheets', mentorTab: 'media', openMentor: true })}
            className={navItemClass(
              workspaceView === 'sheets' && mentorTab === 'media' && !isMentorMinimized
            )}
          >
            <span className="inline-flex items-center gap-2.5 min-w-0">
              <Clapperboard className="w-4 h-4 shrink-0" />
              <span className="truncate">Media &amp; E2E</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleSelect({ view: 'sheets', mentorTab: 'pwdocs', openMentor: true })}
            className={navItemClass(
              workspaceView === 'sheets' && mentorTab === 'pwdocs' && !isMentorMinimized
            )}
          >
            <span className="inline-flex items-center gap-2.5 min-w-0">
              <FileCode2 className="w-4 h-4 shrink-0" />
              <span className="truncate">Playwright Docs</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleSelect({ view: 'sheets', mentorTab: 'agent', openMentor: true })}
            className={navItemClass(
              workspaceView === 'sheets' && mentorTab === 'agent' && !isMentorMinimized
            )}
          >
            <span className="inline-flex items-center gap-2.5 min-w-0">
              <Bot className="w-4 h-4 shrink-0" />
              <span className="truncate">AI Agent</span>
            </span>
          </button>
        </div>

        <div className="space-y-1">
          <p className="px-3 pb-1 text-[11px] font-semibold text-zinc-400">Standards &amp; Learning</p>
          <button
            type="button"
            onClick={() => handleSelect({ view: 'ailab' })}
            className={navItemClass(workspaceView === 'ailab')}
          >
            <span className="inline-flex items-center gap-2.5 min-w-0">
              <Sparkles className="w-4 h-4 shrink-0" />
              <span className="truncate">AI Lab</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleSelect({ view: 'standards' })}
            className={navItemClass(workspaceView === 'standards')}
          >
            <span className="inline-flex items-center gap-2.5 min-w-0">
              <ClipboardCheck className="w-4 h-4 shrink-0" />
              <span className="truncate">QA Hub</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleSelect({ view: 'docs' })}
            className={navItemClass(workspaceView === 'docs')}
          >
            <span className="inline-flex items-center gap-2.5 min-w-0">
              <BookOpen className="w-4 h-4 shrink-0" />
              <span className="truncate">Manual Docs</span>
            </span>
          </button>
        </div>

        {isAdminUser && (
          <div className="space-y-1">
            <p className="px-3 pb-1 text-[11px] font-semibold text-zinc-400">Administration</p>
            <button
              type="button"
              onClick={() => handleSelect({ view: 'users' })}
              className={navItemClass(workspaceView === 'users')}
            >
              <span className="inline-flex items-center gap-2.5 min-w-0">
                <Users className="w-4 h-4 shrink-0" />
                <span className="truncate">Users</span>
              </span>
            </button>
          </div>
        )}
      </nav>

      {/* Account Footer */}
      <div className="p-3 border-t border-stone-200/80 space-y-2 shrink-0 bg-[#FAFAF9]/60">
        <div className="px-2 min-w-0">
          <p className="text-xs font-semibold text-[#18181B] truncate">{userName || userEmail}</p>
          {userEmail && userName && (
            <p className="text-[11px] text-zinc-500 truncate">{userEmail}</p>
          )}
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 min-h-[36px] text-xs font-medium text-zinc-600 hover:text-[#18181B] bg-white border border-stone-200 hover:bg-stone-50 rounded-lg transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent left sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 h-full">{sidebarContent}</aside>

      {/* Mobile & Tablet slide-over drawer */}
      {open && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            aria-hidden="true"
            onClick={onClose}
            className="fixed inset-0 bg-black/35 backdrop-blur-[1px]"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
