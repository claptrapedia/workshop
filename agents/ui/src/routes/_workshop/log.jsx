import { createFileRoute } from "@tanstack/react-router";
import PageHeader from "@/components/common/PageHeader";
import Panel from "@/components/common/Panel";
import Chip from "@/components/common/Chip";
import LogEntry from "@/components/log/LogEntry";
import { ACTIVITY } from "@/data/workshop";

export const Route = createFileRoute("/_workshop/log")({
  head: () => ({ meta: [{ title: "Activity log · Claptrapedia Workshop" }] }),
  component: LogPage,
});

function LogPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        step="Activity log"
        title="activity.jsonl"
        description="One line per event, the same line the work bar shows. The error keeps the CLI output in full."
        meta={
          <>
            <Chip tone="muted">5 events</Chip>
            <Chip tone="muted">appended by the workshop</Chip>
            <Chip tone="warn">1 error</Chip>
          </>
        }
      />

      <Panel title="Today" kicker="14:22 – 14:31" accent="#A5FF00" dense>
        {ACTIVITY.map((entry, index) => (
          <LogEntry key={`${entry.time}-${index}`} entry={entry} />
        ))}
      </Panel>

      <p className="mono text-[10px] leading-relaxed text-muted-foreground/70">
        Clear generated work keeps this file. Reset app deletes it with the store. A snapshot includes it.
      </p>
    </div>
  );
}