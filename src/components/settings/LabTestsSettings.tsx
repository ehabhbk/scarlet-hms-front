import { useEffect, useState } from 'react'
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
  name_ar: string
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
  name_ar: string
  name_en: string
  unit: string
  reference_range: string
  default_value: string
  sort_order: string
}

const unitGroups = [
  {
    label: 'Hematology',
    units: ['10^9/L', '10^12/L', 'g/dL', '%', 'fL', 'pg', '/µL', 'cells/µL', 'mm³'],
  },
  {
    label: 'Chemistry',
    units: ['mg/dL', 'mg/L', 'g/L', 'mmol/L', 'µmol/L', 'U/L', 'IU/L', 'mEq/L', 'mIU/L', 'ng/mL', 'µg/mL', 'µg/dL', 'pg/mL', 'nmol/L', 'mg/24h', 'g/24h', 'mmol/24h'],
  },
  {
    label: 'Urine & stool',
    units: ['pH', 'SG', 'cells/HPF', 'casts/HPF', 'mg/dL', 'mmol/L', 'mL', 'Negative/Positive'],
  },
  {
    label: 'Other',
    units: ['ratio', 'index', 's', 'min', 'h', '°C', 'kg', 'cm', 'mL', 'L', 'OSM/kg', 'IU/mL', 'mAU/mL'],
  },
]

const emptyTest: TestForm = {
  code: '', name_ar: '', name_en: '', category: '', unit: '', reference_range: '',
  default_value: '', price: '0', is_active: true,
}

const newRow = (param?: LabTestParameter): ParamRow => ({
  key: `row-${param?.id ?? Date.now()}-${Math.random().toString(36).slice(2)}`,
  id: param?.id,
  code: param?.code ?? '',
  name_ar: param?.name_ar ?? '',
  name_en: param?.name_en ?? '',
  unit: param?.unit ?? '',
  reference_range: param?.reference_range ?? '',
  default_value: param?.default_value ?? '',
  sort_order: String(param?.sort_order ?? 0),
})

