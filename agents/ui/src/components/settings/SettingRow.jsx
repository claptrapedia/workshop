export default function SettingRow({ index, title, copy, hue, children }) {
  return (
    <div className="flex flex-col gap-3 border-b border-border/40 px-4 py-4 last:border-0 md:flex-row md:items-center md:justify-between">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="mono text-[10px] tabular-nums" style={{ color: hue }}>
            {index}
          </span>
          <h3 className="text-[14px] font-semibold text-foreground">{title}</h3>
        </div>
        <p className="mt-1 max-w-xl text-[12.5px] leading-relaxed text-muted-foreground">{copy}</p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}