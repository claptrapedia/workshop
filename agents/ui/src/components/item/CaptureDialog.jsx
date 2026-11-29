import { Copy } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import Chip from "@/components/common/Chip";
import { useWork } from "@/components/WorkContext";

export default function CaptureDialog({ source, onClose }) {
  const { push } = useWork();

  const copy = () => {
    if (!source) return;
    navigator.clipboard?.writeText(source.capture).catch(() => {});
    push({ level: "success", text: `${source.page} capture copied.` });
  };

  return (
    <Dialog open={!!source} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl border-border bg-card">
        {source && (
          <>
            <DialogHeader>
              <div className="kicker text-primary">Stored capture</div>
              <DialogTitle className="font-heading text-lg font-bold uppercase tracking-wide">
                {source.page}
              </DialogTitle>
              <DialogDescription className="mono break-all text-[10px] text-muted-foreground">
                {source.url}
              </DialogDescription>
            </DialogHeader>

            <div className="flex flex-wrap items-center gap-2">
              <Chip tone="signal">{source.state}</Chip>
              <Chip tone="muted">{source.signal}</Chip>
              <button
                onClick={copy}
                className="mono ml-auto flex items-center gap-1.5 rounded-sm border border-border/70 px-2 py-1 text-[10px] uppercase tracking-[0.12em] text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
              >
                <Copy className="h-2.5 w-2.5" /> Copy
              </button>
            </div>

            <div className="max-h-[46vh] overflow-y-auto rounded-sm border border-border/70 bg-black/45 p-4">
              <pre className="mono whitespace-pre-wrap break-words text-[11px] leading-[1.85] text-foreground/85">
                {source.capture}
              </pre>
            </div>

            <p className="text-[11px] leading-relaxed text-muted-foreground">
              The capture is evidence, not prose. There is no editor: run Fetch again, or send a new capture from the
              extension, to replace the stored text.
            </p>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}