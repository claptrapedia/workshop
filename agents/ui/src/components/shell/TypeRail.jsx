import { useState } from "react";
import {
  Bomb,
  ChevronsDownUp,
  ChevronsUpDown,
  CircuitBoard,
  Flag,
  Gem,
  MapPin,
  Shield,
  Skull,
  Swords,
} from "lucide-react";
import TypeNode from "./TypeNode";
import { LIBRARY } from "@/data/workshop";

const ICONS = {
  weapons: Swords,
  shields: Shield,
  "grenade-mods": Bomb,
  "class-mods": CircuitBoard,
  artifacts: Gem,
  enemies: Skull,
  locations: MapPin,
  missions: Flag,
};

export default function TypeRail() {
  const [open, setOpen] = useState(() =>
    Object.fromEntries(LIBRARY.map((node) => [node.id, !!node.open]))
  );
  const total = LIBRARY.reduce((sum, node) => sum + (node.total || 0), 0);
  const anyOpen = Object.values(open).some(Boolean);

  const toggleAll = () =>
    setOpen(anyOpen ? {} : Object.fromEntries(LIBRARY.map((node) => [node.id, true])));

  return (
    <aside className="hidden h-full w-[300px] shrink-0 flex-col border-r border-border/60 bg-sidebar/70 lg:flex">
      <div className="flex items-start justify-between gap-3 border-b border-border/50 px-4 py-4">
        <div>
          <div className="kicker">Item types</div>
          <div className="mono mt-1 text-[10px] tabular-nums text-muted-foreground">
            {total.toLocaleString("en-US")} records
          </div>
        </div>
        <button
          type="button"
          onClick={toggleAll}
          className="mono flex items-center gap-1 rounded-sm border border-border/70 px-2 py-1 text-[9px] uppercase tracking-[0.12em] text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
        >
          {anyOpen ? <ChevronsDownUp className="h-3 w-3" /> : <ChevronsUpDown className="h-3 w-3" />}
          {anyOpen ? "Collapse" : "Expand"}
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-3">
        {LIBRARY.map((node) => (
          <TypeNode
            key={node.id}
            node={node}
            icon={ICONS[node.id] || Swords}
            open={!!open[node.id]}
            onToggle={() => setOpen((map) => ({ ...map, [node.id]: !map[node.id] }))}
          />
        ))}
      </div>
    </aside>
  );
}