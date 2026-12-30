import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { AlertTriangle, Printer, Receipt, RotateCcw, ShoppingBag, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardHeader } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select, Textarea } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { EmptyState, TableSkeleton } from '@/components/ui/PageHeader'
import { Pagination } from '@/components/ui/Pagination'
import { Tabs } from '@/components/ui/Tabs'
import { api } from '@/lib/api'
import { parseApiError } from '@/lib/api'
import { pharmacyApi } from '@/lib/pharmacyApi'
import { formatDateTime, patientDisplayName } from '@/lib/format'
import type { ApiEnvelope, Patient, PharmacySale, Prescription } from '@/lib/types'
import { itemLabel, PharmacyStatus, useMoney, usePharmacy } from './shared'
import { printPharmacyReceipt } from './printReceipt'
import { SaleReturnModal } from './SaleReturnModal'

interface CartLine {
  medication_id: number
  prescription_item_id?: number
  quantity: string
  unit_price: string
  discount_amount: string
  tax_amount: string
}

const emptyLine = (medicationId: number, unitPrice: number, prescriptionItemId?: number): CartLine => ({
  medication_id: medicationId,
  prescription_item_id: prescriptionItemId,
  quantity: '1',
  unit_price: String(unitPrice ?? 0),
  discount_amount: '0',
  tax_amount: '0',
})

