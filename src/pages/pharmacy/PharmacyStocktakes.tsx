import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle, ClipboardCheck, Plus, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardHeader } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select, Textarea } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { EmptyState, TableSkeleton } from '@/components/ui/PageHeader'
import { Pagination } from '@/components/ui/Pagination'
import { parseApiError } from '@/lib/api'
import { pharmacyApi } from '@/lib/pharmacyApi'
import { formatDate, formatDateTime } from '@/lib/format'
import type { Stocktake, StocktakeItem } from '@/lib/types'
import { itemLabel, PharmacyStatus, useMoney, usePharmacy } from './shared'

export function PharmacyStocktakes() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const { branchId, locale, warehouses, permissions } = usePharmacy()
  const money = useMoney()

  const [page, setPage] = useState(1)
  const [createOpen, setCreateOpen] = useState(false)
  const [warehouseId, setWarehouseId] = useState('')
  const [partial, setPartial] = useState(true)
  const [notes, setNotes] = useState('')
  const [selected, setSelected] = useState<Stocktake | null>(null)
  const [counts, setCounts] = useState<Record<number, string>>({})
  const [reasons, setReasons] = useState<Record<number, string>>({})

  const stocktakes = useQuery({
    queryKey: ['pharmacy', 'stocktakes', branchId, page],
    queryFn: () => pharmacyApi.stocktakes({ branch_id: branchId, page, per_page: 20 }),
    enabled: permissions.view,
  })

  const detail = useQuery({
    queryKey: ['pharmacy', 'stocktake', selected?.id],
    queryFn: () => pharmacyApi.stocktake(selected!.id),
    enabled: Boolean(selected),
  })

  const active = detail.data ?? selected
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['pharmacy'] })
    queryClient.invalidateQueries({ queryKey: ['medications'] })
  }

  const create = useMutation({
    mutationFn: () => pharmacyApi.createStocktake({
      branch_id: branchId,
      warehouse_id: warehouseId ? Number(warehouseId) : undefined,
      is_partial: partial,
      notes: notes || undefined,
    }),
    onSuccess: (stk) => {
      toast.success(t('pharmacy.stocktakes.create'))
      setCreateOpen(false)
      setNotes('')
      setSelected(stk)
      invalidate()
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const saveCounts = useMutation({
    mutationFn: () => pharmacyApi.recordCounts(active!.id, {
      items: (active?.items ?? [])
        .filter((item) => counts[item.id] !== undefined && counts[item.id] !== '')
        .map((item) => ({
          stocktake_item_id: item.id,
          counted_quantity: Number(counts[item.id]),
          reason: reasons[item.id] || undefined,
        })),
    }),
    onSuccess: () => { toast.success(t('pharmacy.stocktakes.recordCounts')); invalidate() },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const approve = useMutation({
    mutationFn: (id: number) => pharmacyApi.approveStocktake(id),
    onSuccess: () => { toast.success(t('pharmacy.stocktakes.approve')); setSelected(null); invalidate() },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const cancel = useMutation({
    mutationFn: (id: number) => pharmacyApi.cancelStocktake(id),
    onSuccess: () => { toast.success(t('pharmacy.stocktakes.cancel')); setSelected(null); invalidate() },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const openDetail = (stk: Stocktake) => {
    setSelected(stk)
    setCounts({})
    setReasons({})
  }

  const setCount = (item: StocktakeItem, value: string) =>
    setCounts((prev) => ({ ...prev, [item.id]: value }))

  const canEdit = permissions.stocktakeManage && active && !['approved', 'cancelled'].includes(active.status)

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader
          title={t('pharmacy.stocktakes.title')}
          subtitle={t('pharmacy.stocktakes.approveHint')}
          action={permissions.stocktakeManage ? <Button onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4" />{t('pharmacy.stocktakes.create')}</Button> : undefined}
        />
        {stocktakes.isLoading ? <TableSkeleton /> : !stocktakes.data?.data.length ? (
          <EmptyState icon={ClipboardCheck} title={t('pharmacy.stocktakes.noStocktakes')} />
        ) : (
          <div className="table-shell border-0 shadow-none">
            <table className="data-table">
              <thead><tr>
                <th>{t('pharmacy.stocktakes.stocktakeNumber')}</th>
                <th>{t('pharmacy.stocktakes.createdAt')}</th>
                <th>{t('pharmacy.stocktakes.warehouse')}</th>
                <th>{t('pharmacy.stocktakes.status')}</th>
                <th>{t('pharmacy.stocktakes.approvedAt')}</th>
                <th className="text-end">{t('common.actions')}</th>
              </tr></thead>
              <tbody>
                {stocktakes.data.data.map((stk) => (
                  <tr key={stk.id}>
                    <td className="font-mono text-xs font-bold text-scarlet-700">{stk.stocktake_number}</td>
                    <td className="text-xs">{formatDate(stk.created_at, locale)}</td>
                    <td>{warehouses.find((w) => w.id === stk.warehouse_id) ? itemLabel(warehouses.find((w) => w.id === stk.warehouse_id), locale) : '—'}</td>
                    <td><PharmacyStatus status={stk.status} /></td>
                    <td className="text-xs">{stk.approved_at ? formatDateTime(stk.approved_at, locale) : '—'}</td>
                    <td className="text-end">
                      <Button size="sm" variant="secondary" onClick={() => openDetail(stk)}>
                        {t('pharmacy.stocktakes.recordCounts')}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination
          page={stocktakes.data?.meta?.pagination?.current_page ?? page}
          lastPage={stocktakes.data?.meta?.pagination?.last_page ?? 1}
          total={stocktakes.data?.meta?.pagination?.total ?? 0}
          from={stocktakes.data?.meta?.pagination?.from ?? null}
          to={stocktakes.data?.meta?.pagination?.to ?? null}
          onChange={setPage}
        />
      </Card>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={t('pharmacy.stocktakes.create')}
        footer={<div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setCreateOpen(false)}>{t('common.cancel')}</Button><Button loading={create.isPending} onClick={() => create.mutate()}>{t('common.save')}</Button></div>}
      >
        <div className="space-y-3">
          <Field label={t('pharmacy.stocktakes.warehouse')}>
            <Select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}>
              <option value="">—</option>
              {warehouses.map((w) => <option key={w.id} value={w.id}>{itemLabel(w, locale)}</option>)}
            </Select>
          </Field>
          <Field label={t('pharmacy.stocktakes.status')}>
            <Select value={partial ? 'partial' : 'full'} onChange={(e) => setPartial(e.target.value === 'partial')}>
              <option value="partial">{t('pharmacy.status.partial')}</option>
              <option value="full">{t('pharmacy.inventory.total')}</option>
            </Select>
          </Field>
          <Field label={t('pharmacy.catalog.notes')}><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        </div>
      </Modal>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={`${t('pharmacy.stocktakes.recordCounts')} · ${active?.stocktake_number ?? ''}`}
        size="2xl"
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => setSelected(null)}>{t('common.close')}</Button>
            {canEdit ? <Button variant="secondary" loading={saveCounts.isPending} onClick={() => saveCounts.mutate()}>{t('pharmacy.stocktakes.recordCounts')}</Button> : null}
            {canEdit ? <Button loading={approve.isPending} onClick={() => { if (window.confirm(t('pharmacy.stocktakes.approveHint'))) approve.mutate(active!.id) }}><CheckCircle className="h-4 w-4" />{t('pharmacy.stocktakes.approve')}</Button> : null}
            {canEdit ? <Button variant="ghost" loading={cancel.isPending} onClick={() => { if (window.confirm(t('pharmacy.stocktakes.cancel'))) cancel.mutate(active!.id) }}><XCircle className="h-4 w-4 text-danger-600" />{t('pharmacy.stocktakes.cancel')}</Button> : null}
          </div>
        }
      >
        {detail.isLoading ? <TableSkeleton rows={4} /> : !active?.items?.length ? (
          <EmptyState icon={ClipboardCheck} title={t('common.noData')} />
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <PharmacyStatus status={active.status} />
              <span className="text-xs text-ink-subtle">{t('pharmacy.stocktakes.approveHint')}</span>
            </div>
            <div className="table-shell border-0 shadow-none">
              <table className="data-table">
                <thead><tr>
                  <th>{t('pharmacy.pos.medication')}</th>
                  <th>{t('pharmacy.inventory.batchNumber')}</th>
                  <th className="text-end">{t('pharmacy.stocktakes.systemQty')}</th>
                  <th className="text-end">{t('pharmacy.stocktakes.countedQty')}</th>
                  <th className="text-end">{t('pharmacy.stocktakes.variance')}</th>
                  <th>{t('pharmacy.inventory.adjustmentReason')}</th>
                </tr></thead>
                <tbody>
                  {active.items.map((item) => {
                    const counted = counts[item.id] !== undefined ? counts[item.id] : (item.counted_quantity != null ? String(item.counted_quantity) : '')
                    const variance = counted !== '' ? Number(counted) - Number(item.system_quantity) : Number(item.variance_quantity ?? 0)
                    return (
                      <tr key={item.id}>
                        <td className="font-semibold">{itemLabel(item.medication, locale)}</td>
                        <td className="font-mono text-xs">{item.batch?.batch_number ?? '—'}</td>
                        <td className="text-end">{money(item.system_quantity)}</td>
                        <td className="text-end">
                          {canEdit ? (
                            <Input className="w-24 text-end" type="number" step="0.001" min="0" value={counted} onChange={(e) => setCount(item, e.target.value)} />
                          ) : counted || '—'}
                        </td>
                        <td className={`text-end font-bold ${variance !== 0 ? (variance > 0 ? 'text-success-700' : 'text-danger-600') : ''}`}>
                          {counted !== '' ? money(variance) : '—'}
                        </td>
                        <td>
                          {canEdit ? (
                            <Input className="w-40" value={reasons[item.id] ?? item.reason ?? ''} onChange={(e) => setReasons((prev) => ({ ...prev, [item.id]: e.target.value }))} />
                          ) : item.reason ?? '—'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
