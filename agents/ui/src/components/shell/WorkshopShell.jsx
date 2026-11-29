import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Outlet, useLocation } from "@tanstack/react-router";
import AppHeader from "./AppHeader";
import WorkBar from "./WorkBar";
import TypeRail from "./TypeRail";

const EASE = [0.19, 1, 0.22, 1];

export default function WorkshopShell() {
  const { pathname } = useLocation();
  const mainRef = useRef(null);

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [pathname]);

  return (
    <div className="relative flex h-[100dvh] flex-col overflow-hidden bg-background">
      <div className="pointer-events-none fixed inset-0 -z-10 grid-veil" />
      <AppHeader />
      <WorkBar />
      <div className="flex min-h-0 flex-1">
        <TypeRail />
        <main ref={mainRef} className="min-h-0 min-w-0 flex-1 overflow-y-auto">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={pathname}
              initial={{ opacity: 0, y: 10, scale: 0.995 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.34, ease: EASE }}
              className="w-full px-5 pb-24 pt-6 md:px-8 md:pt-8 xl:px-10 2xl:px-14"
            >
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}