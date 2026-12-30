import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMutation, useQuery } from '@tanstack/react-query'
import { FileSpreadsheet, FileText, BarChart3 } from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardHeader, StatCard } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select } from '@/components/ui/Field'
import { TableSkeleton } from '@/components/ui/PageHeader'
import { parseApiError } from '@/lib/api'
import { pharmacyApi } from '@/lib/pharmacyApi'
import { formatDate, todayInput } from '@/lib/format'
import { itemLabel, PharmacyStatus, useMoney, usePharmacy } from './shared'

const TYPES = ['sales', 'inventory', 'purchases', 'movements', 'prescriptions'] as const
type ReportType = (typeof TYPES)[number]

interface AnalyticsResponse {
  type: string
  from: string
  to: string
  data: Record<string, unknown>
}

const rowsOf = (value: unknown): Array<Record<string, unknown>> =>
  Array.isArray(value) ? value as Array<Record<string, unknown>> : []

export function PharmacyReports() {
  const { t } = useTranslation()
  const { branchId, locale } = usePharmacy()
  const money = useMoney()

  const [type, setType] = useState<ReportType>('sales')
  const [from, setFrom] = useState(() => {
    const d = new Date()
    d.setDate(d.getDate() - 30)
    return d.toISOString().slice(0, 10)
  })
  const [to, setTo] = useState(todayInput())

  const analytics = useQuery<AnalyticsResponse>({
    queryKey: ['pharmacy', 'analytics', branchId, type, from, to],
    queryFn: () => pharmacyApi.reports<AnalyticsResponse>({ type, branch_id: branchId, date_from: from, date_to: to }),
  })

  const exportReport = useMutation({
    mutationFn: (format: 'csv' | 'pdf') => pharmacyApi.downloadReport({
      type, format, branch_id: branchId, date_from: from, date_to: to,
    }),
    onSuccess: ({ blob, filename }) => {
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const data = analytics.data?.data ?? {}
  const dailySales = rowsOf(data.daily_sales)
  const topMeds = rowsOf(data.top_medications)
  const insuranceSplit = rowsOf(data.insurance_split)
  const suppliers = rowsOf(data.suppliers)
  const byType = rowsOf(data.by_type)
  const byStatus = rowsOf(data.by_status)

  const stat = (key: string, label: string) => (
    <StatCard key={key} label={label} value={money(data[key] as number | string | undefined)} icon={BarChart3} loading={analytics.isLoading} />
  )

  const genericTable = (rows: Array<Record<string, unknown>>) => (
    <div className="table-shell border-0 shadow-none">
      <table className="data-table">
        <thead><tr>{Object.keys(rows[0]).map((key) => <th key={key}>{key.replace(/_/g, ' ')}</th>)}</tr></thead>
        <tbody>
          {rows.map((row, idx) => (
            <tr key={idx}>{Object.values(row).map((value, i) => (
              <td key={i}>{value == null ? '—' : String(value)}</td>
            ))}</tr>
          ))}
        </tbody>
      </table>
    </div>
  )

  return (
    <div className="space-y-5">
      <Card className="p-4">
        <div className="flex flex-wrap items-end gap-3">
          <Field label={t('pharmacy.reports.type')} className="w-52">
            <Select value={type} onChange={(e) => setType(e.target.value as ReportType)}>
              {TYPES.map((item) => <option key={item} value={item}>{t(`pharmacy.reports.${item}`)}</option>)}
            </Select>
          </Field>
          <Field label={t('pharmacy.reports.from')} className="w-40">
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label={t('pharmacy.reports.to')} className="w-40">
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </Field>
          <Button variant="outline" loading={exportReport.isPending && exportReport.variables === 'csv'} onClick={() => exportReport.mutate('csv')}>
            <FileSpreadsheet className="h-4 w-4" />{t('pharmacy.reports.exportCsv')}
          </Button>
          <Button variant="outline" loading={exportReport.isPending && exportReport.variables === 'pdf'} onClick={() => exportReport.mutate('pdf')}>
            <FileText className="h-4 w-4" />{t('pharmacy.reports.exportPdf')}
          </Button>
        </div>
      </Card>

      {analytics.isLoading ? <Card><TableSkeleton rows={5} /></Card> : (
        <>
          {type === 'sales' ? (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <StatCard label={t('pharmacy.dashboard.sales')} value={money(dailySales.reduce((s, r) => s + Number(r.total ?? 0), 0))} icon={BarChart3} />
                <StatCard label={t('pharmacy.dashboard.insurance')} value={money(dailySales.reduce((s, r) => s + Number(r.insurance_amount ?? 0), 0))} icon={BarChart3} />
                <StatCard label={t('pharmacy.pos.patientShare')} value={money(dailySales.reduce((s, r) => s + Number(r.total ?? 0) - Number(r.insurance_amount ?? 0), 0))} icon={BarChart3} />
              </div>
              <Card>
                <CardHeader title={t('pharmacy.dashboard.dailySales')} />
                {!dailySales.length ? <p className="p-6 text-center text-sm text-ink-muted">{t('pharmacy.reports.noRows')}</p> : genericTable(dailySales)}
              </Card>
              <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
                <Card>
                  <CardHeader title={t('pharmacy.dashboard.topMedications')} />
                  {!topMeds.length ? <p className="p-6 text-center text-sm text-ink-muted">{t('pharmacy.reports.noRows')}</p> : (
                    <div className="table-shell border-0 shadow-none">
                      <table className="data-table">
                        <thead><tr>
                          <th>{t('pharmacy.pos.medication')}</th>
                          <th className="text-end">{t('pharmacy.inventory.quantity')}</th>
                          <th className="text-end">{t('pharmacy.pos.lineTotal')}</th>
                        </tr></thead>
                        <tbody>{topMeds.map((r) => (
                          <tr key={String(r.id)}>
                            <td className="font-semibold">{itemLabel(r, locale)}</td>
                            <td className="text-end">{money(r.quantity as number)}</td>
                            <td className="text-end font-bold">{money(r.revenue as number)}</td>
                          </tr>
                        ))}</tbody>
                      </table>
                    </div>
                  )}
                </Card>
                <Card>
                  <CardHeader title={t('pharmacy.rx.insurance')} />
                  {!insuranceSplit.length ? <p className="p-6 text-center text-sm text-ink-muted">{t('pharmacy.reports.noRows')}</p> : genericTable(insuranceSplit)}
                </Card>
              </div>
            </div>
          ) : null}

          {type === 'inventory' ? (
            <Card>
              <CardHeader title={t('pharmacy.inventory.valuation')} />
              <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2 xl:grid-cols-4">
                {stat('batches_count', t('pharmacy.inventory.batches'))}
                {stat('total_quantity', t('pharmacy.inventory.quantity'))}
                {stat('cost_value', t('pharmacy.inventory.costValue'))}
                {stat('sale_value', t('pharmacy.inventory.saleValue'))}
                {stat('expired_value', t('pharmacy.inventory.expired'))}
              </div>
            </Card>
          ) : null}

          {type === 'purchases' ? (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                {stat('total', t('pharmacy.purchasing.receipts'))}
                {stat('paid', t('pharmacy.purchasing.paidAmount'))}
                {stat('due', t('pharmacy.purchasing.dueAmount'))}
              </div>
              <Card>
                <CardHeader title={t('pharmacy.purchasing.suppliers')} />
                {!suppliers.length ? <p className="p-6 text-center text-sm text-ink-muted">{t('pharmacy.reports.noRows')}</p> : genericTable(suppliers)}
              </Card>
            </div>
          ) : null}

          {type === 'movements' ? (
            <Card>
              <CardHeader title={t('pharmacy.inventory.movements')} />
              {!byType.length ? <p className="p-6 text-center text-sm text-ink-muted">{t('pharmacy.reports.noRows')}</p> : genericTable(byType)}
            </Card>
          ) : null}

          {type === 'prescriptions' ? (
            <Card>
              <CardHeader title={t('pharmacy.rx.title')} />
              {!byStatus.length ? <p className="p-6 text-center text-sm text-ink-muted">{t('pharmacy.reports.noRows')}</p> : (
                <div className="table-shell border-0 shadow-none">
                  <table className="data-table">
                    <thead><tr><th>{t('pharmacy.catalog.status')}</th><th className="text-end">{t('pharmacy.inventory.counts')}</th></tr></thead>
                    <tbody>{byStatus.map((row) => (
                      <tr key={String(row.status)}>
                        <td><PharmacyStatus status={String(row.status)} /></td>
                        <td className="text-end font-bold">{money(row.count as number)}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
            </Card>
          ) : null}
        </>
      )}

      <p className="text-xs text-ink-subtle">
        {t('pharmacy.reports.from')}: {formatDate(from, locale)} — {t('pharmacy.reports.to')}: {formatDate(to, locale)}
      </p>
    </div>
  )
}
