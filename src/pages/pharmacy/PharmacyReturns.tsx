import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import { RotateCcw } from 'lucide-react'
import { Card, CardHeader } from '@/components/ui/Card'
import { Field, Input } from '@/components/ui/Field'
import { EmptyState, TableSkeleton } from '@/components/ui/PageHeader'
import { Pagination } from '@/components/ui/Pagination'
import { pharmacyApi } from '@/lib/pharmacyApi'
import { formatDateTime } from '@/lib/format'
import { PharmacyStatus, useMoney, usePharmacy } from './shared'

export function PharmacyReturns() {
  const { t } = useTranslation()
  const { branchId, locale } = usePharmacy()
  const money = useMoney()

  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')

  const returns = useQuery({
    queryKey: ['pharmacy', 'sale-returns', branchId, search, page],
    queryFn: () => pharmacyApi.saleReturns({ branch_id: branchId, search, page, per_page: 25 }),
  })

  return (
    <Card>
      <CardHeader title={t('pharmacy.pos.saleReturns')} subtitle={t('pharmacy.dashboard.returns')} />
      <div className="flex flex-wrap items-end gap-3 border-b border-line px-5 py-4">
        <Field label={t('common.search')} className="min-w-56 flex-1">
          <Input placeholder={t('pharmacy.pos.returnNumber')} value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} />
        </Field>
      </div>
      {returns.isLoading ? <TableSkeleton /> : !returns.data?.data.length ? (
        <EmptyState icon={RotateCcw} title={t('pharmacy.pos.noReturns')} />
      ) : (
        <div className="table-shell border-0 shadow-none">
          <table className="data-table">
            <thead><tr>
              <th>{t('pharmacy.pos.returnNumber')}</th>
              <th>{t('pharmacy.pos.returnSaleNo')}</th>
              <th>{t('pharmacy.pos.soldAt')}</th>
              <th>{t('pharmacy.pos.reason')}</th>
              <th className="text-end">{t('pharmacy.dashboard.insurance')}</th>
              <th className="text-end">{t('pharmacy.pos.patientShare')}</th>
              <th className="text-end">{t('pharmacy.pos.total')}</th>
              <th>{t('pharmacy.catalog.status')}</th>
            </tr></thead>
            <tbody>
              {returns.data.data.map((ret) => (
                <tr key={ret.id}>
                  <td className="font-mono text-xs font-bold text-scarlet-700">{ret.return_number}</td>
                  <td className="font-mono text-xs">{ret.sale?.sale_number ?? '—'}</td>
                  <td className="text-xs">{formatDateTime(ret.returned_at, locale)}</td>
                  <td className="text-xs text-ink-subtle">{ret.reason ?? '—'}</td>
                  <td className="text-end">{money(ret.insurance_amount)}</td>
                  <td className="text-end">{money(ret.patient_amount)}</td>
                  <td className="text-end font-bold text-danger-600">-{money(ret.total_amount)}</td>
                  <td><PharmacyStatus status={ret.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination
        page={returns.data?.meta?.pagination?.current_page ?? page}
        lastPage={returns.data?.meta?.pagination?.last_page ?? 1}
        total={returns.data?.meta?.pagination?.total ?? 0}
        from={returns.data?.meta?.pagination?.from ?? null}
        to={returns.data?.meta?.pagination?.to ?? null}
        onChange={setPage}
      />
    </Card>
  )
}
