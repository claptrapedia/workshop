import { useRef } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { FileArchive } from "lucide-react";
import { useWork } from "@/components/WorkContext";
import { EXTRACT } from "@/data/workshop";

export const Route = createFileRoute("/_workshop/splash")({
  head: () => ({ meta: [{ title: "Upload the extract · Claptrapedia Workshop" }] }),
  component: SplashPage,
});

function SplashPage() {
  const { push } = useWork();
  const input = useRef(null);

  const onFile = () => {
    push({
      level: "error",
      text: `This zip is not ${EXTRACT.id}. The manifest status was incomplete.`,
    });
  };

  return (
    <div className="mx-auto flex max-w-xl flex-col items-center py-10 text-center md:py-16">
      <span className="mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
        The only screen before a zip is uploaded
      </span>

      <h1 className="mt-4 font-heading text-[32px] font-extrabold uppercase leading-none tracking-[-0.01em] text-foreground md:text-[44px]">
        Claptrapedia Workshop
      </h1>
      <p className="mt-4 text-[15px] text-muted-foreground">Upload the Borderlands 1 Enhanced extract.</p>

      <button
        onClick={() => input.current?.click()}
        className="group mt-8 flex w-full flex-col items-center gap-3 rounded-md border border-dashed border-primary/40 bg-primary/[0.05] px-6 py-10 transition-colors hover:border-primary/70 hover:bg-primary/[0.09]"
      >
        <span className="grid h-12 w-12 place-items-center rounded-sm border border-primary/45 bg-primary/10 text-primary ion-glow">
          <FileArchive className="h-5 w-5" />
        </span>
        <span className="font-heading text-[15px] font-bold uppercase tracking-[0.1em] text-foreground">
          Choose the zip
        </span>
        <span className="mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
          one file · unzipped into the workshop store
        </span>
      </button>
      <input ref={input} type="file" accept=".zip" className="hidden" onChange={onFile} />

      <p className="mono mt-6 text-[10px] uppercase tracking-[0.14em] text-muted-foreground/60">
        expected · {EXTRACT.id}
      </p>
      <p className="mt-2 max-w-sm text-[12px] leading-relaxed text-muted-foreground/70">
        A rejected file replaces the line under the work bar. No list, no settings and no run exist until the upload
        succeeds.
      </p>
    </div>
  );
}