import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export interface TabItem {
  id: string
  label: string
  count?: number
  icon?: ReactNode
}

export function Tabs({
  items,
  value,
  onChange,
  className,
  centered = false,
  size = 'sm',
}: {
  items: TabItem[]
  value: string
  onChange: (id: string) => void
  className?: string
  centered?: boolean
  size?: 'sm' | 'lg'
}) {
  const large = size === 'lg'

  return (
    <div
      className={cn(
        'scrollbar-none flex gap-1 overflow-x-auto rounded-xl bg-surface-sunken p-1',
        centered && 'justify-center',
        className,
      )}
    >
      {items.map((item) => {
        const active = item.id === value
        const iconOnly = Boolean(item.icon)

        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onChange(item.id)}
            title={item.label}
            aria-label={item.label}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'inline-flex shrink-0 items-center rounded-lg font-semibold transition',
              large ? 'justify-center p-1' : 'gap-2 text-sm',
              !large && (iconOnly ? 'justify-center px-2.5 py-2' : 'px-3.5 py-2'),
              active
                ? 'bg-surface text-ink shadow-sm'
                : 'text-ink-muted hover:bg-surface/60 hover:text-ink',
            )}
          >
            {item.icon ? (
              large ? (
                <span
                  className={cn(
                    'flex h-11 w-11 items-center justify-center rounded-xl transition [&_svg]:h-6 [&_svg]:w-6',
                    active ? 'bg-scarlet-50 text-scarlet-700' : 'text-ink-muted',
                  )}
                >
                  {item.icon}
                </span>
              ) : (
                item.icon
              )
            ) : (
              item.label
            )}
            {item.count !== undefined && !iconOnly ? (
              <span
                className={cn(
                  'rounded-full px-1.5 py-0.5 text-[11px] font-bold',
                  active ? 'bg-scarlet-50 text-scarlet-800' : 'bg-surface text-ink-subtle',
                )}
              >
                {item.count}
              </span>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}
