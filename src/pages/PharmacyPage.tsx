import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { pharmacyApi } from '@/lib/pharmacyApi'
import type { Locale, PharmacyShift } from '@/lib/types'
import { useAuthStore } from '@/stores/auth'
import { usePharmacyPermissions, PharmacyContext } from './pharmacy/shared'
import { PharmacyDashboard } from './pharmacy/PharmacyDashboard'
import { PharmacyCatalog } from './pharmacy/PharmacyCatalog'
import { PharmacyPrescriptions } from './pharmacy/PharmacyPrescriptions'
import { PharmacyPos } from './pharmacy/PharmacyPos'
import { PharmacyInventory } from './pharmacy/PharmacyInventory'
import { PharmacyPurchasing } from './pharmacy/PharmacyPurchasing'
import { PharmacyShifts } from './pharmacy/PharmacyShifts'
import { PharmacyReturns } from './pharmacy/PharmacyReturns'
import { PharmacyStocktakes } from './pharmacy/PharmacyStocktakes'
import { PharmacyReports } from './pharmacy/PharmacyReports'

const SECTIONS = [
  { id: 'dashboard', labelKey: 'nav.pharmacyDashboard', permission: (p: ReturnType<typeof usePharmacyPermissions>) => p.view },
  { id: 'pos', labelKey: 'nav.pharmacyPos', permission: (p: ReturnType<typeof usePharmacyPermissions>) => p.salesCreate || p.rxDispense },
  { id: 'prescriptions', labelKey: 'nav.pharmacyPrescriptions', permission: (p: ReturnType<typeof usePharmacyPermissions>) => p.rxView || p.rxDispense },
  { id: 'catalog', labelKey: 'nav.pharmacyCatalog', permission: (p: ReturnType<typeof usePharmacyPermissions>) => p.view || p.catalogManage },
  { id: 'inventory', labelKey: 'nav.pharmacyInventory', permission: (p: ReturnType<typeof usePharmacyPermissions>) => p.inventoryView || p.inventoryManage },
  { id: 'purchasing', labelKey: 'nav.pharmacyPurchasing', permission: (p: ReturnType<typeof usePharmacyPermissions>) => p.purchasingView || p.purchasingManage },
  { id: 'shifts', labelKey: 'nav.pharmacyShifts', permission: (p: ReturnType<typeof usePharmacyPermissions>) => p.shiftManage || p.view },
  { id: 'returns', labelKey: 'nav.pharmacyReturns', permission: (p: ReturnType<typeof usePharmacyPermissions>) => p.salesReturn || p.salesCreate },
  { id: 'stocktakes', labelKey: 'nav.pharmacyStocktakes', permission: (p: ReturnType<typeof usePharmacyPermissions>) => p.stocktakeManage },
  { id: 'reports', labelKey: 'nav.pharmacyReports', permission: (p: ReturnType<typeof usePharmacyPermissions>) => p.reportsView || p.view },
] as const

export function PharmacyPage() {
  const { t } = useTranslation()
  const [searchParams] = useSearchParams()
  const auth = useAuthStore((state) => state.user)
  const permissions = usePharmacyPermissions()

  const [branchId, setBranchId] = useState<number | null>(auth?.branch_id ?? null)
  const section = searchParams.get('section') || 'dashboard'

  const branchOptions = useMemo(() => auth?.branches ?? (auth?.branch ? [auth.branch] : []), [auth])

  const warehousesQuery = useQuery({
    queryKey: ['pharmacy', 'warehouses', branchId],
    queryFn: () => pharmacyApi.warehouses({ branch_id: branchId ?? undefined }),
    enabled: permissions.view,
  })

  const shiftQuery = useQuery({
    queryKey: ['pharmacy', 'current-shift', branchId],
    queryFn: () => pharmacyApi.currentShift({ branch_id: branchId ?? undefined }),
    enabled: permissions.view,
  })

  const currentShift = (shiftQuery.data as unknown as PharmacyShift | null) ?? null

  const allowed = useMemo(() => SECTIONS.filter((s) => s.permission(permissions)), [permissions])
  const active = allowed.some((s) => s.id === section) ? section : (allowed[0]?.id ?? 'dashboard')

  useEffect(() => {
    if (!branchId && branchOptions[0]?.id) setBranchId(branchOptions[0].id)
  }, [branchId, branchOptions])

  if (!allowed.length) return <div className="p-6 text-sm text-ink-muted">{t('common.noData')}</div>

  const warehouses = (warehousesQuery.data?.data ?? []).filter((w) => (branchId ? w.branch_id === branchId : true))
  const refresh = () => { warehousesQuery.refetch(); shiftQuery.refetch() }
  const locale: Locale = auth?.locale ?? 'ar'

  const value = {
    branchId,
    setBranchId: (id: number) => setBranchId(id),
    warehouses,
    currentShift,
    permissions,
    locale,
    refresh,
  }

  const title = SECTIONS.find((s) => s.id === active)?.labelKey ?? 'nav.pharmacy'

  return (
    <PharmacyContext.Provider value={value}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-surface/80 px-5 py-4 shadow-sm backdrop-blur">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-ink-muted">{t('nav.pharmacy')}</p>
            <h1 className="mt-1 text-2xl font-bold text-ink">{t(title)}</h1>
          </div>
          <div className="flex items-center gap-3">
            <label className="text-xs font-semibold text-ink-muted">{t('pharmacy.reports.branch')}</label>
            <select
              value={String(branchId ?? '')}
              onChange={(e) => setBranchId(e.target.value ? Number(e.target.value) : null)}
              className="min-w-[180px] rounded-xl border border-line bg-white px-3 py-2 text-sm font-semibold text-ink shadow-sm focus:border-scarlet-300 focus:outline-none"
              aria-label={t('pharmacy.reports.branch')}
            >
              {branchOptions.map((b) => (
                <option key={b.id} value={b.id}>{b.name_ar ?? b.name_en ?? String(b.id)}</option>
              ))}
            </select>
          </div>
        </div>

        {active === 'dashboard' ? <PharmacyDashboard /> : null}
        {active === 'catalog' ? <PharmacyCatalog /> : null}
        {active === 'prescriptions' ? <PharmacyPrescriptions /> : null}
        {active === 'pos' ? <PharmacyPos /> : null}
        {active === 'inventory' ? <PharmacyInventory /> : null}
        {active === 'purchasing' ? <PharmacyPurchasing /> : null}
        {active === 'returns' ? <PharmacyReturns /> : null}
        {active === 'shifts' ? <PharmacyShifts /> : null}
        {active === 'stocktakes' ? <PharmacyStocktakes /> : null}
        {active === 'reports' ? <PharmacyReports /> : null}
      </div>
    </PharmacyContext.Provider>
  )
}
