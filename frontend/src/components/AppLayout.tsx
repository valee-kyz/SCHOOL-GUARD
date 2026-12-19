import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { ROLE_LABELS } from "../lib/types";
import { RoleBadge } from "./ui";

function navClass({ isActive }: { isActive: boolean }): string {
  return `flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
    isActive ? "bg-gold-400 text-navy-950" : "text-navy-100 hover:bg-navy-800"
  }`;
}

function desktopNavClass({ isActive }: { isActive: boolean }): string {
  return `rounded-lg px-3 py-2 text-sm font-bold transition-colors ${
    isActive ? "bg-gold-400 text-navy-950" : "text-navy-100 hover:bg-navy-800"
  }`;
}

export default function AppLayout() {
  const { profile, signOut } = useAuth();
  const navigate = useNavigate();

  if (!profile) return null;

  const showLinking = profile.role === "student" || profile.role === "parent";

  const handleSignOut = async () => {
    await signOut();
    navigate("/signin", { replace: true });
  };

  return (
    <div className="flex min-h-screen flex-col bg-navy-50">
      <header className="sticky top-0 z-30 border-b-4 border-gold-400 bg-navy-900 text-white shadow-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <NavLink to="/app" className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gold-400 text-navy-950" aria-hidden="true">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor">
                <path d="M12 2l8 3v6c0 5-3.4 8.9-8 11-4.6-2.1-8-6-8-11V5l8-3zm0 2.2L6 6.5V11c0 3.9 2.6 7.2 6 8.9 3.4-1.7 6-5 6-8.9V6.5l-6-2.3zm-1 4.8h2v3h3v2h-3v3h-2v-3H8v-2h3V9z" />
              </svg>
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-extrabold tracking-tight sm:text-base">
                School<span className="text-gold-400">Guard</span>
              </span>
              <span className="block truncate text-[11px] text-navy-100/80">
                {profile.school?.name ?? "Your school"}
              </span>
            </span>
          </NavLink>

          <div className="hidden items-center gap-2 md:flex">
            <NavLink to="/app" end className={desktopNavClass}>
              Dashboard
            </NavLink>
            {showLinking ? (
              <NavLink to="/link" className={desktopNavClass}>
                Link Codes
              </NavLink>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            <div className="hidden flex-col items-end sm:flex">
              <span className="max-w-[160px] truncate text-xs font-bold text-white">{profile.full_name}</span>
              <span className="text-[11px] font-bold uppercase tracking-wide text-gold-300">
                {ROLE_LABELS[profile.role]}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="rounded-lg border border-navy-500 px-3 py-2 text-xs font-bold text-navy-100 hover:bg-navy-800 sm:text-sm"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-4 sm:pt-6 md:pb-10">
        <div className="mb-4 flex flex-wrap items-center gap-2 md:hidden">
          <RoleBadge role={profile.role} />
          <span className="text-xs font-semibold text-navy-700">{profile.full_name}</span>
        </div>
        <Outlet />
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-navy-700 bg-navy-900 px-3 py-2 md:hidden" aria-label="Main navigation">
        <div className="mx-auto flex max-w-md items-stretch gap-2">
          <NavLink to="/app" end className={navClass}>
            <span aria-hidden="true" className="text-base leading-none">⌂</span>
            Dashboard
          </NavLink>
          {showLinking ? (
            <NavLink to="/link" className={navClass}>
              <span aria-hidden="true" className="text-base leading-none">⚿</span>
              Link Codes
            </NavLink>
          ) : null}
          <button type="button" onClick={() => void handleSignOut()} className="flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-3 py-1.5 text-xs font-bold text-navy-100 hover:bg-navy-800">
            <span aria-hidden="true" className="text-base leading-none">⎋</span>
            Sign out
          </button>
        </div>
      </nav>
    </div>
  );
}
