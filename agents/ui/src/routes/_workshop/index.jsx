import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";
import PageHeader from "@/components/common/PageHeader";
import ExtractStrip from "@/components/library/ExtractStrip";
import Panel from "@/components/common/Panel";
import Chip from "@/components/common/Chip";
import GroupHeader from "@/components/library/GroupHeader";
import ItemRow from "@/components/library/ItemRow";
import RemovedGroup from "@/components/library/RemovedGroup";
import StatusChips from "@/components/library/StatusChips";
import { Input } from "@/components/ui/input";
import { useWork } from "@/components/WorkContext";
import { EXTRACT, GAME, LIBRARY, REMOVED, ROWS } from "@/data/workshop";

export const Route = createFileRoute("/_workshop/")({
  validateSearch: (search) => ({ type: typeof search.type === "string" ? search.type : undefined }),
  head: () => ({ meta: [{ title: "Library · Claptrapedia Workshop" }] }),
  component: LibraryPage,
});

function nodesOf() {
  const nodes = [];
  LIBRARY.forEach((group) => {
    nodes.push(group);
    (group.children || []).forEach((child) => nodes.push(child));
    (group.characters || []).forEach((child) => nodes.push(child));
  });
  return nodes;
}

function LibraryPage() {
  const { push } = useWork();
  const { type } = Route.useSearch();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState(null);
  const [removedOpen, setRemovedOpen] = useState(false);
  const [openMap, setOpenMap] = useState(() =>
    Object.fromEntries(nodesOf().map((node) => [node.id, !!node.open]))
  );

  const parentOf = useMemo(() => {
    const map = {};
    LIBRARY.forEach((group) => {
      (group.children || []).forEach((child) => {
        map[child.id] = group.id;
      });
      (group.characters || []).forEach((child) => {
        map[child.id] = group.id;
      });
    });
    return map;
  }, []);

  // A type picked in the rail opens its group here and brings it into view.
  useEffect(() => {
    if (!type) return;
    setOpenMap((map) => ({ ...map, [type]: true, ...(parentOf[type] ? { [parentOf[type]]: true } : {}) }));
    const frame = requestAnimationFrame(() => {
      document.getElementById(`group-${type}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    return () => cancelAnimationFrame(frame);
  }, [type, parentOf]);

  const toggle = (id) => setOpenMap((map) => ({ ...map, [id]: !map[id] }));

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (row) => {
      if (!row) return false;
      if (status && row.status !== status) return false;
      if (!q) return true;
      return `${row.name} ${row.extractName || ""}`.toLowerCase().includes(q);
    };
  }, [query, status]);

  const visible = Object.values(ROWS).filter(matches).length;

  const startFrom = (label) => push({ level: "note", text: `Starting from ${label}.` });

  const showRemoved = () => {
    setRemovedOpen(true);
    requestAnimationFrame(() => {
      document.getElementById("removed")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  };

  const rows = (ids) => ids.map((id) => ROWS[id]).filter(matches);

  return (
    <div className="space-y-6">
      <PageHeader
        step="Library"
        title="Working set"
        description={`${EXTRACT.candidates} candidates from ${EXTRACT.id}. Search by display name or extract name; a row opens its records, draft and sources.`}
        meta={
          <>
            <Chip tone="signal">{EXTRACT.status}</Chip>
            <Chip tone="muted">extractor {EXTRACT.extractor}</Chip>
            <Chip tone="ion">{GAME.release}</Chip>
          </>
        }
      />

      <ExtractStrip />

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="relative w-full md:max-w-sm">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search a name or an extract name"
            className="h-9 rounded-sm border-border/70 bg-black/25 pl-8 text-[13px]"
          />
        </div>
        <StatusChips value={status} onChange={setStatus} />
      </div>

      <Panel
        title="Groups"
        kicker="done / needs attention / total"
        accent="#00F0FF"
        dense
        actions={
          <span className="mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
            {visible} shown
          </span>
        }
      >
        {LIBRARY.map((group) => {
          const open = openMap[group.id];
          return (
            <div
              key={group.id}
              id={`group-${group.id}`}
              className={cn("border-b border-border/60 last:border-0", type === group.id && "bg-primary/[0.06]")}
            >
              <GroupHeader
                group={group}
                open={open}
                onToggle={() => toggle(group.id)}
                onStart={() => startFrom(group.label)}
              />

              {open &&
                (group.children || []).map((child) => (
                  <div
                    key={child.id}
                    id={`group-${child.id}`}
                    className={cn("border-t border-border/30 pl-4", type === child.id && "bg-primary/[0.06]")}
                  >
                    <GroupHeader
                      group={child}
                      depth={1}
                      open={openMap[child.id]}
                      onToggle={() => toggle(child.id)}
                      onStart={() => startFrom(child.label)}
                    />
                    {openMap[child.id] &&
                      rows(child.rows).map((row) => (
                        <ItemRow key={row.id} row={row} onDuplicate={showRemoved} />
                      ))}
                  </div>
                ))}

              {open &&
                (group.characters || []).map((child) => (
                  <div
                    key={child.id}
                    id={`group-${child.id}`}
                    className={cn("border-t border-border/30 pl-4", type === child.id && "bg-primary/[0.06]")}
                  >
                    <GroupHeader
                      group={child}
                      depth={1}
                      open={openMap[child.id]}
                      onToggle={() => toggle(child.id)}
                      onStart={() => startFrom(`${child.label} · ${group.label}`)}
                    />
                    {openMap[child.id] &&
                      rows(child.rows).map((row) => (
                        <ItemRow key={row.id} row={row} onDuplicate={showRemoved} />
                      ))}
                  </div>
                ))}

              {open &&
                rows(group.rows || []).map((row) => (
                  <ItemRow key={row.id} row={row} onDuplicate={showRemoved} />
                ))}
            </div>
          );
        })}

        <RemovedGroup
          rows={REMOVED}
          open={removedOpen}
          onToggle={() => setRemovedOpen((value) => !value)}
          onRestore={(row) => push({ level: "success", text: `${row.name} restored to the working set.` })}
        />
      </Panel>
    </div>
  );
}