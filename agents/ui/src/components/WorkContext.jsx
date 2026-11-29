import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { ACTIVITY, WORK } from "@/data/workshop";

const WorkContext = createContext(null);

export function WorkProvider({ children }) {
  const [bar, setBar] = useState(WORK.bar);
  const [line, setLine] = useState(WORK.line);
  const [recent, setRecent] = useState(ACTIVITY);

  const push = useCallback((entry) => {
    setLine({ level: entry.level, text: entry.text });
    setRecent((rows) => [{ time: "now", level: entry.level, text: entry.text }, ...rows].slice(0, 6));
  }, []);

  const value = useMemo(() => ({ bar, setBar, line, recent, push }), [bar, line, recent, push]);

  return <WorkContext.Provider value={value}>{children}</WorkContext.Provider>;
}

export function useWork() {
  const ctx = useContext(WorkContext);
  if (!ctx) throw new Error("useWork must be used inside WorkProvider");
  return ctx;
}