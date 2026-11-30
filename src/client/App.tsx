import { useEffect, useRef } from 'react'
import { Box } from '@mui/material'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { listenForHelper } from './extension.ts'
import AppHeader from './shell/AppHeader.tsx'
import WorkBar from './shell/WorkBar.tsx'
import TypeRail from './shell/TypeRail.tsx'
import Splash from './screens/Splash.tsx'
import Library from './screens/Library.tsx'
import Item from './screens/Item.tsx'
import Log from './screens/Log.tsx'
import Settings from './screens/Settings.tsx'
import Sources from './screens/Sources.tsx'
import Queue from './screens/Queue.tsx'
import Catalogue from './screens/Catalogue.tsx'
import Preview from './screens/Preview.tsx'
import { useWork } from './work.tsx'
import { C } from './theme.ts'
import { usePersisted } from './persist.ts'

export default function App() {
  const { state } = useWork()
  const location = useLocation()
  const { pathname } = location
  const main = useRef<HTMLDivElement>(null)
  const ready = !!state?.ready

  const navigate = useNavigate()
  const qc = useQueryClient()

  useEffect(() => {
    main.current?.scrollTo({ top: 0 })
  }, [pathname])

  // The page last open is remembered. When the app starts on a bare / (pnpm dev opens a new
  // tab there), it goes back to that page; a refresh already keeps its own address.
  const [lastPage, setLastPage] = usePersisted('lastPage', '/')
  const restored = useRef(false)
  useEffect(() => {
    if (!ready) return
    if (!restored.current) {
      restored.current = true
      if (pathname === '/' && !location.search && lastPage !== '/') {
        navigate(lastPage, { replace: true })
        return
      }
    }
    setLastPage(pathname + location.search)
  }, [ready, pathname, location.search])

  // The extension sends captures back here, and asks to return to the item it opened.
  useEffect(
    () =>
      listenForHelper(
        (owner) => navigate(owner.startsWith('proof:') || owner.startsWith('shared:') ? '/sources' : `/items/${encodeURIComponent(owner)}`),
        () => void qc.invalidateQueries(),
      ),
    [navigate, qc],
  )

  return (
    <Box sx={{ position: 'relative', display: 'flex', height: '100dvh', flexDirection: 'column', overflow: 'hidden', bgcolor: C.background }}>
      <Box className="grid-veil" sx={{ pointerEvents: 'none', position: 'fixed', inset: 0, zIndex: 0 }} />
      <Box sx={{ position: 'relative', zIndex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1 }}>
        <AppHeader ready={ready} />
        <WorkBar ready={ready} />
        {state === undefined ? null : !ready ? (
          <Box component="main" sx={{ minHeight: 0, flex: 1, overflowY: 'auto' }}>
            <Box className="page-in" sx={{ px: { xs: 2.5, md: 4, xl: 5 }, pb: 12, pt: { xs: 3, md: 4 } }}>
              <Splash />
            </Box>
          </Box>
        ) : (
          <Box sx={{ display: 'flex', minHeight: 0, flex: 1 }}>
            {!pathname.startsWith('/preview') && <TypeRail />}
            <Box component="main" ref={main} id="main-scroll" sx={{ minHeight: 0, minWidth: 0, flex: 1, overflowY: 'auto' }}>
              <Box key={pathname.split('/')[1]} className="page-in" sx={{ width: '100%', px: { xs: 2.5, md: 4, xl: 5, '2xl': 7 }, pb: 12, pt: { xs: 3, md: 4 } }}>
                <Routes>
                  <Route path="/" element={<Library />} />
                  <Route path="/items/:id" element={<Item />} />
                  <Route path="/sources" element={<Sources />} />
                  <Route path="/queue" element={<Queue />} />
                  <Route path="/catalogue" element={<Catalogue />} />
                  <Route path="/preview" element={<Preview />} />
                  <Route path="/preview/:id" element={<Preview />} />
                  <Route path="/log" element={<Log />} />
                  <Route path="/settings" element={<Settings />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </Box>
            </Box>
          </Box>
        )}
      </Box>
    </Box>
  )
}