export function PharmacyPos() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const { branchId, locale, warehouses, currentShift, permissions, refresh } = usePharmacy()
  const money = useMoney()

  const [view, setView] = useState<'new' | 'history'>('new')
  const [mode, setMode] = useState<'walk_in' | 'prescription'>('walk_in')
  const [patientSearch, setPatientSearch] = useState('')
  const [patientId, setPatientId] = useState('')
  const [prescriptionId, setPrescriptionId] = useState('')
  const [warehouseId, setWarehouseId] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('cash')
  const [paidAmount, setPaidAmount] = useState('')
  const [paymentReference, setPaymentReference] = useState('')
  const [notes, setNotes] = useState('')
  const [coveragePercent, setCoveragePercent] = useState('')
  const [medicationSearch, setMedicationSearch] = useState('')
  const [cart, setCart] = useState<CartLine[]>([])

  const [historySearch, setHistorySearch] = useState('')
  const [historyFrom, setHistoryFrom] = useState('')
  const [historyTo, setHistoryTo] = useState('')
  const [historyPage, setHistoryPage] = useState(1)
  const [receipt, setReceipt] = useState<PharmacySale | null>(null)
  const [returnSaleId, setReturnSaleId] = useState<number | null>(null)
  const [searchParams] = useSearchParams()

  useEffect(() => {
    const rx = searchParams.get('prescription_id')
    if (rx) {
      setMode('prescription')
      setPrescriptionId(rx)
      setView('new')
    }
  }, [searchParams])

  const patients = useQuery({
    queryKey: ['pharmacy', 'patients-picker', patientSearch],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<Patient[]>>('/patients', { params: { search: patientSearch, per_page: 20 } })
      return data.data
    },
    enabled: view === 'new',
  })

  const medications = useQuery({
    queryKey: ['pharmacy', 'medications-pos'],
    queryFn: () => pharmacyApi.medications({ status: 'active', per_page: 100 }),
    enabled: view === 'new',
  })

  const prescriptions = useQuery({
    queryKey: ['pharmacy', 'prescriptions-pos', branchId],
    queryFn: async () => {
      const [p1, p2] = await Promise.all([
        pharmacyApi.prescriptions({ branch_id: branchId, status: 'pending', per_page: 50 }),
        pharmacyApi.prescriptions({ branch_id: branchId, status: 'partially_dispensed', per_page: 50 }),
      ])
      return { ...p1, data: [...(p1.data ?? []), ...(p2.data ?? [])] }
    },
    enabled: view === 'new' && mode === 'prescription',
  })

  const sales = useQuery({
    queryKey: ['pharmacy', 'sales', branchId, historySearch, historyFrom, historyTo, historyPage],
    queryFn: () => pharmacyApi.sales({
      branch_id: branchId, search: historySearch, date_from: historyFrom, date_to: historyTo,
      page: historyPage, per_page: 25,
    }),
    enabled: view === 'history',
  })

  const medMap = useMemo(() => new Map((medications.data?.data ?? []).map((m) => [m.id, m])), [medications.data])
  const selectedPrescription = (prescriptions.data?.data ?? []).find((p) => String(p.id) === prescriptionId)
  const filteredMeds = useMemo(() => {
    const term = medicationSearch.trim().toLowerCase()
    const list = medications.data?.data ?? []
    if (!term) return list.slice(0, 40)
    return list.filter((m) => `${m.code} ${m.name_ar} ${m.name_en ?? ''} ${m.barcode ?? ''}`.toLowerCase().includes(term)).slice(0, 40)
  }, [medications.data, medicationSearch])

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['pharmacy'] })
    queryClient.invalidateQueries({ queryKey: ['medications'] })
    queryClient.invalidateQueries({ queryKey: ['prescriptions'] })
    refresh()
  }

  const openShift = useMutation({
    mutationFn: () => pharmacyApi.openShift({ branch_id: branchId, opening_cash: 0 }),
    onSuccess: () => { toast.success(t('pharmacy.shifts.openShift')); invalidate() },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const selectPrescription = (id: string) => {
    setPrescriptionId(id)
    const rx: Prescription | undefined = (prescriptions.data?.data ?? []).find((p) => String(p.id) === id)
    if (!rx) return
    setPatientId(String(rx.patient_id))
    setCart((rx.items ?? [])
      .filter((item) => Number(item.remaining_quantity ?? (Number(item.quantity) - Number(item.dispensed_quantity ?? 0))) > 0)
      .map((item) => ({
        medication_id: item.medication_id,
        prescription_item_id: item.id,
        quantity: String(Number(item.remaining_quantity ?? (Number(item.quantity) - Number(item.dispensed_quantity ?? 0)))),
        unit_price: String(Number(item.medication?.effective_sale_price ?? item.medication?.sale_price ?? item.unit_price ?? 0)),
        discount_amount: '0',
        tax_amount: '0',
      })))
  }

  useEffect(() => {
    if (!prescriptionId || cart.length > 0) return
    const rx = (prescriptions.data?.data ?? []).find((p) => String(p.id) === prescriptionId)
    if (rx) selectPrescription(prescriptionId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prescriptionId, prescriptions.data])

  const addToCart = (medicationId: number) => {
    const med = medMap.get(medicationId)
    if (!med) return
    const existing = cart.find((line) => line.medication_id === medicationId && !line.prescription_item_id)
    if (existing) {
      setCart((prev) => prev.map((line) => line === existing
        ? { ...line, quantity: String(Number(line.quantity) + 1) }
        : line))
      return
    }
    setCart((prev) => [...prev, emptyLine(medicationId, Number(med.effective_sale_price ?? med.sale_price ?? med.unit_price ?? 0))])
  }

  const setLine = (index: number, patch: Partial<CartLine>) =>
    setCart((prev) => prev.map((line, i) => i === index ? { ...line, ...patch } : line))

  const totals = cart.reduce((acc, line) => {
    const qty = Number(line.quantity) || 0
    const gross = qty * (Number(line.unit_price) || 0)
    acc.gross += gross
    acc.discount += Number(line.discount_amount) || 0
    acc.tax += Number(line.tax_amount) || 0
    acc.total += Math.max(0, gross - (Number(line.discount_amount) || 0) + (Number(line.tax_amount) || 0))
    return acc
  }, { gross: 0, discount: 0, tax: 0, total: 0 })

  const createSale = useMutation({
    mutationFn: () => {
      const warehouse = warehouses.find((w) => String(w.id) === warehouseId) ?? warehouses.find((w) => w.is_default) ?? warehouses[0]
      return pharmacyApi.createSale({
        branch_id: branchId,
        warehouse_id: warehouse?.id,
        shift_id: currentShift?.id,
        require_open_shift: true,
        patient_id: patientId ? Number(patientId) : undefined,
        prescription_id: mode === 'prescription' && prescriptionId ? Number(prescriptionId) : undefined,
        payment_method: paymentMethod,
        paid_amount: paidAmount === '' ? undefined : Number(paidAmount),
        payment_reference: paymentReference || undefined,
        coverage_percent: coveragePercent === '' ? undefined : Number(coveragePercent),
        notes: notes || undefined,
        items: cart.map((line) => ({
          medication_id: line.medication_id,
          prescription_item_id: line.prescription_item_id,
          quantity: Number(line.quantity),
          unit_price: Number(line.unit_price),
          discount_amount: Number(line.discount_amount) || 0,
          tax_amount: Number(line.tax_amount) || 0,
        })),
      })
    },
    onSuccess: (sale) => {
      toast.success(`${t('pharmacy.pos.completeSale')} آ· ${sale.sale_number}`)
      setReceipt(sale)
      setCart([])
      setPaidAmount('')
      setPaymentReference('')
      setNotes('')
      setPrescriptionId('')
      invalidate()
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const resetSale = () => {
    setCart([])
    setPatientId('')
    setPrescriptionId('')
    setPaidAmount('')
    setPaymentReference('')
    setNotes('')
    setCoveragePercent('')
    setMode('walk_in')
  }

  return (
    <div className="space-y-5">
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs
            items={[
              { id: 'new', label: t('pharmacy.pos.newSale') },
              { id: 'history', label: t('pharmacy.pos.saleReturns') },
            ]}
            value={view}
            onChange={(id) => setView(id as 'new' | 'history')}
          />
          <div className="flex items-center gap-2 text-xs">
            {currentShift ? (
              <span className="rounded-full bg-success-50 px-3 py-1 font-semibold text-success-700 ring-1 ring-success-100">
                {t('pharmacy.shifts.currentShift')}: {formatDateTime(currentShift.opened_at, locale)}
              </span>
            ) : (
              <span className="flex items-center gap-1.5 rounded-full bg-warning-50 px-3 py-1 font-semibold text-warning-700 ring-1 ring-warning-100">
                <AlertTriangle className="h-3.5 w-3.5" /> {t('pharmacy.shifts.noOpenShift')}
                {permissions.shiftManage ? (
                  <Button size="sm" variant="secondary" loading={openShift.isPending} onClick={() => openShift.mutate()} className="ms-1">
                    {t('pharmacy.shifts.openShift')}
                  </Button>
                ) : null}
              </span>
            )}
          </div>
        </div>
      </Card>

      {view === 'new' ? (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
          <div className="space-y-5 xl:col-span-2">
            <Card className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Tabs
                  items={[
                    { id: 'walk_in', label: t('pharmacy.pos.walkIn') },
                    { id: 'prescription', label: t('pharmacy.pos.prescription') },
                  ]}
                  value={mode}
                  onChange={(id) => { setMode(id as 'walk_in' | 'prescription'); setCart([]); setPrescriptionId('') }}
                />
                <Button variant="ghost" size="sm" onClick={resetSale}>{t('common.clear')}</Button>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label={t('pharmacy.pos.patient')}>
                  <div className="space-y-2">
                    <Input placeholder={t('common.search')} value={patientSearch} onChange={(e) => setPatientSearch(e.target.value)} />
                    <Select value={patientId} onChange={(e) => setPatientId(e.target.value)}>
                      <option value="">{t('common.all')}</option>
                      {(patients.data ?? []).map((p) => (
                                                <option key={p.id} value={p.id}>{p.mrn} - {patientDisplayName(p, locale)}</option>
                      ))}
                    </Select>
                  </div>
                </Field>
                <Field label={t('pharmacy.pos.warehouse')}>
                  <Select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}>
                    <option value="">{warehouses.find((w) => w.is_default)?.name_ar ?? t('pharmacy.pos.warehouse')}</option>
                    {warehouses.map((w) => <option key={w.id} value={w.id}>{itemLabel(w, locale)}</option>)}
                  </Select>
                </Field>
                {mode === 'prescription' ? (
                  <Field label={t('pharmacy.pos.prescriptionNo')} className="sm:col-span-2">
                    <Select value={prescriptionId} onChange={(e) => selectPrescription(e.target.value)}>
                      <option value="">--</option>
                      {(prescriptions.data?.data ?? []).map((rx) => (
                        <option key={rx.id} value={rx.id}>
                          {rx.prescription_number} - {patientDisplayName(rx.patient, locale)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                ) : null}
              </div>
              {mode === 'prescription' && selectedPrescription ? (
                <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-scarlet-100 bg-scarlet-50/60 px-4 py-3 text-sm">
                  <span className="font-semibold text-scarlet-800">{selectedPrescription.prescription_number}</span>
                  <span className="text-ink-muted">|</span>
                  <span className="font-medium text-ink">{patientDisplayName(selectedPrescription.patient, locale)}</span>
                  {selectedPrescription.patient?.mrn ? <span className="rounded-md bg-white px-2 py-0.5 text-xs font-semibold text-ink-muted ring-1 ring-line">{selectedPrescription.patient.mrn}</span> : null}
                  <span className="text-ink-muted">|</span>
                  <span className="text-xs text-ink-muted">{(selectedPrescription.items ?? []).length} {t('pharmacy.pos.items')}</span>
                </div>
              ) : null}
            </Card>

            <Card>
              <CardHeader title={t('pharmacy.pos.items')} />
              <div className="flex flex-wrap items-end gap-2 border-b border-line px-5 py-4">
                <Field label={t('pharmacy.pos.medication')} className="min-w-56 flex-1">
                  <Input placeholder={t('pharmacy.catalog.searchPlaceholder')} value={medicationSearch} onChange={(e) => setMedicationSearch(e.target.value)} />
                </Field>
                <Field label={t('pharmacy.pos.addItem')} className="min-w-56 flex-1">
                  <Select value="" onChange={(e) => e.target.value && addToCart(Number(e.target.value))}>
                    <option value="">{t('pharmacy.pos.selectMedication')}</option>
                    {filteredMeds.map((m) => (
                                            <option key={m.id} value={m.id}>{itemLabel(m, locale)} ({m.code}) | {money(m.sale_price ?? m.unit_price)} | Stock: {m.stock_quantity ?? 0}</option>
                    ))}
                  </Select>
                </Field>
              </div>

              {!cart.length ? (
                <EmptyState icon={ShoppingBag} title={t('pharmacy.pos.noItems')} />
              ) : (
                <div className="table-shell border-0 shadow-none">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>{t('pharmacy.pos.medication')}</th>
                        <th>{t('pharmacy.pos.qty')}</th>
                        <th>{t('pharmacy.pos.price')}</th>
                        <th>{t('pharmacy.pos.discount')}</th>
                        <th>{t('pharmacy.pos.tax')}</th>
                        <th className="text-end">{t('pharmacy.pos.lineTotal')}</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {cart.map((line, index) => (
                        <tr key={`${line.medication_id}-${line.prescription_item_id ?? index}`}>
                          <td className="font-semibold">{itemLabel(medMap.get(line.medication_id), locale)}</td>
                          <td><Input className="w-20" type="number" step="0.001" min="0.001" value={line.quantity} onChange={(e) => setLine(index, { quantity: e.target.value })} /></td>
                          <td><Input className="w-24" type="number" step="0.01" min="0" value={line.unit_price} onChange={(e) => setLine(index, { unit_price: e.target.value })} /></td>
                          <td><Input className="w-20" type="number" step="0.01" min="0" value={line.discount_amount} onChange={(e) => setLine(index, { discount_amount: e.target.value })} /></td>
                          <td><Input className="w-20" type="number" step="0.01" min="0" value={line.tax_amount} onChange={(e) => setLine(index, { tax_amount: e.target.value })} /></td>
                          <td className="text-end font-bold">{money(Math.max(0, (Number(line.quantity) || 0) * (Number(line.unit_price) || 0) - (Number(line.discount_amount) || 0) + (Number(line.tax_amount) || 0)))}</td>
                          <td className="text-end">
                            <Button variant="ghost" size="icon" onClick={() => setCart((prev) => prev.filter((_, i) => i !== index))} aria-label={t('pharmacy.pos.removeItem')}>
                              <Trash2 className="h-4 w-4 text-danger-600" />
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>

          <Card className="h-fit overflow-hidden border-scarlet-100 p-0 shadow-md">
            <div className="bg-gradient-to-br from-scarlet-700 to-scarlet-900 px-5 py-5 text-white">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/70">{t('pharmacy.pos.total')}</p>
              <p className="mt-2 text-3xl font-extrabold">{money(totals.total)}</p>
              <p className="mt-1 text-xs text-white/70">{cart.length} {t('pharmacy.pos.items')}</p>
            </div>
            <div className="space-y-3 p-5">
              <div className="flex justify-between text-sm"><span className="text-ink-muted">{t('pharmacy.pos.subtotal')}</span><span className="font-semibold">{money(totals.gross)}</span></div>
              <div className="flex justify-between text-sm"><span className="text-ink-muted">{t('pharmacy.pos.discount')}</span><span className="font-semibold text-danger-600">-{money(totals.discount)}</span></div>
              <div className="flex justify-between text-sm"><span className="text-ink-muted">{t('pharmacy.pos.tax')}</span><span className="font-semibold">+{money(totals.tax)}</span></div>
              <div className="flex justify-between border-t border-line pt-3 text-base font-extrabold text-ink"><span>{t('pharmacy.pos.net')}</span><span>{money(totals.total)}</span></div>
              <p className="rounded-xl bg-info-50 p-3 text-xs leading-relaxed text-info-700">{t('pharmacy.pos.insuranceNote')}</p>

              <div className="grid grid-cols-2 gap-3 pt-2">
                <Field label={t('pharmacy.pos.paymentMethod')}>
                  <Select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                    <option value="cash">{t('pharmacy.pos.cash')}</option>
                    <option value="card">{t('pharmacy.pos.card')}</option>
                    <option value="insurance">{t('pharmacy.pos.insurance')}</option>
                    <option value="credit">{t('pharmacy.pos.credit')}</option>
                  </Select>
                </Field>
                <Field label={t('pharmacy.pos.paidAmount')}>
                  <Input type="number" step="0.01" min="0" placeholder={String(totals.total)} value={paidAmount} onChange={(e) => setPaidAmount(e.target.value)} />
                </Field>
                <Field label={t('pharmacy.purchasing.reference')}>
                  <Input value={paymentReference} onChange={(e) => setPaymentReference(e.target.value)} />
                </Field>
                <Field label={t('pharmacy.rx.insurance')}>
                  <Input type="number" step="1" min="0" max="100" placeholder="%" value={coveragePercent} onChange={(e) => setCoveragePercent(e.target.value)} />
                </Field>
              </div>
              <Field label={t('pharmacy.catalog.notes')}>
                <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
              </Field>

              <Button
                className="w-full"
                size="lg"
                loading={createSale.isPending}
                disabled={!cart.length || !currentShift}
                onClick={() => createSale.mutate()}
              >
                {t('pharmacy.pos.completeSale')}
              </Button>
              {!currentShift ? <p className="text-center text-xs font-medium text-danger-600">{t('pharmacy.pos.openShiftRequired')}</p> : null}
            </div>
          </Card>
        </div>
      ) : (
        <Card>
          <CardHeader title={t('pharmacy.pos.saleReturns')} />
          <div className="flex flex-wrap items-end gap-3 border-b border-line px-5 py-4">
            <Field label={t('common.search')} className="min-w-48 flex-1">
              <Input placeholder={t('pharmacy.pos.saleNumber')} value={historySearch} onChange={(e) => { setHistorySearch(e.target.value); setHistoryPage(1) }} />
            </Field>
            <Field label={t('pharmacy.reports.from')} className="w-40"><Input type="date" value={historyFrom} onChange={(e) => { setHistoryFrom(e.target.value); setHistoryPage(1) }} /></Field>
            <Field label={t('pharmacy.reports.to')} className="w-40"><Input type="date" value={historyTo} onChange={(e) => { setHistoryTo(e.target.value); setHistoryPage(1) }} /></Field>
          </div>
          {sales.isLoading ? <TableSkeleton /> : !sales.data?.data.length ? (
            <EmptyState icon={Receipt} title={t('pharmacy.pos.noSales')} />
          ) : (
            <div className="table-shell border-0 shadow-none">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t('pharmacy.pos.saleNumber')}</th>
                    <th>{t('pharmacy.pos.soldAt')}</th>
                    <th>{t('pharmacy.pos.patient')}</th>
                    <th>{t('pharmacy.pos.paymentMethod')}</th>
                    <th className="text-end">{t('pharmacy.dashboard.insurance')}</th>
                    <th className="text-end">{t('pharmacy.pos.patientShare')}</th>
                    <th className="text-end">{t('pharmacy.pos.total')}</th>
                    <th>{t('pharmacy.catalog.status')}</th>
                    <th className="text-end">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {sales.data.data.map((sale) => (
                    <tr key={sale.id}>
                      <td className="font-mono text-xs font-bold text-scarlet-700">{sale.sale_number}</td>
                      <td className="text-xs">{formatDateTime(sale.sold_at, locale)}</td>
                      <td>{patientDisplayName(sale.patient, locale)}</td>
                      <td>{sale.payment_method ?? 'â€”'}</td>
                      <td className="text-end">{money(sale.insurance_amount)}</td>
                      <td className="text-end">{money(sale.patient_amount)}</td>
                      <td className="text-end font-bold">{money(sale.total)}</td>
                      <td><PharmacyStatus status={sale.status} /></td>
                      <td className="text-end">
                        <div className="inline-flex gap-1">
                          <Button variant="ghost" size="icon" title={t('pharmacy.pos.receipt')} onClick={() => setReceipt(sale)}><Printer className="h-4 w-4" /></Button>
                          {permissions.salesReturn && sale.status !== 'returned' ? (
                            <Button variant="ghost" size="icon" title={t('pharmacy.pos.return')} onClick={() => setReturnSaleId(sale.id)}><RotateCcw className="h-4 w-4" /></Button>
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
            page={sales.data?.meta?.pagination?.current_page ?? historyPage}
            lastPage={sales.data?.meta?.pagination?.last_page ?? 1}
            total={sales.data?.meta?.pagination?.total ?? 0}
            from={sales.data?.meta?.pagination?.from ?? null}
            to={sales.data?.meta?.pagination?.to ?? null}
            onChange={setHistoryPage}
          />
        </Card>
      )}

      <Modal
        open={Boolean(receipt)}
        onClose={() => setReceipt(null)}
        title={`${t('pharmacy.pos.receipt')} آ· ${receipt?.sale_number ?? ''}`}
        size="lg"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setReceipt(null)}>{t('common.close')}</Button>
            {receipt ? <Button onClick={() => printPharmacyReceipt(receipt, locale)}><Printer className="h-4 w-4" />{t('pharmacy.pos.print')}</Button> : null}
          </div>
        }
      >
        {receipt ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-surface-muted/60 p-4 text-sm sm:grid-cols-3">
              <div><p className="text-xs text-ink-subtle">{t('pharmacy.pos.saleNumber')}</p><p className="font-bold">{receipt.sale_number}</p></div>
              <div><p className="text-xs text-ink-subtle">{t('pharmacy.pos.soldAt')}</p><p className="font-semibold">{formatDateTime(receipt.sold_at, locale)}</p></div>
              <div><p className="text-xs text-ink-subtle">{t('pharmacy.rx.insurance')}</p><p className="font-semibold">{receipt.insurance_provider?.name ?? 'â€”'}</p></div>
              <div><p className="text-xs text-ink-subtle">{t('pharmacy.pos.patient')}</p><p className="font-semibold">{patientDisplayName(receipt.patient, locale)}</p></div>
              <div><p className="text-xs text-ink-subtle">{t('pharmacy.dashboard.insurance')}</p><p className="font-semibold">{money(receipt.insurance_amount)}</p></div>
              <div><p className="text-xs text-ink-subtle">{t('pharmacy.pos.patientShare')}</p><p className="font-semibold">{money(receipt.patient_amount)}</p></div>
            </div>
            <div className="table-shell border-0 shadow-none">
              <table className="data-table">
                <thead><tr>
                  <th>{t('pharmacy.pos.medication')}</th>
                  <th>{t('pharmacy.pos.qty')}</th>
                  <th>{t('pharmacy.pos.price')}</th>
                  <th className="text-end">{t('pharmacy.pos.lineTotal')}</th>
                </tr></thead>
                <tbody>
                  {(receipt.items ?? []).map((item) => (
                    <tr key={item.id}>
                      <td>{itemLabel(item.medication, locale)}</td>
                      <td>{money(item.quantity)}</td>
                      <td>{money(item.unit_price)}</td>
                      <td className="text-end font-bold">{money(item.line_total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-between border-t border-line pt-3 text-lg font-extrabold">
              <span>{t('pharmacy.pos.total')}</span><span>{money(receipt.total)}</span>
            </div>
          </div>
        ) : null}
      </Modal>

      <SaleReturnModal saleId={returnSaleId} onClose={() => setReturnSaleId(null)} />
    </div>
  )
}

