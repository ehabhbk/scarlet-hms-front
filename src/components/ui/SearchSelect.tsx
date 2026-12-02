import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, Search, X } from 'lucide-react'
import { cn } from '@/lib/utils'

export type SearchSelectOption = {
  value: string
  label: string
  hint?: string
}

type SearchSelectProps = {
  value: string
  onChange: (value: string) => void
  options: SearchSelectOption[]
  placeholder: string
  allLabel?: string
  className?: string
  disabled?: boolean
}

/**
 * A compact searchable select used by the report filters. The user can type
 * any part of a name/code and pick the matching row instead of scrolling a
 * long native select.
 */
export function SearchSelect({
  value,
  onChange,
  options,
  placeholder,
  allLabel,
  className,
  disabled,
}: SearchSelectProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const rootRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  const selected = useMemo(
    () => options.find((option) => option.value === value),
    [options, value],
  )

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase()
    if (!term) return options
    return options.filter((option) => (
      `${option.label} ${option.hint ?? ''}`.toLowerCase().includes(term)
    ))
  }, [options, query])

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [])

  const choose = (next: string) => {
    onChange(next)
    setOpen(false)
    setQuery('')
  }

  return (
    <div ref={rootRef} className={cn('relative', className)}>
      <div
        className={cn(
          'flex h-[42px] w-full min-w-[190px] items-center rounded-xl border border-line bg-surface transition',
          disabled ? 'cursor-not-allowed opacity-60' : 'hover:border-line-strong',
          open && 'border-scarlet-400 ring-2 ring-scarlet-100',
        )}
      >
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            setOpen((current) => !current)
            setQuery('')
          }}
          className="flex h-full min-w-0 flex-1 items-center justify-between gap-2 px-3 text-start text-sm"
        >
          <span className={cn('truncate', selected ? 'font-semibold text-ink' : 'text-ink-subtle')}>
            {selected?.label ?? placeholder}
          </span>
          <ChevronDown className={cn('h-4 w-4 shrink-0 text-ink-subtle transition', open && 'rotate-180')} />
        </button>
        {value ? (
          <button
            type="button"
            disabled={disabled}
            onClick={() => choose('')}
            className="me-2 grid h-6 w-6 shrink-0 place-items-center rounded-full text-ink-subtle transition hover:bg-surface-muted hover:text-ink"
            aria-label={allLabel ?? placeholder}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>

      {open ? (
        <div className="absolute inset-x-0 z-50 mt-1.5 overflow-hidden rounded-xl border border-line bg-surface shadow-xl">
          <div className="flex items-center gap-2 border-b border-line px-3 py-2">
            <Search className="h-4 w-4 shrink-0 text-ink-subtle" />
            <input
              ref={searchRef}
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={placeholder}
              className="w-full bg-transparent text-sm text-ink outline-none placeholder:text-ink-subtle"
            />
          </div>
          <div className="max-h-60 overflow-y-auto p-1">
            {allLabel ? (
              <button
                type="button"
                onClick={() => choose('')}
                className={cn(
                  'flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-start text-xs font-semibold transition hover:bg-surface-muted',
                  value ? 'text-ink-muted' : 'bg-scarlet-50 text-scarlet-800',
                )}
              >
                <span>{allLabel}</span>
                {!value ? <Check className="h-3.5 w-3.5" /> : null}
              </button>
            ) : null}

            {filtered.length ? filtered.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => choose(option.value)}
                className={cn(
                  'flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-start text-xs transition hover:bg-surface-muted',
                  option.value === value ? 'bg-scarlet-50 text-scarlet-800' : 'text-ink',
                )}
              >
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{option.label}</span>
                  {option.hint ? (
                    <span className="block truncate text-[10px] font-medium text-ink-subtle">{option.hint}</span>
                  ) : null}
                </span>
                {option.value === value ? <Check className="h-3.5 w-3.5 shrink-0" /> : null}
              </button>
            )) : (
              <p className="px-3 py-4 text-center text-xs text-ink-subtle">
                {query.trim() ? '—' : placeholder}
              </p>
            )}
          </div>
        </div>
      ) : null}
    </div>
  )
}
