import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Pill, Plus, Search, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardHeader } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select, Textarea } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { EmptyState, TableSkeleton } from '@/components/ui/PageHeader'
import { Pagination } from '@/components/ui/Pagination'
import { parseApiError } from '@/lib/api'
import { pharmacyApi } from '@/lib/pharmacyApi'
import type { Medication } from '@/lib/types'
import { itemLabel, PharmacyStatus, useMoney, usePharmacy } from './shared'

interface FormState {
  code: string
  name_ar: string
  name_en: string
  scientific_name: string
  brand_name: string
  generic_name: string
  category: string
  drug_class: string
  active_ingredient: string
  dosage_form: string
  form: string
  strength: string
  manufacturer: string
  origin_country: string
  barcode: string
  unit: string
  purchase_unit: string
  sale_unit: string
  conversion_factor: string
  purchase_price: string
  sale_price: string
  unit_price: string
  min_stock: string
  max_stock: string
  reorder_level: string
  rack_location: string
  item_type: 'drug' | 'supply'
  status: 'active' | 'inactive' | 'discontinued'
  notes: string
  initial_quantity: string
  initial_batch_number: string
  initial_expires_at: string
}

const blank: FormState = {
  code: '', name_ar: '', name_en: '', scientific_name: '', brand_name: '', generic_name: '',
  category: '', drug_class: '', active_ingredient: '', dosage_form: '', form: '', strength: '',
  manufacturer: '', origin_country: '', barcode: '', unit: 'box', purchase_unit: 'box', sale_unit: 'box',
  conversion_factor: '1', purchase_price: '0', sale_price: '0', unit_price: '0',
  min_stock: '0', max_stock: '0', reorder_level: '0', rack_location: '',
  item_type: 'drug', status: 'active', notes: '',
  initial_quantity: '', initial_batch_number: '', initial_expires_at: '',
}

function toForm(med: Medication | null): FormState {
  if (!med) return blank
  return {
    ...blank,
    ...Object.fromEntries(Object.keys(blank).map((k) => [k, String((med as unknown as Record<string, unknown>)[k] ?? '')])),
    item_type: med.item_type === 'supply' ? 'supply' : 'drug',
    status: med.status === 'inactive' || med.status === 'discontinued' ? med.status : 'active',
  } as FormState
}

const num = (v: string) => (v === '' ? undefined : Number(v))
const str = (v: string) => (v === '' ? undefined : v)

