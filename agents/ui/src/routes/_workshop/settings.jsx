import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Download, Eraser, Upload } from "lucide-react";
import PageHeader from "@/components/common/PageHeader";
import Panel from "@/components/common/Panel";
import Chip from "@/components/common/Chip";
import SettingRow from "@/components/settings/SettingRow";
import ResetPanel from "@/components/settings/ResetPanel";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useWork } from "@/components/WorkContext";
import { EXTRACT } from "@/data/workshop";

export const Route = createFileRoute("/_workshop/settings")({
  head: () => ({ meta: [{ title: "Settings · Claptrapedia Workshop" }] }),
  component: SettingsPage,
});

function SettingsPage() {
  const { push } = useWork();
  const navigate = useNavigate();
  const [importOpen, setImportOpen] = useState(false);

  const reset = () => {
    push({ level: "warning", text: "Workshop store deleted. Back to the upload splash." });
    navigate({ to: "/splash" });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        step="Settings"
        title="Workshop store"
        description="Four controls, and nothing else. A snapshot is the whole store as a zip: the extract, the working set, captures, the queue, the log and the manual names."
        meta={
          <>
            <Chip tone="signal">{EXTRACT.status}</Chip>
            <Chip tone="muted">loopback only</Chip>
            <Chip tone="muted">single operator</Chip>
          </>
        }
      />

      <Panel title="Controls" kicker="in this order" accent="#A855F7" dense>
        <SettingRow
          index="01"
          hue="#A5FF00"
          title="Export snapshot"
          copy="Downloads the store as a zip immediately. There is no confirmation."
        >
          <Button
            variant="outline"
            size="sm"
            className="gap-2 text-[12px]"
            onClick={() => push({ level: "success", text: "Snapshot downloaded." })}
          >
            <Download className="h-3.5 w-3.5" /> Export snapshot
          </Button>
        </SettingRow>

        <SettingRow
          index="02"
          hue="#00F0FF"
          title="Import snapshot"
          copy="A snapshot that fails its check is refused and the current store stays. A valid one asks first."
        >
          <Button
            variant="outline"
            size="sm"
            className="gap-2 text-[12px]"
            onClick={() => setImportOpen(true)}
          >
            <Upload className="h-3.5 w-3.5" /> Import snapshot
          </Button>
        </SettingRow>

        <SettingRow
          index="03"
          hue="#FFD400"
          title="Clear generated work"
          copy="Drafts, the queue, agent caches and export history. The extract, captures and renames stay."
        >
          <Button
            variant="outline"
            size="sm"
            className="gap-2 text-[12px]"
            onClick={() =>
              push({ level: "note", text: "Generated work cleared. Extract, captures and renames kept." })
            }
          >
            <Eraser className="h-3.5 w-3.5" /> Clear generated work
          </Button>
        </SettingRow>
      </Panel>

      <ResetPanel onReset={reset} />

      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="max-w-md border-border bg-card">
          <DialogHeader>
            <div className="kicker text-primary">Import snapshot</div>
            <DialogTitle className="font-heading text-lg font-bold uppercase tracking-wide">
              Go back to that snapshot?
            </DialogTitle>
            <DialogDescription className="text-[13px] leading-relaxed text-muted-foreground">
              This puts the workshop back to that snapshot, and every change made after it is discarded.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" className="text-[12px]" onClick={() => setImportOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              className="text-[12px] font-semibold"
              onClick={() => {
                setImportOpen(false);
                push({ level: "note", text: "Snapshot imported. The previous store is kept until the next import." });
              }}
            >
              Import and discard later work
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}