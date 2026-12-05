import { useEffect, useId, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, FlaskConical, Search, Trash2, Pencil } from 'lucide-react'
import { toast } from 'sonner'
import { EmptyState, TableSkeleton } from '@/components/ui/PageHeader'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { Badge } from '@/components/ui/Badge'
import { api, parseApiError } from '@/lib/api'
import type { ApiEnvelope, LabTest, LabTestParameter } from '@/lib/types'

type TestForm = {
  code: string
  name_en: string
  category: string
  unit: string
  reference_range: string
  default_value: string
  price: string
  is_active: boolean
}

type ParamRow = {
  key: string
  id?: number
  code: string
  name_en: string
  unit: string
  reference_range: string
  default_value: string
  sort_order: string
}

const unitGroups = [
  {
    label: 'أمراض الدم',
    units: ['10^9/L', '10^12/L', 'g/dL', '%', 'fL', 'pg', '/µL', 'cells/µL', 'mm³'],
  },
  {
    label: 'الكيمياء',
    units: ['mg/dL', 'mg/L', 'g/L', 'mmol/L', 'µmol/L', 'U/L', 'IU/L', 'mEq/L', 'mIU/L', 'ng/mL', 'µg/mL', 'µg/dL', 'pg/mL', 'nmol/L', 'mg/24h', 'g/24h', 'mmol/24h'],
  },
  {
    label: 'البول والبراز',
    units: ['pH', 'SG', 'cells/HPF', 'casts/HPF', 'mg/dL', 'mmol/L', 'mL', 'Negative/Positive'],
  },
  {
    label: 'أخرى',
    units: ['ratio', 'index', 's', 'min', 'h', '°C', 'kg', 'cm', 'mL', 'L', 'OSM/kg', 'IU/mL', 'mAU/mL'],
  },
]

const emptyTest: TestForm = {
  code: '', name_en: '', category: '', unit: '', reference_range: '',
  default_value: '', price: '0', is_active: true,
}

const newRow = (param?: LabTestParameter): ParamRow => ({
  key: `row-${param?.id ?? Date.now()}-${Math.random().toString(36).slice(2)}`,
  id: param?.id,
  code: param?.code ?? '',
  name_en: param?.name_en ?? '',
  unit: param?.unit ?? '',
  reference_range: param?.reference_range ?? '',
  default_value: param?.default_value ?? '',
  sort_order: String(param?.sort_order ?? 0),
})

const unitOptions = [...new Set(unitGroups.flatMap((group) => group.units))]

const UnitSelect = ({ value, onChange }: { value: string; onChange: (value: string) => void }) => {
  const listId = useId()

  return (
    <>
      <Input
        list={listId}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="اكتب الوحدة أو اخترها…"
        className="h-8 text-xs"
        dir="ltr"
      />
      <datalist id={listId}>
        {unitOptions.map((unit) => <option key={unit} value={unit} />)}
      </datalist>
    </>
  )
}

