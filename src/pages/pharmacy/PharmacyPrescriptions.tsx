import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { ClipboardList, Search, ShoppingCart } from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardHeader } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select, Textarea } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { EmptyState, TableSkeleton } from '@/components/ui/PageHeader'
import { Pagination } from '@/components/ui/Pagination'
import { parseApiError } from '@/lib/api'
import { pharmacyApi } from '@/lib/pharmacyApi'
import { formatDateTime, patientDisplayName } from '@/lib/format'
import type { Prescription } from '@/lib/types'
import { itemLabel, PharmacyStatus, useMoney, usePharmacy } from './shared'

interface DispenseLine {
  prescription_item_id: number
  medication_id: number
  quantity: string
}

export function PharmacyPrescriptions() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { branchId, locale, warehouses, currentShift, permissions } = usePharmacy()
  const money = useMoney()

  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<Prescription | null>(null)
  const [lines, setLines] = useState<DispenseLine[]>([])
  const [notes, setNotes] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('cash')

  const list = useQuery({
    queryKey: ['pharmacy', 'prescriptions', branchId, search, status, page],
    queryFn: () => pharmacyApi.prescriptions({ branch_id: branchId, search, status, page, per_page: 20 }),
    enabled: permissions.rxView,
  })

  const detail = useQuery({
    queryKey: ['pharmacy', 'prescription', selected?.id],
    queryFn: () => pharmacyApi.prescription(selected!.id),
    enabled: Boolean(selected),
  })

  const meds = useQuery({
    queryKey: ['pharmacy', 'medications-active'],
    queryFn: () => pharmacyApi.medications({ status: 'active', per_page: 100 }),
    enabled: Boolean(selected) && permissions.rxDispense,
  })

  const activeRx = detail.data ?? selected

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['pharmacy'] })
    queryClient.invalidateQueries({ queryKey: ['prescriptions'] })
    queryClient.invalidateQueries({ queryKey: ['medications'] })
  }

  const openDispense = (rx: Prescription) => {
    setSelected(rx)
    setNotes('')
    const items = rx.items ?? []
    setLines(items
      .filter((item) => Number(item.remaining_quantity ?? item.quantity - item.dispensed_quantity) > 0)
      .map((item) => ({
        prescription_item_id: item.id,
        medication_id: item.medication_id,
        quantity: String(Number(item.remaining_quantity ?? item.quantity - item.dispensed_quantity)),
      })))
  }

  const dispense = useMutation({
    mutationFn: async () => {
      if (!activeRx) throw new Error('No prescription selected')
      const warehouse = warehouses.find((w) => w.is_default) ?? warehouses[0]
      return pharmacyApi.dispensePrescription(activeRx.id, {
        items: lines
          .filter((line) => Number(line.quantity) > 0)
          .map((line) => ({
            prescription_item_id: line.prescription_item_id,
            medication_id: Number(line.medication_id),
            quantity: Number(line.quantity),
          })),
        branch_id: branchId,
        warehouse_id: warehouse?.id,
        shift_id: currentShift?.id,
        payment_method: paymentMethod,
        dispense_notes: notes || undefined,
      })
    },
    onSuccess: () => {
      toast.success(t('pharmacy.rx.dispense'))
      setSelected(null)
      invalidate()
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const cancelRx = useMutation({
    mutationFn: (id: number) => pharmacyApi.cancelPrescription(id),
    onSuccess: () => { toast.success(t('pharmacy.rx.cancel')); invalidate() },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const medicationOptions = useMemo(
    () => (meds.data?.data ?? []).map((m) => ({ id: m.id, label: itemLabel(m, locale), code: m.code, stock: Number(m.stock_quantity ?? 0) })),
    [meds.data, locale],
  )

  const setLine = (id: number, patch: Partial<DispenseLine>) =>
    setLines((prev) => prev.map((line) => line.prescription_item_id === id ? { ...line, ...patch } : line))

  return (
    <Card>
      <CardHeader title={t('pharmacy.rx.title')} subtitle={t('pharmacy.rx.subtitle')} />
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-4">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
          <Input className="ps-9" placeholder={t('pharmacy.rx.searchPlaceholder')} value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} />
        </div>
        <Select className="w-48" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }}>
          <option value="">{t('pharmacy.rx.allStatus')}</option>
          <option value="pending">{t('pharmacy.status.pending')}</option>
          <option value="partially_dispensed">{t('pharmacy.status.partially_dispensed')}</option>
          <option value="dispensed">{t('pharmacy.status.dispensed')}</option>
          <option value="cancelled">{t('pharmacy.status.cancelled')}</option>
        </Select>
      </div>

      {list.isLoading ? <TableSkeleton /> : !list.data?.data.length ? (
        <EmptyState icon={ClipboardList} title={t('pharmacy.rx.noPrescriptions')} />
      ) : (
        <div className="table-shell border-0 shadow-none">
          <table className="data-table">
            <thead>
              <tr>
                <th>{t('pharmacy.catalog.code')}</th>
                <th>{t('pharmacy.rx.patient')}</th>
                <th>{t('pharmacy.rx.doctor')}</th>
                <th>{t('pharmacy.rx.insurance')}</th>
                <th>{t('pharmacy.rx.prescribedAt')}</th>
                <th>{t('pharmacy.catalog.status')}</th>
                <th className="text-end">{t('common.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {list.data.data.map((rx) => (
                <tr key={rx.id}>
                  <td className="font-mono text-xs font-bold text-scarlet-700">{rx.prescription_number}</td>
                  <td>
                    <p className="font-semibold">{patientDisplayName(rx.patient, locale)}</p>
                    <p className="text-xs text-ink-subtle">{rx.patient?.mrn ?? '-'}</p>
                  </td>
                  <td>{rx.doctor?.name ?? '-'}</td>
                  <td>{rx.insurance_provider?.name ?? '-'}</td>
                  <td className="text-xs">{formatDateTime(rx.prescribed_at ?? rx.created_at, locale)}</td>
                  <td><PharmacyStatus status={rx.status} /></td>
                  <td className="text-end">
                    <div className="inline-flex gap-1">
                      {permissions.rxDispense && rx.status !== 'dispensed' && rx.status !== 'cancelled' ? (
                        <>
                          <Button size="sm" variant="secondary" onClick={() => navigate(`/pharmacy?section=pos&prescription_id=${rx.id}`)}>
                            <ShoppingCart className="h-3.5 w-3.5" />
                            {t('pharmacy.pos.title', { defaultValue: 'POS' })}
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => openDispense(rx)}>
                            {t('pharmacy.rx.dispense')}
                          </Button>
                        </>
                      ) : null}
                      {permissions.manage && rx.status !== 'dispensed' && rx.status !== 'cancelled' ? (
                        <Button size="sm" variant="ghost" onClick={() => { if (window.confirm(t('pharmacy.rx.cancel'))) cancelRx.mutate(rx.id) }}>
                          {t('pharmacy.rx.cancel')}
                        </Button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Pagination
        page={list.data?.meta?.pagination?.current_page ?? page}
        lastPage={list.data?.meta?.pagination?.last_page ?? 1}
        total={list.data?.meta?.pagination?.total ?? 0}
        from={list.data?.meta?.pagination?.from ?? null}
        to={list.data?.meta?.pagination?.to ?? null}
        onChange={setPage}
      />

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={activeRx ? `${t('pharmacy.rx.dispense')} · ${activeRx.prescription_number}` : t('pharmacy.rx.dispense')}
        size="xl"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setSelected(null)}>{t('common.cancel')}</Button>
            <Button loading={dispense.isPending} disabled={!lines.some((l) => Number(l.quantity) > 0)} onClick={() => dispense.mutate()}>
              {t('pharmacy.rx.dispenseSelected')}
            </Button>
          </div>
        }
      >
        {detail.isLoading ? <TableSkeleton rows={3} /> : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-surface-muted/60 p-3 text-sm sm:grid-cols-4">
              <div><p className="text-xs text-ink-subtle">{t('pharmacy.rx.patient')}</p><p className="font-semibold">{patientDisplayName(activeRx?.patient, locale)}</p></div>
              <div><p className="text-xs text-ink-subtle">{t('pharmacy.rx.doctor')}</p><p className="font-semibold">{activeRx?.doctor?.name ?? '—'}</p></div>
              <div><p className="text-xs text-ink-subtle">{t('pharmacy.rx.insurance')}</p><p className="font-semibold">{activeRx?.insurance_provider?.name ?? '—'}</p></div>
              <div><p className="text-xs text-ink-subtle">{t('pharmacy.catalog.status')}</p>{activeRx ? <PharmacyStatus status={activeRx.status} /> : null}</div>
            </div>

            <div className="table-shell border-0 shadow-none">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t('pharmacy.rx.items')}</th>
                    <th>{t('pharmacy.rx.prescribedQty')}</th>
                    <th>{t('pharmacy.rx.dispensedQty')}</th>
                    <th>{t('pharmacy.rx.remainingQty')}</th>
                    <th>{t('pharmacy.pos.qty')}</th>
                    <th>{t('pharmacy.catalog.itemType')}</th>
                  </tr>
                </thead>
                <tbody>
                  {(activeRx?.items ?? []).map((item) => {
                    const line = lines.find((l) => l.prescription_item_id === item.id)
                    const remaining = Number(item.remaining_quantity ?? (Number(item.quantity) - Number(item.dispensed_quantity ?? 0)))
                    return (
                      <tr key={item.id}>
                        <td>
                          <p className="font-semibold">{itemLabel(item.medication, locale)}</p>
                          <p className="text-xs text-ink-subtle">{[item.dosage, item.frequency, item.duration, item.instructions].filter(Boolean).join(' · ') || '—'}</p>
                        </td>
                        <td>{money(item.quantity)}</td>
                        <td>{money(item.dispensed_quantity)}</td>
                        <td className="font-bold">{money(remaining)}</td>
                        <td>
                          {line ? (
                            <Input
                              type="number"
                              className="w-24"
                              step="0.001"
                              min="0"
                              max={remaining}
                              value={line.quantity}
                              onChange={(e) => setLine(item.id, { quantity: e.target.value })}
                            />
                          ) : <span className="text-ink-subtle">—</span>}
                        </td>
                        <td>
                          {line && medicationOptions.length ? (
                            <Select
                              className="w-56"
                              value={String(line.medication_id)}
                              onChange={(e) => setLine(item.id, { medication_id: Number(e.target.value) })}
                              title={t('pharmacy.rx.dispense')}
                            >
                              {medicationOptions.map((m) => (
                                <option key={m.id} value={m.id}>{m.label} ({m.stock})</option>
                              ))}
                            </Select>
                          ) : <span className="text-xs text-ink-subtle">{itemLabel(item.medication, locale)}</span>}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label={t('pharmacy.pos.paymentMethod')}>
                <Select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                  <option value="cash">{t('pharmacy.pos.cash')}</option>
                  <option value="card">{t('pharmacy.pos.card')}</option>
                  <option value="insurance">{t('pharmacy.pos.insurance')}</option>
                  <option value="credit">{t('pharmacy.pos.credit')}</option>
                </Select>
              </Field>
              <Field label={t('pharmacy.rx.pharmacyNotes')}>
                <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
              </Field>
            </div>
          </div>
        )}
      </Modal>
    </Card>
  )
}
