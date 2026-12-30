import { createContext, useContext } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, type BadgeTone } from '@/components/ui/Badge'
import { formatNumber } from '@/lib/format'
import { useLocale } from '@/hooks/useLocale'
import { useAuthStore } from '@/stores/auth'
import type { Locale, PharmacyShift, PharmacyWarehouse } from '@/lib/types'

export interface PharmacyPermissions {
  view: boolean
  manage: boolean
  catalogManage: boolean
  rxView: boolean
  rxDispense: boolean
  salesCreate: boolean
  salesReturn: boolean
  inventoryView: boolean
  inventoryManage: boolean
  purchasingView: boolean
  purchasingManage: boolean
  shiftManage: boolean
  stocktakeManage: boolean
  reportsView: boolean
}

const ANY = (perms: string[], list: string[]) => list.some((p) => perms.includes(p))

export function usePharmacyPermissions(): PharmacyPermissions {
  const permissions = useAuthStore((state) => state.user?.permissions ?? [])

  return {
    view: ANY(permissions, ['pharmacy.view', 'pharmacy.manage', 'prescriptions.view', 'pharmacy.inventory.view', 'pharmacy.purchasing.view', 'pharmacy.sales.create', 'pharmacy.reports.view']),
    manage: permissions.includes('pharmacy.manage'),
    catalogManage: ANY(permissions, ['pharmacy.manage', 'pharmacy.inventory.manage', 'prescriptions.create']),
    rxView: ANY(permissions, ['pharmacy.view', 'pharmacy.manage', 'prescriptions.view']),
    rxDispense: ANY(permissions, ['pharmacy.manage', 'pharmacy.sales.create', 'prescriptions.dispense']),
    salesCreate: ANY(permissions, ['pharmacy.manage', 'pharmacy.sales.create', 'prescriptions.dispense']),
    salesReturn: ANY(permissions, ['pharmacy.manage', 'pharmacy.sales.return']),
    inventoryView: ANY(permissions, ['pharmacy.view', 'pharmacy.manage', 'pharmacy.inventory.view', 'pharmacy.inventory.manage', 'pharmacy.purchasing.view']),
    inventoryManage: ANY(permissions, ['pharmacy.manage', 'pharmacy.inventory.manage']),
    purchasingView: ANY(permissions, ['pharmacy.view', 'pharmacy.manage', 'pharmacy.purchasing.view', 'pharmacy.purchasing.manage']),
    purchasingManage: ANY(permissions, ['pharmacy.manage', 'pharmacy.purchasing.manage']),
    shiftManage: ANY(permissions, ['pharmacy.manage', 'pharmacy.shift.manage']),
    stocktakeManage: ANY(permissions, ['pharmacy.manage', 'pharmacy.stocktake.manage']),
    reportsView: ANY(permissions, ['pharmacy.view', 'pharmacy.manage', 'pharmacy.reports.view']),
  }
}

export interface PharmacyContextValue {
  branchId: number | null
  setBranchId: (id: number) => void
  warehouses: PharmacyWarehouse[]
  currentShift: PharmacyShift | null
  permissions: PharmacyPermissions
  locale: Locale
  refresh: () => void
}

export const PharmacyContext = createContext<PharmacyContextValue | null>(null)

export function usePharmacy(): PharmacyContextValue {
  const value = useContext(PharmacyContext)
  if (!value) throw new Error('PharmacyContext is missing')
  return value
}

const tones: Record<string, BadgeTone> = {
  draft: 'neutral',
  approved: 'info',
  partial: 'warning',
  partially_dispensed: 'warning',
  partial_return: 'warning',
  received: 'success',
  cancelled: 'danger',
  pending: 'warning',
  dispensed: 'success',
  completed: 'success',
  returned: 'danger',
  open: 'success',
  closed: 'neutral',
  in_progress: 'warning',
  active: 'success',
  inactive: 'neutral',
  discontinued: 'danger',
  unavailable: 'danger',
  expired: 'danger',
}

export function PharmacyStatus({ status }: { status: string | null | undefined }) {
  const { t } = useTranslation()
  if (!status) return <span className="text-ink-subtle">—</span>
  return (
    <Badge tone={tones[status] ?? 'neutral'} dot>
      {t(`pharmacy.status.${status}`, { defaultValue: status })}
    </Badge>
  )
}

export function useMoney() {
  const locale = useLocale()
  return (value: number | string | null | undefined) => {
    const num = Number(value ?? 0)
    return formatNumber(Number.isFinite(num) ? num : 0, locale)
  }
}

export function usePharmacyT() {
  return useTranslation().t
}

export function itemLabel(
  item: { name_ar?: string | null; name_en?: string | null; code?: string | null; name?: string | null } | null | undefined,
  locale: Locale,
): string {
  if (!item) return '—'
  return (locale === 'ar' ? item.name_ar : item.name_en) || item.name || item.name_ar || item.name_en || item.code || '—'
}
