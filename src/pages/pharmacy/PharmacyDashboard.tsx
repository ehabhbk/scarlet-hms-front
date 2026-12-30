import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, CalendarClock, ClipboardList, PackageX, Pill, ShoppingCart, TrendingDown, TrendingUp } from 'lucide-react'
import { Card, CardHeader, StatCard } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/Field'
import { TableSkeleton } from '@/components/ui/PageHeader'
import { pharmacyApi } from '@/lib/pharmacyApi'
import { formatDate } from '@/lib/format'
import { todayInput } from '@/lib/format'
import { usePharmacy, itemLabel, useMoney } from './shared'

export function PharmacyDashboard() {
  const { t } = useTranslation()
  const { branchId, locale, permissions } = usePharmacy()
  const money = useMoney()
  const [from, setFrom] = useState(todayInput())
  const [to, setTo] = useState(todayInput())

  const query = useQuery({
    queryKey: ['pharmacy', 'dashboard', branchId, from, to],
    queryFn: () => pharmacyApi.dashboard({ branch_id: branchId, date_from: from, date_to: to }),
    enabled: permissions.view,
  })
  const alerts = useQuery({
    queryKey: ['pharmacy', 'alerts', branchId],
    queryFn: () => pharmacyApi.alerts({ branch_id: branchId }),
    enabled: permissions.inventoryView,
  })

  const data = query.data
  const maxDay = Math.max(1, ...(data?.daily_sales ?? []).map((d) => Number(d.total ?? 0)))

  return (
    <div className="space-y-5">
      <Card className="p-4">
        <div className="flex flex-wrap items-end gap-3">
          <Field label={t('pharmacy.reports.from')} className="w-40">
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label={t('pharmacy.reports.to')} className="w-40">
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </Field>
          <Button variant="outline" onClick={() => query.refetch()} loading={query.isFetching}>
            {t('pharmacy.refresh')}
          </Button>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={t('pharmacy.dashboard.sales')}
          value={money(data?.sales.total)}
          hint={`${data?.sales.count ?? 0} · ${t('pharmacy.dashboard.insurance')}: ${money(data?.sales.insurance_amount)}`}
          icon={TrendingUp}
          tone="scarlet"
          loading={query.isLoading}
        />
        <StatCard
          label={t('pharmacy.dashboard.purchases')}
          value={money(data?.purchases.total)}
          hint={`${data?.purchases.count ?? 0} · ${t('pharmacy.dashboard.due')}: ${money(data?.purchases.due)}`}
          icon={ShoppingCart}
          tone="info"
          loading={query.isLoading}
        />
        <StatCard
          label={t('pharmacy.dashboard.returns')}
          value={money(data?.returns.total)}
          hint={`${data?.returns.count ?? 0}`}
          icon={TrendingDown}
          tone="warning"
          loading={query.isLoading}
        />
        <StatCard
          label={t('pharmacy.dashboard.pendingPrescriptions')}
          value={data?.pending_prescriptions ?? 0}
          icon={ClipboardList}
          tone="success"
          loading={query.isLoading}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label={t('pharmacy.inventory.expiring')} value={alerts.data?.counts.expiring ?? data?.alerts.expiring_90_days ?? 0} icon={CalendarClock} tone="warning" />
        <StatCard label={t('pharmacy.inventory.expired')} value={alerts.data?.counts.expired ?? data?.alerts.expired ?? 0} icon={PackageX} tone="danger" />
        <StatCard label={t('pharmacy.inventory.lowStock')} value={alerts.data?.counts.low_stock ?? data?.alerts.low_stock ?? 0} icon={AlertTriangle} tone="scarlet" />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader title={t('pharmacy.dashboard.dailySales')} />
          {query.isLoading ? <TableSkeleton rows={4} /> : !data?.daily_sales.length ? (
            <p className="p-6 text-center text-sm text-ink-muted">{t('pharmacy.dashboard.noData')}</p>
          ) : (
            <div className="space-y-3 p-5">
              {data.daily_sales.map((row) => (
                <div key={row.day} className="space-y-1">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="font-semibold text-ink">{formatDate(String(row.day), locale)}</span>
                    <span className="font-bold text-ink">{money(row.total)}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-surface-sunken">
                    <div
                      className="h-full rounded-full bg-scarlet-600"
                      style={{ width: `${Math.max(3, (Number(row.total ?? 0) / maxDay) * 100)}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[11px] text-ink-subtle">
                    <span>{row.sales_count} {t('pharmacy.dashboard.sales')}</span>
                    <span>{t('pharmacy.dashboard.insurance')}: {money(row.insurance_amount)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <CardHeader title={t('pharmacy.dashboard.topMedications')} />
          {query.isLoading ? <TableSkeleton rows={4} /> : !data?.top_medications.length ? (
            <p className="p-6 text-center text-sm text-ink-muted">{t('pharmacy.dashboard.noData')}</p>
          ) : (
            <div className="table-shell border-0 shadow-none">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t('pharmacy.catalog.nameAr')}</th>
                    <th className="text-end">{t('pharmacy.inventory.quantity')}</th>
                    <th className="text-end">{t('pharmacy.pos.lineTotal')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.top_medications.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <div className="flex items-center gap-2">
                          <Pill className="h-4 w-4 text-scarlet-600" />
                          <div>
                            <p className="font-semibold">{itemLabel(row, locale)}</p>
                            <p className="text-xs text-ink-subtle">{row.code}</p>
                          </div>
                        </div>
                      </td>
                      <td className="text-end font-semibold">{money(row.quantity)}</td>
                      <td className="text-end font-semibold">{money(row.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
