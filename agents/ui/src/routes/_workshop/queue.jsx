import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Download, FlaskConical, Play } from "lucide-react";
import PageHeader from "@/components/common/PageHeader";
import Panel from "@/components/common/Panel";
import Chip from "@/components/common/Chip";
import QueueRow from "@/components/queue/QueueRow";
import { Button } from "@/components/ui/button";
import { useWork } from "@/components/WorkContext";
import { EXPORT_TARGET, QUEUE } from "@/data/workshop";

export const Route = createFileRoute("/_workshop/queue")({
  head: () => ({ meta: [{ title: "Queue and SQL · Claptrapedia Workshop" }] }),
  component: QueuePage,
});

function QueuePage() {
  const { push } = useWork();
  const [selected, setSelected] = useState(QUEUE.map((item) => item.id));
  const [expanded, setExpanded] = useState("hellfire");

  const toggle = (id) =>
    setSelected((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  const statements = QUEUE.filter((item) => selected.includes(item.id)).reduce(
    (total, item) => total + item.statements,
    0
  );

  return (
    <div className="space-y-6">
      <PageHeader
        step="Queue and SQL"
        title="Two approved drafts"
        description="Each approved revision waits here with its own SQL preview. One timestamped migration is assembled from the entries you keep."
        meta={
          <>
            <Chip tone="ion">{QUEUE.length} approved</Chip>
            <Chip tone="muted">{statements} statements selected</Chip>
            <Chip tone="signal">one _DATA_ file</Chip>
          </>
        }
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              className="gap-2 text-[12px]"
              onClick={() =>
                push({ level: "success", text: "Test passed. Export writes the file and does not migrate port 5432." })
              }
            >
              <FlaskConical className="h-3.5 w-3.5" /> Test migration
            </Button>
            <Button
              size="sm"
              className="gap-2 bg-primary text-[12px] font-semibold text-primary-foreground hover:bg-primary/90"
              onClick={() =>
                push({ level: "success", text: `Exported · ${EXPORT_TARGET.file}` })
              }
            >
              <Download className="h-3.5 w-3.5" /> Export
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="gap-2 text-[12px] text-muted-foreground hover:text-foreground"
              onClick={() => push({ level: "note", text: "Applying the migration to 127.0.0.1:5432." })}
            >
              <Play className="h-3.5 w-3.5" /> Apply locally
            </Button>
          </>
        }
      />

      <div className="grid gap-4 xl:grid-cols-12">
        <Panel
          title="Queue"
          kicker="each row previews its own SQL"
          className="xl:col-span-8"
          accent="#FF3DBE"
          dense
          actions={
            <button
              onClick={() =>
                setSelected(selected.length === QUEUE.length ? [] : QUEUE.map((item) => item.id))
              }
              className="mono text-[10px] uppercase tracking-[0.12em] text-primary hover:underline"
            >
              {selected.length === QUEUE.length ? "clear" : "select all"}
            </button>
          }
        >
          {QUEUE.map((item) => (
            <QueueRow
              key={item.id}
              item={item}
              selected={selected.includes(item.id)}
              onToggle={toggle}
              expanded={expanded === item.id}
              onExpand={(id) => setExpanded(expanded === id ? null : id)}
            />
          ))}
        </Panel>

        <div className="space-y-4 xl:col-span-4">
          <Panel kicker="Export destination" title="Where the file lands" accent="#00F0FF">
            <dl className="space-y-2.5">
              {[
                ["file", EXPORT_TARGET.file],
                ["database", EXPORT_TARGET.databaseDir],
                ["destination", EXPORT_TARGET.destination],
                ["site images", EXPORT_TARGET.siteDir],
                ["statements", `${statements}`],
              ].map(([label, value]) => (
                <div key={label} className="border-b border-border/30 pb-2 last:border-0 last:pb-0">
                  <dt className="mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">{label}</dt>
                  <dd className="mono mt-1 break-all text-[11px] text-foreground/85">{value}</dd>
                </div>
              ))}
            </dl>
          </Panel>

          <Panel kicker="Test database" title="Disposable container" accent="#A5FF00">
            <div className="mono space-y-1 text-[11px] text-foreground/85">
              <div>{EXPORT_TARGET.testImage}</div>
              <div className="text-muted-foreground">{EXPORT_TARGET.testHost} · own volume</div>
              <div className="text-muted-foreground">never the catalogue container on 5432</div>
            </div>
            <p className="mt-3 border-t border-border/40 pt-3 text-[11px] leading-relaxed text-muted-foreground">
              Test passed. Export writes the file and does not migrate port 5432.
            </p>
          </Panel>
        </div>
      </div>
    </div>
  );
}