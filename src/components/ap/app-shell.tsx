import { Link } from "@tanstack/react-router";
import {
  Database,
  FileUp,
  Inbox,
  LayoutDashboard,
  SlidersHorizontal,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";

const NAV: { to: "/" | "/dashboard" | "/review-queue" | "/master-data" | "/settings"; label: string; icon: LucideIcon }[] = [
  { to: "/", label: "Process Invoice", icon: FileUp },
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/review-queue", label: "Review Queue", icon: Inbox },
  { to: "/master-data", label: "Master Data", icon: Database },
  { to: "/settings", label: "Settings", icon: SlidersHorizontal },
];

export function BrandMark({ className = "size-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="8" className="fill-primary" />
      <path
        d="M9.5 16.5l4.5 4.5 8.5-10"
        fill="none"
        className="stroke-primary-foreground"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar md:flex">
        <Link to="/" className="flex items-center gap-3 px-5 pt-6 pb-5">
          <BrandMark />
          <span className="min-w-0">
            <span className="block text-[15px] font-semibold tracking-tight">ClearPay AP</span>
            <span className="block truncate text-xs text-muted-foreground">Meridian Freight Lines</span>
          </span>
        </Link>
        <nav aria-label="Main" className="flex flex-1 flex-col gap-1 px-3">
          {NAV.map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              activeOptions={{ exact: to === "/" }}
              className="flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground data-[status=active]:bg-sidebar-accent data-[status=active]:text-sidebar-accent-foreground"
            >
              <Icon className="size-4 shrink-0" />
              {label}
            </Link>
          ))}
        </nav>
        <p className="px-5 py-5 text-xs leading-relaxed text-muted-foreground">
          AI reads. Rules decide. People own the exceptions.
        </p>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-border bg-background md:hidden">
          <div className="flex items-center gap-2.5 px-4 pt-3">
            <BrandMark className="size-7" />
            <span className="text-sm font-semibold">ClearPay AP</span>
          </div>
          <nav aria-label="Main" className="flex gap-1 overflow-x-auto px-3 py-2">
            {NAV.map(({ to, label }) => (
              <Link
                key={to}
                to={to}
                activeOptions={{ exact: to === "/" }}
                className="shrink-0 rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground data-[status=active]:bg-accent data-[status=active]:text-accent-foreground"
              >
                {label}
              </Link>
            ))}
          </nav>
        </header>
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description ? (
          <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {actions}
    </div>
  );
}

export function Page({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-[1400px] space-y-8 px-5 py-8 md:px-10">{children}</div>;
}
