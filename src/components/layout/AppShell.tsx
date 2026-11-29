import { Outlet, useLocation } from 'react-router-dom'
import { Sidebar } from './Sidebar'
import { Topbar } from './Topbar'
import { useUiStore } from '@/stores/ui'
import { cn } from '@/lib/utils'

export function AppShell() {
  const collapsed = useUiStore((state) => state.sidebarCollapsed)
  const { pathname } = useLocation()
  const fixedLayout = pathname.startsWith('/reception')

  return (
    <div className={cn('bg-surface-muted', fixedLayout ? 'h-screen overflow-hidden' : 'min-h-screen')}>
      <Sidebar />
      <div className={cn('transition-[padding] duration-300 ease-out', collapsed ? 'lg:ps-20' : 'lg:ps-72')}>
        <Topbar />
        <main className={cn(
          'mx-auto w-full max-w-[1500px]',
          fixedLayout
            ? 'h-[calc(100vh-4rem)] overflow-hidden px-2 py-2 sm:px-3'
            : 'px-4 py-6 sm:px-6 lg:px-8 lg:py-8',
        )}>
          <div className={cn('animate-fade-in', fixedLayout && 'h-full')}>
            <Outlet />
          </div>
        </main>
        {! fixedLayout ? (
          <footer className="mx-auto flex w-full max-w-[1500px] flex-wrap items-center justify-between gap-2 px-4 pb-6 pt-2 text-[11px] text-ink-subtle sm:px-6 lg:px-8">
            <span>Scarlet Care · Scarlet HMS</span>
            <span>© {new Date().getFullYear()} — جميع الحقوق محفوظة</span>
          </footer>
        ) : null}
      </div>
    </div>
  )
}
