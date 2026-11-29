import { useState } from "react";
import Panel from "@/components/common/Panel";
import Chip from "@/components/common/Chip";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { useWork } from "@/components/WorkContext";

function Field({ label, value, onChange, rows = 3 }) {
  return (
    <label className="block">
      <span className="mono block text-[10px] uppercase tracking-[0.14em] text-muted-foreground">{label}</span>
      <Textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        rows={rows}
        className="mt-1.5 min-h-0 resize-y rounded-sm border-border/60 bg-black/25 text-[13px] leading-relaxed"
      />
    </label>
  );
}

export default function DraftColumn({ item }) {
  const { push } = useWork();
  const [draft, setDraft] = useState(
    item.draft || { summary: "", description: "", notes: "" }
  );
  const set = (key) => (value) => setDraft((current) => ({ ...current, [key]: value }));

  return (
    <Panel
      title="Draft"
      kicker="written by the selected agent"
      accent="#3EC8FF"
      actions={<Chip tone="muted">editable</Chip>}
      bodyClassName="flex flex-col gap-4"
    >
      {item.draft ? (
        <>
          <Field label="summary" value={draft.summary} onChange={set("summary")} rows={2} />
          <Field label="description" value={draft.description} onChange={set("description")} rows={9} />
          {draft.notes ? (
            <Field label="notes" value={draft.notes} onChange={set("notes")} rows={2} />
          ) : (
            <div>
              <span className="mono block text-[10px] uppercase tracking-[0.14em] text-muted-foreground">notes</span>
              <p className="mono mt-1.5 text-[12px] text-muted-foreground/70">No notes.</p>
            </div>
          )}
          <div className="flex items-center justify-between gap-3 border-t border-border/40 pt-3">
            <span className="mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground/60">
              edit, then approve
            </span>
            <Button
              size="sm"
              className="text-[12px] font-semibold"
              onClick={() => push({ level: "success", text: `${item.name} draft saved.` })}
            >
              Save draft
            </Button>
          </div>
        </>
      ) : (
        <div className="rounded-sm border border-dashed border-border/70 bg-black/20 px-3 py-8 text-center">
          <p className="text-[13px] text-muted-foreground">No draft yet.</p>
          <p className="mono mt-2 text-[10px] uppercase tracking-[0.12em] text-muted-foreground/60">
            Write draft reads the captures
          </p>
        </div>
      )}
    </Panel>
  );
}