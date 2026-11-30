import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Building2, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { EmptyState, TableSkeleton } from '@/components/ui/PageHeader'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { Badge } from '@/components/ui/Badge'
import { api, parseApiError } from '@/lib/api'
import { useMeta } from '@/hooks/useMeta'
import type { ApiEnvelope, Department } from '@/lib/types'

type DepartmentForm = {
  branch_id: string
  parent_id: string
  code: string
  name_ar: string
  name_en: string
  type: string
  location: string
  phone: string
  sort_order: string
  is_active: boolean
}

const emptyForm: DepartmentForm = {
  branch_id: '',
  parent_id: '',
  code: '',
  name_ar: '',
  name_en: '',
  type: 'clinic',
  location: '',
  phone: '',
  sort_order: '0',
  is_active: true,
}

const typeLabels: Record<string, string> = {
  clinic: 'عيادة',
  department: 'قسم',
  clinical: 'قسم طبي',
  diagnostics: 'قسم تشخيصي',
  support: 'قسم دعم',
}

function typeLabel(type: string): string {
  return typeLabels[type] ?? type
}

export function DepartmentsSettings() {
  const queryClient = useQueryClient()
  const { data: meta } = useMeta()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Department | null>(null)
  const [form, setForm] = useState<DepartmentForm>(emptyForm)

  const departmentsQuery = useQuery({
    queryKey: ['departments', 'settings'],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<Department[]>>('/departments', { params: { per_page: 200 } })
      return data.data
    },
  })

  const branches = meta?.branches ?? []
  const rows = departmentsQuery.data ?? []

  const parentOptions = useMemo(
    () => rows.filter((department) => department.id !== editing?.id),
    [rows, editing?.id],
  )

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        branch_id: Number(form.branch_id),
        parent_id: form.parent_id ? Number(form.parent_id) : null,
        code: form.code.trim(),
        name_ar: form.name_ar.trim(),
        name_en: form.name_en.trim() || null,
        type: form.type,
        location: form.location.trim() || null,
        phone: form.phone.trim() || null,
        sort_order: Number(form.sort_order || 0),
        is_active: form.is_active,
      }
      if (editing) await api.patch(`/departments/${editing.id}`, payload)
      else await api.post('/departments', payload)
    },
    onSuccess: () => {
      toast.success('تم حفظ القسم بنجاح')
      setOpen(false)
      setEditing(null)
      setForm(emptyForm)
      void queryClient.invalidateQueries({ queryKey: ['departments'] })
      void queryClient.invalidateQueries({ queryKey: ['meta'] })
    },
    onError: (error) => toast.error(parseApiError(error).message || 'تعذر الحفظ'),
  })

  const toggleMutation = useMutation({
    mutationFn: async (department: Department) => {
      await api.patch(`/departments/${department.id}`, { is_active: !department.is_active })
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['departments'] })
      void queryClient.invalidateQueries({ queryKey: ['meta'] })
    },
  })

  const deleteMutation = useMutation({
    mutationFn: async (department: Department) => { await api.delete(`/departments/${department.id}`) },
    onSuccess: () => {
      toast.success('تم حذف القسم')
      void queryClient.invalidateQueries({ queryKey: ['departments'] })
      void queryClient.invalidateQueries({ queryKey: ['meta'] })
    },
    onError: (error) => toast.error(parseApiError(error).message || 'تعذر الحذف'),
  })

  const openEdit = (department: Department) => {
    setEditing(department)
    setForm({
      branch_id: String(department.branch_id),
      parent_id: department.parent_id ? String(department.parent_id) : '',
      code: department.code,
      name_ar: department.name_ar,
      name_en: department.name_en ?? '',
      type: department.type,
      location: department.location ?? '',
      phone: department.phone ?? '',
      sort_order: String(department.sort_order ?? 0),
      is_active: department.is_active,
    })
    setOpen(true)
  }

  return (
    <div>
      <div className="mb-3 flex justify-end">
        <Button onClick={() => {
          setEditing(null)
          setForm({ ...emptyForm, branch_id: branches[0] ? String(branches[0].id) : '' })
          setOpen(true)
        }}>
          <Plus className="h-4 w-4" /> إضافة قسم / عيادة
        </Button>
      </div>

      <div className="table-shell">
        {departmentsQuery.isLoading ? <TableSkeleton rows={6} /> : rows.length ? (
          <table className="data-table">
            <thead>
              <tr>
                <th>الرمز</th><th>الاسم</th><th>النوع</th><th>الفرع</th><th>الترتيب</th><th>الحالة</th><th>الإجراءات</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((department) => (
                <tr key={department.id}>
                  <td className="font-mono text-xs">{department.code}</td>
                  <td className="font-semibold">{department.name_ar}</td>
                  <td>{typeLabel(department.type)}</td>
                  <td>{branches.find((branch) => branch.id === department.branch_id)?.name_ar ?? '—'}</td>
                  <td>{department.sort_order ?? 0}</td>
                  <td>
                    <Badge tone={department.is_active ? 'success' : 'neutral'} dot>
                      {department.is_active ? 'نشط' : 'غير نشط'}
                    </Badge>
                  </td>
                  <td className="flex flex-wrap gap-1">
                    <Button size="sm" variant="ghost" onClick={() => openEdit(department)}>تعديل</Button>
                    <Button size="sm" variant="ghost" onClick={() => toggleMutation.mutate(department)}>
                      {department.is_active ? 'إلغاء النشاط' : 'تفعيل'}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-danger-600"
                      onClick={() => {
                        if (window.confirm(`حذف القسم «${department.name_ar}»؟`)) deleteMutation.mutate(department)
                      }}
                    >
                      حذف
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <EmptyState icon={Building2} title="لا توجد أقسام" description="استخدم زر «إضافة قسم / عيادة» لإنشاء قسم جديد." />}
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? 'تعديل القسم' : 'إضافة قسم / عيادة'}
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(false)}>إلغاء</Button>
            <Button loading={saveMutation.isPending} onClick={() => saveMutation.mutate()}>حفظ</Button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="الفرع" required>
            <Select value={form.branch_id} onChange={(e) => setForm({ ...form, branch_id: e.target.value })}>
              <option value="">اختر الفرع</option>
              {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name_ar}</option>)}
            </Select>
          </Field>
          <Field label="نوع القسم" required>
            <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
              <option value="clinic">عيادة</option>
              <option value="department">قسم</option>
              <option value="clinical">قسم طبي</option>
              <option value="diagnostics">قسم تشخيصي</option>
              <option value="support">قسم دعم</option>
            </Select>
          </Field>
          <Field label="الرمز" required><Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></Field>
          <Field label="الاسم (عربي)" required><Input value={form.name_ar} onChange={(e) => setForm({ ...form, name_ar: e.target.value })} /></Field>
          <Field label="الاسم (إنجليزي)"><Input value={form.name_en} onChange={(e) => setForm({ ...form, name_en: e.target.value })} /></Field>
          <Field label="القسم التابع له">
            <Select value={form.parent_id} onChange={(e) => setForm({ ...form, parent_id: e.target.value })}>
              <option value="">بدون</option>
              {parentOptions.map((department) => <option key={department.id} value={department.id}>{department.name_ar}</option>)}
            </Select>
          </Field>
          <Field label="الموقع"><Input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} /></Field>
          <Field label="الهاتف"><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
          <Field label="ترتيب العرض"><Input type="number" min="0" value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: e.target.value })} /></Field>
          <Field label="الحالة">
            <Select value={form.is_active ? 'active' : 'inactive'} onChange={(e) => setForm({ ...form, is_active: e.target.value === 'active' })}>
              <option value="active">نشط</option>
              <option value="inactive">غير نشط</option>
            </Select>
          </Field>
        </div>
      </Modal>
    </div>
  )
}