export function PharmacyCatalog() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const { branchId, locale, permissions } = usePharmacy()
  const money = useMoney()

  const [search, setSearch] = useState('')
  const [itemType, setItemType] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [editing, setEditing] = useState<Medication | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [form, setForm] = useState<FormState>(blank)

  const medications = useQuery({
    queryKey: ['pharmacy', 'medications', branchId, search, itemType, status, page],
    queryFn: () => pharmacyApi.medications({ search, item_type: itemType, status, page, per_page: 25 }),
    enabled: permissions.view,
  })

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['pharmacy'] })
    queryClient.invalidateQueries({ queryKey: ['medications'] })
    queryClient.invalidateQueries({ queryKey: ['prescriptions'] })
  }

  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        code: form.code.trim(),
        name_ar: form.name_ar.trim(),
        name_en: str(form.name_en),
        scientific_name: str(form.scientific_name),
        brand_name: str(form.brand_name),
        generic_name: str(form.generic_name),
        category: str(form.category),
        drug_class: str(form.drug_class),
        active_ingredient: str(form.active_ingredient),
        dosage_form: str(form.dosage_form),
        form: str(form.form),
        strength: str(form.strength),
        manufacturer: str(form.manufacturer),
        origin_country: str(form.origin_country),
        barcode: str(form.barcode),
        unit: str(form.unit),
        purchase_unit: str(form.purchase_unit),
        sale_unit: str(form.sale_unit),
        conversion_factor: num(form.conversion_factor),
        purchase_price: num(form.purchase_price),
        sale_price: num(form.sale_price),
        unit_price: num(form.unit_price),
        min_stock: num(form.min_stock),
        max_stock: num(form.max_stock),
        reorder_level: num(form.reorder_level),
        rack_location: str(form.rack_location),
        item_type: form.item_type,
        status: form.status,
        notes: str(form.notes),
        ...(editing ? {} : {
          branch_id: branchId ?? undefined,
          initial_quantity: num(form.initial_quantity),
          initial_batch_number: str(form.initial_batch_number),
          initial_expires_at: str(form.initial_expires_at),
        }),
      }
      if (editing) return pharmacyApi.updateMedication(editing.id, payload)
      return pharmacyApi.createMedication(payload)
    },
    onSuccess: () => {
      toast.success(editing ? t('common.saved') : t('pharmacy.catalog.add'))
      setModalOpen(false)
      invalidate()
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const remove = useMutation({
    mutationFn: (id: number) => pharmacyApi.deleteMedication(id),
    onSuccess: () => { toast.success(t('common.deleted')); invalidate() },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }))

  const setField = (key: keyof FormState, value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }))

  const cats = useMemo(() => {
    const all = medications.data?.data ?? []
    return Array.from(new Set(all.map((m) => m.category).filter(Boolean) as string[]))
  }, [medications.data])

  const openNew = () => { setEditing(null); setForm(blank); setModalOpen(true) }
  const openEdit = (med: Medication) => { setEditing(med); setForm(toForm(med)); setModalOpen(true) }

  return (
    <Card>
      <CardHeader
        title={t('pharmacy.catalog.title')}
        subtitle={t('pharmacy.catalog.subtitle')}
        action={permissions.catalogManage ? <Button onClick={openNew}><Plus className="h-4 w-4" />{t('pharmacy.catalog.add')}</Button> : undefined}
      />
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-4">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
          <Input
            className="ps-9"
            placeholder={t('pharmacy.catalog.searchPlaceholder')}
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1) }}
          />
        </div>
        <Select className="w-40" value={itemType} onChange={(e) => { setItemType(e.target.value); setPage(1) }}>
          <option value="">{t('pharmacy.catalog.allTypes')}</option>
          <option value="drug">{t('pharmacy.catalog.drug')}</option>
          <option value="supply">{t('pharmacy.catalog.supply')}</option>
        </Select>
        <Select className="w-40" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }}>
          <option value="">{t('pharmacy.catalog.allStatus')}</option>
          <option value="active">{t('pharmacy.status.active')}</option>
          <option value="inactive">{t('pharmacy.status.inactive')}</option>
          <option value="discontinued">{t('pharmacy.status.discontinued')}</option>
        </Select>
      </div>

      {medications.isLoading ? <TableSkeleton /> : !medications.data?.data.length ? (
        <EmptyState icon={Pill} title={t('common.noData')} description={t('pharmacy.catalog.searchPlaceholder')} />
      ) : (
        <div className="table-shell border-0 shadow-none">
          <table className="data-table">
            <thead>
              <tr>
                <th>{t('pharmacy.catalog.code')}</th>
                <th>{t('pharmacy.catalog.name')}</th>
                <th>{t('pharmacy.catalog.itemType')}</th>
                <th>{t('pharmacy.catalog.salePrice')}</th>
                <th className="text-end">{t('pharmacy.catalog.stock')}</th>
                <th>{t('pharmacy.catalog.status')}</th>
                {permissions.catalogManage ? <th className="text-end">{t('common.actions')}</th> : null}
              </tr>
            </thead>
            <tbody>
              {medications.data.data.map((med) => (
                <tr key={med.id}>
                  <td className="font-mono text-xs font-semibold text-ink-muted">{med.code}</td>
                  <td>
                    <p className="font-semibold">{itemLabel(med, locale)}</p>
                    <p className="text-xs text-ink-subtle">{[med.generic_name, med.scientific_name, med.barcode].filter(Boolean).join(' · ') || '—'}</p>
                  </td>
                  <td>{med.item_type === 'supply' ? t('pharmacy.catalog.supply') : t('pharmacy.catalog.drug')}</td>
                  <td className="font-semibold">{money(med.sale_price ?? med.unit_price)}</td>
                  <td className="text-end">
                    <span className={`font-bold ${Number(med.stock_quantity) <= Math.max(Number(med.min_stock ?? 0), Number(med.reorder_level ?? 0)) ? 'text-danger-600' : 'text-ink'}`}>
                      {money(med.stock_quantity)}
                    </span>
                    <span className="ms-1 text-xs text-ink-subtle">{med.sale_unit ?? med.unit}</span>
                  </td>
                  <td><PharmacyStatus status={med.status ?? (med.is_active ? 'active' : 'inactive')} /></td>
                  {permissions.catalogManage ? (
                    <td className="text-end">
                      <div className="inline-flex gap-1">
                        <Button variant="ghost" size="icon" onClick={() => openEdit(med)} aria-label={t('common.edit')}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => { if (window.confirm(t('pharmacy.catalog.deleteConfirm'))) remove.mutate(med.id) }}
                          aria-label={t('common.delete')}
                        >
                          <Trash2 className="h-4 w-4 text-danger-600" />
                        </Button>
                      </div>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Pagination
        page={medications.data?.meta?.pagination?.current_page ?? page}
        lastPage={medications.data?.meta?.pagination?.last_page ?? 1}
        total={medications.data?.meta?.pagination?.total ?? 0}
        from={medications.data?.meta?.pagination?.from ?? null}
        to={medications.data?.meta?.pagination?.to ?? null}
        onChange={setPage}
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? t('pharmacy.catalog.edit') : t('pharmacy.catalog.add')}
        size="2xl"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>{t('common.cancel')}</Button>
            <Button loading={save.isPending} onClick={() => save.mutate()}>{t('common.save')}</Button>
          </div>
        }
      >
        <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); save.mutate() }}>
          <div>
            <p className="mb-3 text-xs font-bold uppercase tracking-wider text-scarlet-700">{t('pharmacy.catalog.title')}</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label={t('pharmacy.catalog.code')} required><Input required value={form.code} onChange={(e) => setField('code', e.target.value)} /></Field>
              <Field label={t('pharmacy.catalog.name')} required className="sm:col-span-2"><Input required value={form.name_ar || form.name_en} onChange={(e) => { setField('name_ar', e.target.value); setField('name_en', e.target.value) }} /></Field>
              <Field label={t('pharmacy.catalog.scientificName')}><Input value={form.scientific_name} onChange={(e) => setField('scientific_name', e.target.value)} /></Field>
              <Field label={t('pharmacy.catalog.brandName')}><Input value={form.brand_name} onChange={(e) => setField('brand_name', e.target.value)} /></Field>
              <Field label={t('pharmacy.catalog.genericName')}><Input value={form.generic_name} onChange={(e) => setField('generic_name', e.target.value)} /></Field>
              <Field label={t('pharmacy.catalog.category')}><Input list="pharmacy-categories" value={form.category} onChange={(e) => setField('category', e.target.value)} /><datalist id="pharmacy-categories">{cats.map((c) => <option key={c} value={c} />)}</datalist></Field>
              <Field label={t('pharmacy.catalog.drugClass')}><Input value={form.drug_class} onChange={(e) => setField('drug_class', e.target.value)} /></Field>
              <Field label={t('pharmacy.catalog.activeIngredient')}><Input value={form.active_ingredient} onChange={(e) => setField('active_ingredient', e.target.value)} /></Field>
              <Field label={t('pharmacy.catalog.form')}><Input value={form.form} onChange={(e) => setField('form', e.target.value)} /></Field>
              <Field label={t('pharmacy.catalog.strength')}><Input value={form.strength} onChange={(e) => setField('strength', e.target.value)} /></Field>
              <Field label={t('pharmacy.catalog.dosageForm')}><Input value={form.dosage_form} onChange={(e) => setField('dosage_form', e.target.value)} /></Field>
              <Field label={t('pharmacy.catalog.manufacturer')}><Input value={form.manufacturer} onChange={(e) => setField('manufacturer', e.target.value)} /></Field>
              <Field label={t('pharmacy.catalog.originCountry')}><Input value={form.origin_country} onChange={(e) => setField('origin_country', e.target.value)} /></Field>
              <Field label={t('pharmacy.catalog.barcode')}><Input value={form.barcode} onChange={(e) => setField('barcode', e.target.value)} /></Field>
              <Field label={t('pharmacy.catalog.rackLocation')}><Input value={form.rack_location} onChange={(e) => setField('rack_location', e.target.value)} /></Field>
              <Field label={t('pharmacy.catalog.itemType')}>
                <Select value={form.item_type} onChange={(e) => set('item_type', e.target.value as FormState['item_type'])}>
                  <option value="drug">{t('pharmacy.catalog.drug')}</option>
                  <option value="supply">{t('pharmacy.catalog.supply')}</option>
                </Select>
              </Field>
              <Field label={t('pharmacy.catalog.status')}>
                <Select value={form.status} onChange={(e) => set('status', e.target.value as FormState['status'])}>
                  <option value="active">{t('pharmacy.status.active')}</option>
                  <option value="inactive">{t('pharmacy.status.inactive')}</option>
                  <option value="discontinued">{t('pharmacy.status.discontinued')}</option>
                </Select>
              </Field>
            </div>
          </div>

          <div>
            <p className="mb-3 text-xs font-bold uppercase tracking-wider text-scarlet-700">{t('pharmacy.pos.items')}</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Field label={t('pharmacy.catalog.purchasePrice')}><Input type="number" step="0.01" min="0" value={form.purchase_price} onChange={(e) => setField('purchase_price', e.target.value)} /></Field>
              <Field label={t('pharmacy.catalog.salePrice')}><Input type="number" step="0.01" min="0" value={form.sale_price} onChange={(e) => setField('sale_price', e.target.value)} /></Field>
              <Field label={t('pharmacy.catalog.unitPrice')}><Input type="number" step="0.01" min="0" value={form.unit_price} onChange={(e) => setField('unit_price', e.target.value)} /></Field>
              <Field label={t('pharmacy.catalog.conversionFactor')}><Input type="number" step="0.0001" min="0.0001" value={form.conversion_factor} onChange={(e) => setField('conversion_factor', e.target.value)} /></Field>
              <Field label={t('pharmacy.catalog.unit')}><Input value={form.unit} onChange={(e) => setField('unit', e.target.value)} /></Field>
              <Field label={t('pharmacy.catalog.purchaseUnit')}><Input value={form.purchase_unit} onChange={(e) => setField('purchase_unit', e.target.value)} /></Field>
              <Field label={t('pharmacy.catalog.saleUnit')}><Input value={form.sale_unit} onChange={(e) => setField('sale_unit', e.target.value)} /></Field>
              <Field label={t('pharmacy.catalog.minStock')}><Input type="number" min="0" value={form.min_stock} onChange={(e) => setField('min_stock', e.target.value)} /></Field>
              <Field label={t('pharmacy.catalog.maxStock')}><Input type="number" min="0" value={form.max_stock} onChange={(e) => setField('max_stock', e.target.value)} /></Field>
              <Field label={t('pharmacy.catalog.reorderLevel')}><Input type="number" min="0" value={form.reorder_level} onChange={(e) => setField('reorder_level', e.target.value)} /></Field>
            </div>
          </div>

          {!editing ? (
            <div>
              <p className="mb-3 text-xs font-bold uppercase tracking-wider text-scarlet-700">{t('pharmacy.catalog.openingStock')}</p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Field label={t('pharmacy.catalog.openingStock')}><Input type="number" step="0.001" min="0" value={form.initial_quantity} onChange={(e) => setField('initial_quantity', e.target.value)} /></Field>
                <Field label={t('pharmacy.inventory.batchNumber')}><Input value={form.initial_batch_number} onChange={(e) => setField('initial_batch_number', e.target.value)} /></Field>
                <Field label={t('pharmacy.inventory.expiresAt')}><Input type="date" value={form.initial_expires_at} onChange={(e) => setField('initial_expires_at', e.target.value)} /></Field>
              </div>
            </div>
          ) : null}

          <Field label={t('pharmacy.catalog.notes')}>
            <Textarea value={form.notes} onChange={(e) => setField('notes', e.target.value)} />
          </Field>
        </form>
      </Modal>
    </Card>
  )
}
