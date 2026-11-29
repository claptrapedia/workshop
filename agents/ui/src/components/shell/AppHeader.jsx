import { Link, useLocation } from "@tanstack/react-router";
import { GAME } from "@/data/workshop";
import { cn } from "@/lib/utils";
import AgentSwitch from "./AgentSwitch";

const NAV = [
  { to: "/", label: "Library" },
  { to: "/queue", label: "Queue" },
  { to: "/log", label: "Log" },
  { to: "/settings", label: "Settings" },
  { to: "/splash", label: "Splash" },
];

function isActive(pathname, to) {
  if (to === "/") return pathname === "/" || pathname.startsWith("/items");
  return pathname === to;
}

export default function AppHeader() {
  const { pathname } = useLocation();

  return (
    <header className="relative z-40 shrink-0 border-b border-border/70 bg-background/85 backdrop-blur-md">
      <span className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] rule-rainbow opacity-70" />
      <div className="flex h-16 w-full items-center gap-3 px-5 md:gap-4 md:px-8 xl:px-10">
        <Link to="/" className="flex shrink-0 items-center gap-3">
          <span className="relative grid h-9 w-9 place-items-center rounded-sm border border-primary/45 bg-primary/10 ion-glow">
            <span className="font-heading text-[17px] font-black leading-none text-primary">C</span>
            <span className="absolute -bottom-[3px] -right-[3px] h-1.5 w-1.5 bg-signal" />
          </span>
          <span className="hidden leading-none sm:block">
            <span className="block font-heading text-[13px] font-extrabold uppercase tracking-[0.2em] text-foreground">
              Claptrapedia
            </span>
            <span className="mono mt-1 block text-[9px] uppercase tracking-[0.32em] text-muted-foreground">
              Workshop
            </span>
          </span>
        </Link>

        <span className="mx-1 hidden h-8 w-px bg-border/70 sm:block" />

        <nav className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-1">
          {NAV.map((item) => {
            const active = isActive(pathname, item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={cn(
                  "mono shrink-0 rounded-sm border px-3 py-1.5 text-[11px] uppercase tracking-[0.14em] transition-colors",
                  active
                    ? "border-primary/45 bg-primary/10 text-primary"
                    : "border-transparent text-muted-foreground hover:border-border/70 hover:text-foreground"
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="hidden shrink-0 items-center gap-2 rounded-sm border border-border bg-card/60 px-2.5 py-1.5 2xl:flex">
          <span className="h-1.5 w-1.5 rounded-full bg-rarity-legendary" />
          <span className="text-[12px] font-semibold text-foreground">{GAME.name}</span>
          <span className="mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
            {GAME.releaseLabel}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <AgentSwitch />
        </div>
      </div>
    </header>
  );
}