export function LabTestsSettings() {
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<LabTest | null>(null)
  const [form, setForm] = useState<TestForm>(emptyTest)
  const [rows, setRows] = useState<ParamRow[]>([])
  const [removedIds, setRemovedIds] = useState<number[]>([])
  const [loadedFor, setLoadedFor] = useState<number | null>(null)

  const testsQuery = useQuery({
    queryKey: ['lab-tests', 'settings', search],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<LabTest[]>>('/lab-tests', { params: { per_page: 100, search } })
      return data.data
    },
  })

  const paramsQuery = useQuery({
    queryKey: ['lab-test-parameters', editing?.id ?? 'new'],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<LabTestParameter[]>>(`/lab-tests/${editing!.id}/parameters`)
      return data.data
    },
    enabled: open && Boolean(editing?.id),
  })

  useEffect(() => {
    if (! open || ! editing?.id || ! paramsQuery.data || loadedFor === editing.id) return
    setRows(paramsQuery.data.map((param) => newRow(param)))
    setRemovedIds([])
    setLoadedFor(editing.id)
  }, [open, editing?.id, paramsQuery.data, loadedFor])

  const closeModal = () => {
    setOpen(false)
    setEditing(null)
    setForm(emptyTest)
    setRows([])
    setRemovedIds([])
    setLoadedFor(null)
  }

  const saveMutation = useMutation({
    mutationFn: async () => {
      const nameEn = form.name_en.trim()
      const payload = {
        code: form.code.trim(),
        name_ar: nameEn,
        name_en: nameEn || null,
        category: form.category.trim() || null,
        unit: form.unit || null,
        reference_range: form.reference_range.trim() || null,
        default_value: form.default_value.trim() || null,
        price: Number(form.price || 0),
        is_active: form.is_active,
      }
      const response = editing
        ? await api.patch<ApiEnvelope<LabTest>>(`/lab-tests/${editing.id}`, payload)
        : await api.post<ApiEnvelope<LabTest>>('/lab-tests', payload)
      const testId = response.data.data.id

      for (const id of removedIds) {
        await api.delete(`/lab-test-parameters/${id}`)
      }

      for (const [index, row] of rows.entries()) {
        if (! row.code.trim() && ! row.name_en.trim()) continue
        const nameEnValue = row.name_en.trim()
        const rowPayload = {
          code: row.code.trim(),
          name_ar: nameEnValue,
          name_en: nameEnValue || null,
          unit: row.unit || null,
          reference_range: row.reference_range.trim() || null,
          default_value: row.default_value.trim() || null,
          sort_order: Number(row.sort_order || index + 1),
        }
        if (row.id) await api.patch(`/lab-test-parameters/${row.id}`, rowPayload)
        else await api.post(`/lab-tests/${testId}/parameters`, rowPayload)
      }
    },
    onSuccess: () => {
      toast.success('تم حفظ الفحص والباراميترات بنجاح')
      closeModal()
      void queryClient.invalidateQueries({ queryKey: ['lab-tests'] })
      void queryClient.invalidateQueries({ queryKey: ['lab-test-parameters'] })
    },
    onError: (error) => toast.error(parseApiError(error).message || 'تعذر الحفظ'),
  })

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => { await api.delete(`/lab-tests/${id}`) },
    onSuccess: () => {
      toast.success('تم حذف الفحص')
      void queryClient.invalidateQueries({ queryKey: ['lab-tests'] })
    },
    onError: (error) => toast.error(parseApiError(error).message || 'تعذر الحذف'),
  })

  const openEditor = (test: LabTest) => {
    setEditing(test)
    setForm({
      code: test.code,
      name_en: test.name_en ?? '',
      category: test.category ?? '',
      unit: test.unit ?? '',
      reference_range: test.reference_range ?? '',
      default_value: test.default_value ?? '',
      price: String(test.price),
      is_active: test.is_active,
    })
    setRows([])
    setRemovedIds([])
    setLoadedFor(null)
    setOpen(true)
  }

  const openCreator = () => {
    setEditing(null)
    setForm(emptyTest)
    setRows([])
    setRemovedIds([])
    setLoadedFor(null)
    setOpen(true)
  }

  const rowsData = testsQuery.data ?? []

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
          <Input
            className="ps-9"
            placeholder="ابحث باسم الفحص أو الكود..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <Button onClick={openCreator}>
          <Plus className="h-4 w-4" /> إضافة فحص
        </Button>
      </div>

      <div className="table-shell">
        {testsQuery.isLoading ? <TableSkeleton rows={6} /> : rowsData.length ? (
          <table className="data-table">
            <thead>
              <tr>
                <th>الكود</th><th>الفحص</th><th>الفئة</th><th>السعر</th>
                <th>الوحدة</th><th>المدى الطبيعي</th><th>القيمة الافتراضية</th><th>الحالة</th><th>الإجراءات</th>
              </tr>
            </thead>
            <tbody>
              {rowsData.map((test) => (
                <tr key={test.id}>
                  <td className="font-mono text-xs" dir="ltr">{test.code}</td>
                  <td className="font-semibold">{test.name_en || test.name_ar}</td>
                  <td>{test.category ?? '—'}</td>
                  <td>{test.price}</td>
                  <td>{test.unit ?? '—'}</td>
                  <td>{test.reference_range ?? '—'}</td>
                  <td>{test.default_value ?? '—'}</td>
                  <td>
                    <Badge tone={test.is_active ? 'success' : 'neutral'} dot>
                      {test.is_active ? 'نشط' : 'غير نشط'}
                    </Badge>
                  </td>
                  <td>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditor(test)}
                        title="تعديل الفحص والباراميترات"
                        aria-label="تعديل الفحص والباراميترات"
                        className="rounded-lg p-2 text-scarlet-700 transition hover:bg-scarlet-50"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteMutation.mutate(test.id)}
                        title="حذف الفحص"
                        aria-label="حذف الفحص"
                        className="rounded-lg p-2 text-danger-600 transition hover:bg-danger-50"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <EmptyState icon={FlaskConical} title="لا توجد فحوصات بعد" description="استخدم «إضافة فحص» لإنشاء أول فحص مختبر." />}
      </div>

      <Modal
        open={open}
        onClose={closeModal}
        title={editing ? `تعديل الفحص: ${editing.name_en || editing.name_ar}` : 'إضافة فحص مختبر'}
        size="2xl"
        footer={
          <>
            <Button variant="outline" onClick={closeModal}>إلغاء</Button>
            <Button loading={saveMutation.isPending} onClick={() => saveMutation.mutate()}>حفظ</Button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="الكود" required><Input dir="ltr" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></Field>
          <Field label="اسم الفحص (بالإنجليزية)" required><Input dir="ltr" value={form.name_en} onChange={(e) => setForm({ ...form, name_en: e.target.value })} /></Field>
          <Field label="الفئة"><Input dir="ltr" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="chemistry / hematology..." /></Field>
          <Field label="الوحدة"><UnitSelect value={form.unit} onChange={(unit) => setForm({ ...form, unit })} /></Field>
          <Field label="المدى الطبيعي"><Input dir="ltr" value={form.reference_range} onChange={(e) => setForm({ ...form, reference_range: e.target.value })} placeholder="12 - 16" /></Field>
          <Field label="القيمة الافتراضية"><Input dir="ltr" value={form.default_value} onChange={(e) => setForm({ ...form, default_value: e.target.value })} placeholder="مثال: 0 / Negative" /></Field>
          <Field label="السعر"><Input type="number" min="0" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></Field>
          <Field label="الحالة">
            <Select value={form.is_active ? 'active' : 'inactive'} onChange={(e) => setForm({ ...form, is_active: e.target.value === 'active' })}>
              <option value="active">نشط</option>
              <option value="inactive">غير نشط</option>
            </Select>
          </Field>
        </div>

        <div className="mt-5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-ink">الباراميترات</h3>
              <p className="text-[11px] text-ink-muted">تعدّلها من هذه النافذة، ويتم حفظها مع الفحص.</p>
            </div>
            <Button size="sm" variant="outline" onClick={() => setRows((current) => [...current, newRow()])}>
              <Plus className="h-4 w-4" /> إضافة برميتر
            </Button>
          </div>

          <div className="table-shell">
            {paramsQuery.isLoading && editing?.id ? <TableSkeleton rows={4} /> : rows.length ? (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>الكود</th><th>الاسم (بالإنجليزية)</th><th>الوحدة</th><th>المدى الطبيعي</th>
                    <th>القيمة الافتراضية</th><th>الترتيب</th><th aria-label="الإجراءات" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, index) => (
                    <tr key={row.key}>
                      <td><Input className="h-8" dir="ltr" value={row.code} onChange={(e) => setRows((current) => current.map((item) => item.key === row.key ? { ...item, code: e.target.value } : item))} /></td>
                      <td><Input className="h-8" dir="ltr" value={row.name_en} placeholder="مثال: Hemoglobin" onChange={(e) => setRows((current) => current.map((item) => item.key === row.key ? { ...item, name_en: e.target.value } : item))} /></td>
                      <td><UnitSelect value={row.unit} onChange={(unit) => setRows((current) => current.map((item) => item.key === row.key ? { ...item, unit } : item))} /></td>
                      <td><Input className="h-8" dir="ltr" value={row.reference_range} onChange={(e) => setRows((current) => current.map((item) => item.key === row.key ? { ...item, reference_range: e.target.value } : item))} /></td>
                      <td><Input className="h-8" dir="ltr" value={row.default_value} onChange={(e) => setRows((current) => current.map((item) => item.key === row.key ? { ...item, default_value: e.target.value } : item))} /></td>
                      <td><Input className="h-8 w-16" type="number" value={row.sort_order || String(index + 1)} onChange={(e) => setRows((current) => current.map((item) => item.key === row.key ? { ...item, sort_order: e.target.value } : item))} /></td>
                      <td>
                        <button
                          type="button"
                          onClick={() => {
                            if (row.id) setRemovedIds((current) => [...current, row.id as number])
                            setRows((current) => current.filter((item) => item.key !== row.key))
                          }}
                          title="حذف البرميتر"
                          aria-label="حذف البرميتر"
                          className="rounded-lg p-2 text-danger-600 transition hover:bg-danger-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="flex items-center justify-between gap-3 px-4 py-6 text-xs text-ink-muted">
                <span>لا توجد باراميترات بعد.</span>
                <Button size="sm" variant="outline" onClick={() => setRows([newRow()])}><Plus className="h-4 w-4" /> إضافة أول برميتر</Button>
              </div>
            )}
          </div>
        </div>
      </Modal>
    </div>
  )
}