const UnitSelect = ({ value, onChange }: { value: string; onChange: (value: string) => void }) => (
  <Select value={value} onChange={(event) => onChange(event.target.value)} className="h-8 text-xs">
    <option value="">—</option>
    {unitGroups.map((group) => (
      <optgroup key={group.label} label={group.label}>
        {group.units.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
      </optgroup>
    ))}
  </Select>
)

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
        name_ar: form.name_ar.trim() || nameEn,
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
        if (! row.code.trim() && ! row.name_en.trim() && ! row.name_ar.trim()) continue
        const nameEnValue = row.name_en.trim()
        const rowPayload = {
          code: row.code.trim(),
          name_ar: row.name_ar.trim() || nameEnValue,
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
      name_ar: test.name_ar,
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
            placeholder="Search by test name or code..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <Button onClick={openCreator}>
          <Plus className="h-4 w-4" /> Add test
        </Button>
      </div>

      <div className="table-shell">
        {testsQuery.isLoading ? <TableSkeleton rows={6} /> : rowsData.length ? (
          <table className="data-table">
            <thead>
              <tr>
                <th>Code</th><th>Test</th><th>Category</th><th>Price</th>
                <th>Unit</th><th>Reference</th><th>Default</th><th>Status</th><th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rowsData.map((test) => (
                <tr key={test.id}>
                  <td className="font-mono text-xs">{test.code}</td>
                  <td className="font-semibold">{test.name_en || test.name_ar}</td>
                  <td>{test.category ?? '—'}</td>
                  <td>{test.price}</td>
                  <td>{test.unit ?? '—'}</td>
                  <td>{test.reference_range ?? '—'}</td>
                  <td>{test.default_value ?? '—'}</td>
                  <td>
                    <Badge tone={test.is_active ? 'success' : 'neutral'} dot>
                      {test.is_active ? 'Active' : 'Inactive'}
                    </Badge>
                  </td>
                  <td>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditor(test)}
                        title="Edit test and parameters"
                        className="rounded-lg p-2 text-scarlet-700 transition hover:bg-scarlet-50"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteMutation.mutate(test.id)}
                        title="Delete test"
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
        ) : <EmptyState icon={FlaskConical} title="No tests yet" description="Use “Add test” to create the first laboratory test." />}
      </div>

      <Modal
        open={open}
        onClose={closeModal}
        title={editing ? `Edit test: ${editing.name_en || editing.name_ar}` : 'Add laboratory test'}
        size="2xl"
        footer={
          <>
            <Button variant="outline" onClick={closeModal}>Cancel</Button>
            <Button loading={saveMutation.isPending} onClick={() => saveMutation.mutate()}>Save</Button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Code" required><Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></Field>
          <Field label="Test name (English)" required><Input value={form.name_en} onChange={(e) => setForm({ ...form, name_en: e.target.value })} /></Field>
          <Field label="Arabic name (optional)"><Input value={form.name_ar} onChange={(e) => setForm({ ...form, name_ar: e.target.value })} /></Field>
          <Field label="Category"><Input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="chemistry / hematology..." /></Field>
          <Field label="Unit"><UnitSelect value={form.unit} onChange={(unit) => setForm({ ...form, unit })} /></Field>
          <Field label="Reference range"><Input value={form.reference_range} onChange={(e) => setForm({ ...form, reference_range: e.target.value })} placeholder="12 - 16" /></Field>
          <Field label="Default value"><Input value={form.default_value} onChange={(e) => setForm({ ...form, default_value: e.target.value })} placeholder="e.g. 0 / Negative" /></Field>
          <Field label="Price"><Input type="number" min="0" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></Field>
          <Field label="Status">
            <Select value={form.is_active ? 'active' : 'inactive'} onChange={(e) => setForm({ ...form, is_active: e.target.value === 'active' })}>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </Select>
          </Field>
        </div>

        <div className="mt-5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-ink">Parameters</h3>
              <p className="text-[11px] text-ink-muted">Edit in this window; changes are saved with the test.</p>
            </div>
            <Button size="sm" variant="outline" onClick={() => setRows((current) => [...current, newRow()])}>
              <Plus className="h-4 w-4" /> Add parameter
            </Button>
          </div>

          <div className="table-shell">
            {paramsQuery.isLoading && editing?.id ? <TableSkeleton rows={4} /> : rows.length ? (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Code</th><th>Name (English)</th><th>Unit</th><th>Reference</th>
                    <th>Default</th><th>Order</th><th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, index) => (
                    <tr key={row.key}>
                      <td><Input className="h-8" value={row.code} onChange={(e) => setRows((current) => current.map((item) => item.key === row.key ? { ...item, code: e.target.value } : item))} /></td>
                      <td><Input className="h-8" value={row.name_en} placeholder="e.g. Hemoglobin" onChange={(e) => setRows((current) => current.map((item) => item.key === row.key ? { ...item, name_en: e.target.value } : item))} /></td>
                      <td><UnitSelect value={row.unit} onChange={(unit) => setRows((current) => current.map((item) => item.key === row.key ? { ...item, unit } : item))} /></td>
                      <td><Input className="h-8" value={row.reference_range} onChange={(e) => setRows((current) => current.map((item) => item.key === row.key ? { ...item, reference_range: e.target.value } : item))} /></td>
                      <td><Input className="h-8" value={row.default_value} onChange={(e) => setRows((current) => current.map((item) => item.key === row.key ? { ...item, default_value: e.target.value } : item))} /></td>
                      <td><Input className="h-8 w-16" type="number" value={row.sort_order || String(index + 1)} onChange={(e) => setRows((current) => current.map((item) => item.key === row.key ? { ...item, sort_order: e.target.value } : item))} /></td>
                      <td>
                        <button
                          type="button"
                          onClick={() => {
                            if (row.id) setRemovedIds((current) => [...current, row.id as number])
                            setRows((current) => current.filter((item) => item.key !== row.key))
                          }}
                          title="Remove parameter"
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
                <span>No parameters yet.</span>
                <Button size="sm" variant="outline" onClick={() => setRows([newRow()])}><Plus className="h-4 w-4" /> Add first parameter</Button>
              </div>
            )}
          </div>
        </div>
      </Modal>
    </div>
  )
}
