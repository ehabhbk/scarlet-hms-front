import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import {
  Building2,
  Check,
  FlaskConical,
  Lock,
  MoreHorizontal,
  Pencil,
  Play,
  Plus,
  Printer,
  ScanLine,
  Search,
  Square,
  Stethoscope,
  Ticket,
  Trash2,
  Unlock,
  UserPlus,
  UserRound,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Field, Input, Select, Textarea } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { PageHeader, TableSkeleton } from '@/components/ui/PageHeader'
import { useAnyPermission, useMeta, usePermission } from '@/hooks/useMeta'
import { api, parseApiError } from '@/lib/api'
import { useFinance } from '@/lib/finance'
import { todayInput } from '@/lib/format'
import type {
  ApiEnvelope,
  InsuranceProvider,
  LabTest,
  PaymentMethodsBootstrap,
  RadiologyStudy,
  ReceptionDepartment,
  ReceptionShiftBrief,
  ReceptionShiftSummary,
  ReceptionStaffMember,
  ReceptionVisit,
  ReceptionVisitItem,
  Service,
} from '@/lib/types'
import { printThermalReceipt } from '@/utils/printThermalReceipt'

type PatientForm = {
  name: string
  phone: string
  gender: string
  age: string
  address: string
  insurance_provider_id: string
}

type ExtraForm = { payment_method_id: string; notes: string }
type DiscountInput = { type: 'percent' | 'amount'; value: string }
type DiscountKind = 'service' | 'lab' | 'radiology'
type CatalogKind = 'services' | 'lab-tests' | 'radiology-studies'
type CatalogForm = { name_ar: string; name_en: string; price: string; code: string }
type WorkspaceTab = 'services' | 'tests'

type SelectedItem = {
  key: string
  type: DiscountKind
  id: number
  name: string
  price: number
  doctor_id: string
  nurse_id: string
}

type PatientGroup = {
  patient: ReceptionVisit['patient']
  visits: ReceptionVisit[]
}

type ItemTarget = { item: ReceptionVisitItem; visit: ReceptionVisit }

const emptyPatient: PatientForm = {
  name: '',
  phone: '',
  gender: 'male',
  age: '',
  address: '',
  insurance_provider_id: '',
}

const emptyExtra: ExtraForm = { payment_method_id: '', notes: '' }
const emptyCatalog: CatalogForm = { name_ar: '', name_en: '', price: '', code: '' }

const discountKey = (type: DiscountKind, id: number) => `${type}-${id}`

const toggleId = (values: number[], id: number) =>
  values.includes(id) ? values.filter((value) => value !== id) : [...values, id]

const itemName = (item: { name_ar?: string | null; name_en?: string | null }, locale: string) =>
  (locale === 'ar' ? item.name_ar : item.name_en || item.name_ar) ?? ''

export function ReceptionPage() {
  const { t } = useTranslation()
  const { locale, money, date, organization } = useFinance()
  const { data: meta } = useMeta()
  const queryClient = useQueryClient()
  const canManageShift = usePermission('reception.shift.manage')
  const canDiscount = usePermission('reception.discount')
  const canManage = useAnyPermission(['reception.manage', 'payments.collect'])

  const [selectedShiftId, setSelectedShiftId] = useState<number | null>(null)
  const [shiftModalOpen, setShiftModalOpen] = useState(false)
  const [departmentsModalOpen, setDepartmentsModalOpen] = useState(false)
  const [selectedDepartmentId, setSelectedDepartmentId] = useState('')
  const [patientFormOpen, setPatientFormOpen] = useState(false)
  const [patientForm, setPatientForm] = useState<PatientForm>(emptyPatient)
  const [selectedPatientId, setSelectedPatientId] = useState<number | null>(null)
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('services')
  const [extraForm, setExtraForm] = useState<ExtraForm>(emptyExtra)
  const [serviceIds, setServiceIds] = useState<number[]>([])
  const [labIds, setLabIds] = useState<number[]>([])
  const [studyIds, setStudyIds] = useState<number[]>([])
  const [assignments, setAssignments] = useState<Record<number, { doctor_id: string; nurse_id: string }>>({})
  const [discountInputs, setDiscountInputs] = useState<Record<string, DiscountInput>>({})
  const [serviceSearch, setServiceSearch] = useState('')
  const [labSearch, setLabSearch] = useState('')
  const [studySearch, setStudySearch] = useState('')
  const [shiftForm, setShiftForm] = useState({ opening_balance: '', notes: '' })
  const [catalogKind, setCatalogKind] = useState<CatalogKind>('services')
  const [catalogForm, setCatalogForm] = useState<CatalogForm>(emptyCatalog)
  const [catalogOpen, setCatalogOpen] = useState(false)
  const [editTarget, setEditTarget] = useState<ItemTarget | null>(null)
  const [editForm, setEditForm] = useState({ doctor_id: '', nurse_id: '', discount_type: 'percent', discount_value: '' })
  const [deleteItemTarget, setDeleteItemTarget] = useState<ItemTarget | null>(null)
  const [deletePaymentTarget, setDeletePaymentTarget] = useState<ReceptionVisit | null>(null)

  const settingValue = (key: string): unknown => {
    const setting = meta?.settings.find((item) => item.key === key)
    return setting?.value ?? null
  }
  const receiptWidth = String(settingValue('reception_receipt_width') ?? '80') === '58' ? '58' : '80'
  const autoPrint = settingValue('reception_auto_print_receipt') === true
  const allowPreviousEdits = settingValue('reception_allow_edit_previous_shifts') === true

  const shiftsQuery = useQuery({
    queryKey: ['reception', 'shifts'],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<ReceptionShiftBrief[]>>('/reception/shifts', { params: { per_page: 50 } })
      return data.data
    },
  })

  const shiftQuery = useQuery({
    queryKey: ['reception', 'shift', selectedShiftId ?? 'current'],
    queryFn: async () => {
      const url = selectedShiftId ? `/reception/shifts/${selectedShiftId}` : '/reception/shifts/current'
      const { data } = await api.get<ApiEnvelope<ReceptionShiftSummary | null>>(url)
      return data.data
    },
  })

  const shift = shiftQuery.data
  const shiftNumber = shift?.shift?.shift_number ?? '—'
  const activeShiftId = selectedShiftId ?? shift?.shift?.id ?? null
  const shiftDate = shift?.shift?.shift_date ?? todayInput()
  const viewingHistory = selectedShiftId !== null && shift?.shift?.status === 'closed'
  const shiftOpen = shift?.shift?.status === 'open'

  const departmentsQuery = useQuery({
    queryKey: ['reception', 'departments', shiftDate],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<ReceptionDepartment[]>>('/reception/departments', {
        params: { date: shiftDate },
      })
      return data.data
    },
  })

  const providersQuery = useQuery({
    queryKey: ['insurance-providers', 'reception'],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<InsuranceProvider[]>>('/insurance-providers?per_page=100')
      return data.data
    },
  })

  const servicesQuery = useQuery({
    queryKey: ['services', 'reception'],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<Service[]>>('/services?per_page=100&is_active=true')
      return data.data
    },
  })

  const methodsQuery = useQuery({
    queryKey: ['payment-methods'],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<PaymentMethodsBootstrap>>('/payment-methods?active_only=1')
      return data.data
    },
  })

  const labTestsQuery = useQuery({
    queryKey: ['lab-tests', 'reception'],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<LabTest[]>>('/lab-tests?per_page=100&is_active=true')
      return data.data
    },
  })

  const studiesQuery = useQuery({
    queryKey: ['radiology-studies', 'reception'],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<RadiologyStudy[]>>('/radiology-studies?per_page=100&is_active=true')
      return data.data
    },
  })

  const staffQuery = useQuery({
    queryKey: ['reception', 'staff', selectedDepartmentId],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<ReceptionStaffMember[]>>('/reception/staff', {
        params: { department_id: Number(selectedDepartmentId) },
      })
      return data.data
    },
    enabled: Boolean(selectedDepartmentId),
  })

  const patientVisitsQuery = useQuery({
    queryKey: ['reception-visits', 'department', activeShiftId, selectedDepartmentId],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<ReceptionVisit[]>>('/reception/visits', {
        params: {
          shift_id: activeShiftId ?? undefined,
          department_id: Number(selectedDepartmentId),
          per_page: 100,
        },
      })
      return data.data
    },
    enabled: Boolean(activeShiftId && selectedDepartmentId),
  })

  const departments = departmentsQuery.data ?? []
  const openDepartments = shift?.open_departments ?? []
  const selectedDepartment = departments.find((item) => String(item.id) === selectedDepartmentId)
  const providers = providersQuery.data ?? []
  const services = servicesQuery.data ?? []
  const methods = methodsQuery.data?.payment_methods ?? []
  const labTests = labTestsQuery.data ?? []
  const studies = studiesQuery.data ?? []
  const staff = staffQuery.data ?? []
  const doctors = staff.filter((member) => member.roles.some((role) => role.name !== 'nurse'))
  const nurses = staff.filter((member) => member.roles.some((role) => role.name === 'nurse'))

  const patientGroups = useMemo<PatientGroup[]>(() => {
    const byPatient = new Map<number, PatientGroup>()
    for (const visit of patientVisitsQuery.data ?? []) {
      const patientId = visit.patient?.id
      if (! patientId) continue
      const group = byPatient.get(patientId) ?? { patient: visit.patient, visits: [] }
      group.visits.push(visit)
      byPatient.set(patientId, group)
    }
    return [...byPatient.values()].sort((a, b) => b.visits[0].id - a.visits[0].id)
  }, [patientVisitsQuery.data])

  const selectedGroup = patientGroups.find((group) => group.patient.id === selectedPatientId) ?? null
  const selectedPatientVisits = selectedGroup?.visits ?? []

  const selectedItems = useMemo<SelectedItem[]>(() => {
    const result: SelectedItem[] = []
    for (const service of services) {
      if (! serviceIds.includes(service.id)) continue
      result.push({
        key: discountKey('service', service.id),
        type: 'service',
        id: service.id,
        name: itemName(service, locale),
        price: Number(service.price),
        doctor_id: assignments[service.id]?.doctor_id ?? '',
        nurse_id: assignments[service.id]?.nurse_id ?? '',
      })
    }
    for (const test of labTests) {
      if (! labIds.includes(test.id)) continue
      result.push({
        key: discountKey('lab', test.id),
        type: 'lab',
        id: test.id,
        name: itemName(test, locale),
        price: Number(test.price),
        doctor_id: '',
        nurse_id: '',
      })
    }
    for (const study of studies) {
      if (! studyIds.includes(study.id)) continue
      result.push({
        key: discountKey('radiology', study.id),
        type: 'radiology',
        id: study.id,
        name: itemName(study, locale),
        price: Number(study.price),
        doctor_id: '',
        nurse_id: '',
      })
    }
    return result
  }, [services, labTests, studies, serviceIds, labIds, studyIds, assignments, locale])

  const discountAmountFor = (item: SelectedItem) => {
    const input = discountInputs[item.key]
    if (! input || input.value === '') return 0
    const value = Number(input.value)
    if (! Number.isFinite(value) || value < 0) return 0
    const amount = input.type === 'percent' ? (item.price * value) / 100 : value
    return Math.min(item.price, Math.max(0, amount))
  }

  const selectedGross = selectedItems.reduce((sum, item) => sum + item.price, 0)
  const selectedDiscount = selectedItems.reduce((sum, item) => sum + discountAmountFor(item), 0)
  const selectedNet = selectedGross - selectedDiscount

  const filteredServices = services.filter((service) => {
    const needle = serviceSearch.trim().toLowerCase()
    return ! needle || `${service.name_ar} ${service.name_en ?? ''} ${service.code ?? ''}`.toLowerCase().includes(needle)
  })
  const filteredLabTests = labTests.filter((test) => {
    const needle = labSearch.trim().toLowerCase()
    return ! needle || `${test.name_ar} ${test.name_en ?? ''} ${test.code ?? ''}`.toLowerCase().includes(needle)
  })
  const filteredStudies = studies.filter((study) => {
    const needle = studySearch.trim().toLowerCase()
    return ! needle || `${study.name_ar} ${study.name_en ?? ''} ${study.code ?? ''}`.toLowerCase().includes(needle)
  })

  const assignedItems = selectedPatientVisits.flatMap((visit) =>
    (visit.items ?? []).map((item) => ({ item, visit })),
  )
  const visibleAssignedItems = assignedItems.filter(({ item }) =>
    workspaceTab === 'services' ? item.type === 'service' : item.type !== 'service',
  )

  const canEditVisit = (visit: ReceptionVisit) => Boolean(visit.is_editable) && canManage

  const invalidateReception = () => {
    void queryClient.invalidateQueries({ queryKey: ['reception'] })
    void queryClient.invalidateQueries({ queryKey: ['reception-visits'] })
    void queryClient.invalidateQueries({ queryKey: ['services'] })
    void queryClient.invalidateQueries({ queryKey: ['lab-tests'] })
    void queryClient.invalidateQueries({ queryKey: ['radiology-studies'] })
    void queryClient.invalidateQueries({ queryKey: ['patients'] })
    void queryClient.invalidateQueries({ queryKey: ['journal-entries'] })
    void queryClient.invalidateQueries({ queryKey: ['chart-of-accounts'] })
    void queryClient.invalidateQueries({ queryKey: ['insurance-claims'] })
  }

  const resetDraft = () => {
    setServiceIds([])
    setLabIds([])
    setStudyIds([])
    setAssignments({})
    setDiscountInputs({})
    setExtraForm({ ...emptyExtra, payment_method_id: methods[0] ? String(methods[0].id) : '' })
    setServiceSearch('')
    setLabSearch('')
    setStudySearch('')
    setWorkspaceTab('services')
  }

  const printReceipt = (visit: ReceptionVisit) => {
    const lines: Array<{ label: string; value: string; strong?: boolean }> = [
      {
        label: locale === 'ar' ? 'اسم المريض' : 'Patient',
        value: locale === 'ar' ? visit.patient_name : visit.patient.name_en || visit.patient.name_ar,
      },
      {
        label: locale === 'ar' ? 'القسم' : 'Department',
        value: itemName(visit.department, locale),
      },
      { label: locale === 'ar' ? 'رقم الدور' : 'Queue number', value: visit.queue_label, strong: true },
    ]

    if (visit.items?.length) {
      for (const item of visit.items) {
        const typeLabel = locale === 'ar'
          ? item.type === 'lab' ? 'فحص' : item.type === 'radiology' ? 'أشعة' : 'خدمة'
          : item.type === 'lab' ? 'Lab' : item.type === 'radiology' ? 'Radiology' : 'Service'
        lines.push({
          label: typeLabel,
          value: item.reference_number ? `${itemName(item, locale)} (${item.reference_number})` : itemName(item, locale),
        })
        lines.push({
          label: locale === 'ar' ? 'السعر' : 'Price',
          value: money(Number(item.net_price ?? item.price)),
        })
        if (item.doctor_name) lines.push({ label: locale === 'ar' ? 'الطبيب' : 'Doctor', value: item.doctor_name })
        if (item.nurse_name) lines.push({ label: locale === 'ar' ? 'الممرض' : 'Nurse', value: item.nurse_name })
        if (Number(item.discount_amount) > 0) {
          lines.push({ label: locale === 'ar' ? 'الخصم' : 'Discount', value: money(Number(item.discount_amount)) })
        }
      }
    } else if (visit.service_name) {
      lines.push({ label: locale === 'ar' ? 'الخدمة' : 'Service', value: visit.service_name })
      lines.push({ label: locale === 'ar' ? 'سعر الخدمة' : 'Service price', value: money(Number(visit.service_price)) })
    }

    if (Number(visit.discount_amount) > 0) {
      lines.push({ label: locale === 'ar' ? 'إجمالي الخصم' : 'Total discount', value: money(Number(visit.discount_amount)) })
    }
    if (visit.insurance_provider) {
      lines.push({ label: locale === 'ar' ? 'شركة التأمين' : 'Insurance company', value: visit.insurance_provider.name })
      lines.push({
        label: locale === 'ar' ? 'تحمل المريض' : 'Patient share',
        value: money(Number(visit.patient_amount ?? visit.amount)),
      })
      lines.push({
        label: locale === 'ar' ? 'تحمل الشركة' : 'Company share',
        value: money(Number(visit.insurance_company_amount ?? 0)),
      })
    }
    if (visit.payment_method_name) {
      lines.push({
        label: locale === 'ar' ? 'طريقة الدفع' : 'Payment method',
        value: locale === 'ar'
          ? visit.payment_method_name
          : visit.payment_method?.name_en || visit.payment_method_name,
      })
    }

    lines.push({
      label: locale === 'ar' ? 'رقم الإيصال' : 'Receipt ID',
      value: `${visit.receipt_number} (#${visit.id})`,
    })
    lines.push({
      label: locale === 'ar' ? 'تم التحصل بواسطة' : 'Collected by',
      value: `${visit.collected_by_name} (@${visit.collected_by.username})`,
    })

    const printed = printThermalReceipt({
      title: locale === 'ar' ? 'إيصال استقبال' : 'Reception receipt',
      organization,
      locale,
      width: receiptWidth,
      lines,
      totalLabel: locale === 'ar' ? 'المبلغ المدفوع' : 'Amount paid',
      totalValue: Number(visit.amount) > 0 ? money(Number(visit.amount)) : undefined,
      footerNote: [
        visit.invoice_number ? `INV: ${visit.invoice_number}` : '',
        visit.insurance_claim_number ? `CLM: ${visit.insurance_claim_number}` : '',
        visit.payment_number ? `PAY: ${visit.payment_number}` : '',
      ].filter(Boolean).join(' · ') || undefined,
    })

    if (! printed) {
      toast.error(locale === 'ar' ? 'يرجى السماح بالنوافذ المنبثقة لطباعة الإيصال' : 'Please allow pop-ups to print the receipt')
    }
  }

  const openShiftMutation = useMutation({
    mutationFn: async () => {
      const { data } = await api.post<ApiEnvelope<ReceptionShiftSummary>>('/reception/shifts/open', {
        opening_balance: shiftForm.opening_balance ? Number(shiftForm.opening_balance) : 0,
        notes: shiftForm.notes || null,
      })
      return data.data
    },
    onSuccess: () => {
      setShiftModalOpen(false)
      setShiftForm({ opening_balance: '', notes: '' })
      setSelectedShiftId(null)
      invalidateReception()
      toast.success(locale === 'ar' ? 'تم فتح الوردية' : 'Shift opened')
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const closeShiftMutation = useMutation({
    mutationFn: async () => {
      if (! shift) throw new Error('No open shift')
      const { data } = await api.post<ApiEnvelope<ReceptionShiftSummary>>(`/reception/shifts/${shift.shift.id}/close`)
      return data.data
    },
    onSuccess: () => {
      invalidateReception()
      setShiftModalOpen(false)
      setSelectedDepartmentId('')
      setSelectedPatientId(null)
      toast.success(locale === 'ar' ? 'تم إغلاق الوردية' : 'Shift closed')
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const departmentActionMutation = useMutation({
    mutationFn: async ({ departmentId, action }: { departmentId: number; action: 'open' | 'close' }) => {
      const { data } = await api.post<ApiEnvelope<unknown>>(`/reception/departments/${departmentId}/${action}`)
      return data
    },
    onSuccess: (_data, variables) => {
      invalidateReception()
      if (variables.action === 'close' && String(variables.departmentId) === selectedDepartmentId) {
        setSelectedDepartmentId('')
        setSelectedPatientId(null)
      }
      toast.success(variables.action === 'open'
        ? (locale === 'ar' ? 'تم فتح القسم' : 'Department opened')
        : (locale === 'ar' ? 'تم إغلاق القسم' : 'Department closed'))
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const registerMutation = useMutation({
    mutationFn: async () => {
      const { data } = await api.post<ApiEnvelope<ReceptionVisit>>('/reception/visits', {
        department_id: Number(selectedDepartmentId),
        name: patientForm.name.trim(),
        phone: patientForm.phone.trim(),
        gender: patientForm.gender,
        age: Number(patientForm.age),
        address: patientForm.address.trim(),
        insurance_provider_id: patientForm.insurance_provider_id ? Number(patientForm.insurance_provider_id) : null,
      })
      return data.data
    },
    onSuccess: (visit) => {
      setPatientForm(emptyPatient)
      setPatientFormOpen(false)
      setSelectedPatientId(visit.patient.id ?? null)
      resetDraft()
      invalidateReception()
      toast.success(
        locale === 'ar'
          ? `تم حفظ المريض وإعطاؤه الدور ${visit.queue_label}`
          : `Patient saved with queue number ${visit.queue_label}`,
      )
      if (autoPrint) printReceipt(visit)
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const catalogMutation = useMutation({
    mutationFn: async () => {
      const { data } = await api.post<ApiEnvelope<unknown>>(`/reception/catalog/${catalogKind}`, {
        name_ar: catalogForm.name_ar.trim(),
        name_en: catalogForm.name_en.trim() || null,
        price: Number(catalogForm.price),
        code: catalogForm.code.trim() || null,
      })
      return data.data
    },
    onSuccess: () => {
      setCatalogOpen(false)
      setCatalogForm(emptyCatalog)
      invalidateReception()
      toast.success(locale === 'ar' ? 'تمت الإضافة للقائمة' : 'Catalog item added')
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const addItemsMutation = useMutation({
    mutationFn: async () => {
      if (! selectedGroup) throw new Error('No patient selected')
      const discounts = selectedItems
        .filter((item) => discountInputs[item.key]?.value !== '' && Number(discountInputs[item.key]?.value) > 0)
        .map((item) => ({
          type: item.type,
          id: item.id,
          discount_type: discountInputs[item.key]?.type ?? 'percent',
          discount_value: Number(discountInputs[item.key]?.value),
        }))
      const { data } = await api.post<ApiEnvelope<ReceptionVisit>>(
        `/reception/visits/${selectedPatientVisits[0].id}/items`,
        {
          service_ids: serviceIds,
          lab_test_ids: labIds,
          radiology_study_ids: studyIds,
          assignments: selectedItems
            .filter((item) => item.type === 'service')
            .map((item) => ({
              type: 'service',
              id: item.id,
              doctor_id: item.doctor_id ? Number(item.doctor_id) : null,
              nurse_id: item.nurse_id ? Number(item.nurse_id) : null,
            })),
          payment_method_id: extraForm.payment_method_id ? Number(extraForm.payment_method_id) : null,
          discounts,
          notes: extraForm.notes || null,
        },
      )
      return data.data
    },
    onSuccess: (visit) => {
      resetDraft()
      invalidateReception()
      toast.success(
        locale === 'ar'
          ? `تم التحصيل وإصدار الإيصال ${visit.receipt_number}`
          : `Payment collected and receipt ${visit.receipt_number} issued`,
      )
      if (autoPrint) printReceipt(visit)
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const updateItemMutation = useMutation({
    mutationFn: async () => {
      if (! editTarget) throw new Error('No item selected')
      const isService = editTarget.item.type === 'service'
      const { data } = await api.patch<ApiEnvelope<ReceptionVisit>>(`/reception/items/${editTarget.item.id}`, {
        ...(isService ? {
          doctor_id: editForm.doctor_id ? Number(editForm.doctor_id) : null,
          nurse_id: editForm.nurse_id ? Number(editForm.nurse_id) : null,
        } : {}),
        discount_type: editForm.discount_type,
        discount_value: editForm.discount_value === '' ? 0 : Number(editForm.discount_value),
      })
      return data.data
    },
    onSuccess: () => {
      setEditTarget(null)
      invalidateReception()
      toast.success(locale === 'ar' ? 'تم تعديل العنصر وتحديث القيد' : 'Item updated and journal adjusted')
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const deleteItemMutation = useMutation({
    mutationFn: async () => {
      if (! deleteItemTarget) throw new Error('No item selected')
      const { data } = await api.delete<ApiEnvelope<ReceptionVisit>>(`/reception/items/${deleteItemTarget.item.id}`)
      return data.data
    },
    onSuccess: () => {
      setDeleteItemTarget(null)
      invalidateReception()
      toast.success(locale === 'ar' ? 'تم حذف العنصر وإزالة أثره المحاسبي' : 'Item deleted with accounting effect removed')
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const deletePaymentMutation = useMutation({
    mutationFn: async () => {
      if (! deletePaymentTarget) throw new Error('No receipt selected')
      const { data } = await api.delete<ApiEnvelope<ReceptionVisit>>(`/reception/visits/${deletePaymentTarget.id}/payment`)
      return data.data
    },
    onSuccess: () => {
      setDeletePaymentTarget(null)
      invalidateReception()
      toast.success(locale === 'ar' ? 'تم حذف الدفعة' : 'Payment deleted')
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const handleRegister = (event: FormEvent) => {
    event.preventDefault()
    if (! selectedDepartmentId || ! selectedDepartment?.is_open || ! shiftOpen) return
    registerMutation.mutate()
  }

  const handleAddItems = (event: FormEvent) => {
    event.preventDefault()
    if (! selectedGroup || selectedNet <= 0 || ! extraForm.payment_method_id) return
    addItemsMutation.mutate()
  }

  const selectShift = (id: string) => {
    setSelectedShiftId(id ? Number(id) : null)
    setSelectedDepartmentId('')
    setSelectedPatientId(null)
    setPatientFormOpen(false)
    resetDraft()
  }

  const selectDepartment = (id: number) => {
    setSelectedDepartmentId(String(id))
    setSelectedPatientId(null)
    setPatientFormOpen(false)
    resetDraft()
  }

  const selectPatient = (group: PatientGroup) => {
    setSelectedPatientId(group.patient.id ?? null)
    resetDraft()
  }

  const openCatalog = (kind: CatalogKind) => {
    setCatalogKind(kind)
    setCatalogForm(emptyCatalog)
    setCatalogOpen(true)
  }

  const openEdit = (target: ItemTarget) => {
    setEditTarget(target)
    setEditForm({
      doctor_id: target.item.doctor_id ? String(target.item.doctor_id) : '',
      nurse_id: target.item.nurse_id ? String(target.item.nurse_id) : '',
      discount_type: target.item.discount_type ?? 'percent',
      discount_value: target.item.discount_value ? String(target.item.discount_value) : '',
    })
  }

  const catalogTitle = catalogKind === 'services'
    ? (locale === 'ar' ? 'خدمة جديدة' : 'New service')
    : catalogKind === 'lab-tests'
      ? (locale === 'ar' ? 'فحص مختبر جديد' : 'New lab test')
      : (locale === 'ar' ? 'فحص أشعة جديد' : 'New radiology study')

  const selectableList = (
    items: Array<Service | LabTest | RadiologyStudy>,
    type: DiscountKind,
    selected: number[],
    toggle: (id: number) => void,
  ) => (
    <div className="grid gap-2 sm:grid-cols-2 2xl:grid-cols-3">
      {items.map((item) => {
        const active = selected.includes(item.id)
        return (
          <label
            key={`${type}-${item.id}`}
            className={`cursor-pointer rounded-xl border px-3 py-2.5 text-sm transition ${
              active ? 'border-scarlet-500 bg-scarlet-50 shadow-sm' : 'border-line bg-surface hover:border-scarlet-200 hover:bg-surface-muted/50'
            }`}
          >
            <span className="flex items-center gap-2">
              <input type="checkbox" checked={active} onChange={() => toggle(item.id)} className="mt-0.5" />
              <span className="min-w-0 flex-1 truncate font-semibold text-ink">{itemName(item, locale)}</span>
              <span className="shrink-0 text-xs font-bold tabular-nums text-scarlet-700">{money(Number(item.price))}</span>
              {active ? <Check className="h-4 w-4 shrink-0 text-scarlet-700" /> : null}
            </span>
          </label>
        )
      })}
      {items.length === 0 ? (
        <p className="col-span-full py-5 text-center text-xs text-ink-muted">
          {locale === 'ar' ? 'لا توجد نتائج مطابقة.' : 'No matching items.'}
        </p>
      ) : null}
    </div>
  )

  return (
    <div className="space-y-5">
      <PageHeader
        title={t('nav.reception')}
        subtitle={locale === 'ar'
          ? 'الأقسام ← المرضى ← الخدمات والفحوصات، كل ذلك من نافذة واحدة'
          : 'Departments → patients → services and tests, all from one window'}
      />

      {/* Shift controls are separate from the departments window */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-surface p-3.5 shadow-sm">
        <div className="flex min-w-0 items-center gap-3">
          {shiftOpen ? (
            <Button
              variant="danger"
              onClick={() => closeShiftMutation.mutate()}
              loading={closeShiftMutation.isPending}
              disabled={! canManageShift || ! shift?.can_close}
              title={shift?.can_close ? '' : (locale === 'ar' ? 'أغلق كل الأقسام أولاً' : 'Close all departments first')}
            >
              <Square className="h-4 w-4" />
              {locale === 'ar' ? 'إغلاق الوردية' : 'Close shift'}
            </Button>
          ) : (
            <Button onClick={() => setShiftModalOpen(true)} disabled={! canManageShift}>
              <Play className="h-4 w-4" />
              {locale === 'ar' ? 'فتح الوردية' : 'Open shift'}
            </Button>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-extrabold text-ink">
                {shiftOpen ? (locale === 'ar' ? 'الوردية مفتوحة' : 'Shift is open') : (locale === 'ar' ? 'لا توجد وردية مفتوحة' : 'No open shift')}
              </p>
              <Badge tone={shiftOpen ? 'success' : 'neutral'} dot>
                {shiftNumber}
              </Badge>
              {viewingHistory ? <Badge tone="warning">{locale === 'ar' ? 'ورديات سابقة' : 'History'}</Badge> : null}
            </div>
            <p className="mt-1 truncate text-[11px] text-ink-muted">
              {shift?.shift
                ? `${locale === 'ar' ? 'فتحت بواسطة' : 'Opened by'} ${shift.shift.opened_by_name ?? '—'} · ${date(shift.shift.opened_at)}`
                : (locale === 'ar' ? 'افتح وردية جديدة قبل تسجيل المرضى.' : 'Open a new shift before registering patients.')}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={selectedShiftId ? String(selectedShiftId) : ''}
            onChange={(event) => selectShift(event.target.value)}
            aria-label={locale === 'ar' ? 'عرض وردية' : 'View shift'}
            className="h-9 min-w-[190px] text-xs"
          >
            <option value="">{locale === 'ar' ? 'الوردية الحالية' : 'Current shift'}</option>
            {(shiftsQuery.data ?? []).map((item) => (
              <option key={item.id} value={item.id}>
                {item.shift_number} · {item.shift_date ?? '—'}
              </option>
            ))}
          </Select>
          {viewingHistory && ! allowPreviousEdits ? (
            <span className="rounded-lg border border-warning-200 bg-warning-50 px-2.5 py-2 text-[11px] text-warning-800">
              {locale === 'ar' ? 'قراءة فقط' : 'Read only'}
            </span>
          ) : null}
        </div>
      </div>

      {/* Departments card: its icon opens the departments window */}
      <Card className="rounded-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface-muted/30 px-4 py-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 shrink-0 text-scarlet-700" />
              <h2 className="text-sm font-extrabold text-ink">
                {locale === 'ar' ? 'الأقسام المفتوحة' : 'Open departments'}
              </h2>
              <Badge tone={openDepartments.length > 0 ? 'success' : 'neutral'}>
                {openDepartments.length}
              </Badge>
            </div>
            <p className="mt-1 text-[11px] text-ink-muted">
              {locale === 'ar'
                ? 'اضغط على أيقونة فتح القسم لعرض كل الأقسام وفتحها أو إغلاقها.'
                : 'Click the open-department icon to view all departments and open or close them.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setDepartmentsModalOpen(true)}
            disabled={! shiftOpen}
            title={locale === 'ar' ? 'فتح قسم' : 'Open department'}
            className="grid h-10 w-10 place-items-center rounded-xl bg-scarlet-800 text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-scarlet-900 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Unlock className="h-4 w-4" />
          </button>
        </div>
        <div className="p-4">
          {! shiftOpen ? (
            <div className="rounded-xl bg-surface-muted/50 px-3 py-5 text-center text-xs text-ink-muted">
              {locale === 'ar' ? 'افتح الوردية أولاً لعرض الأقسام.' : 'Open a shift first to show departments.'}
            </div>
          ) : openDepartments.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line px-3 py-5 text-center text-xs text-ink-muted">
              {locale === 'ar' ? 'لا توجد أقسام مفتوحة حالياً.' : 'No departments are open right now.'}
            </div>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {openDepartments.map((openDepartment) => {
                const active = String(openDepartment.department_id) === selectedDepartmentId
                return (
                  <button
                    key={openDepartment.id}
                    type="button"
                    onClick={() => selectDepartment(openDepartment.department_id)}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-right transition ${
                      active ? 'border-scarlet-500 bg-scarlet-50' : 'border-line bg-surface hover:border-scarlet-200'
                    }`}
                  >
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-success-50 text-success-700">
                      <Building2 className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-bold text-ink">
                        {locale === 'ar'
                          ? openDepartment.name_ar || openDepartment.name_en
                          : openDepartment.name_en || openDepartment.name_ar}
                      </span>
                      <span className="mt-0.5 block text-[10px] text-ink-muted">
                        {openDepartment.opened_by_name ?? '—'} · {date(openDepartment.opened_at)}
                      </span>
                    </span>
                    <Badge tone="success" dot>
                      {locale === 'ar' ? 'مفتوح' : 'Open'}
                    </Badge>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </Card>

      {! selectedDepartment ? (
        <Card className="p-10 text-center">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-scarlet-50 text-scarlet-700">
            <UserRound className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-extrabold text-ink">
            {locale === 'ar' ? 'اختر قسماً مفتوحاً للبدء' : 'Choose an open department to begin'}
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-ink-muted">
            {locale === 'ar'
              ? 'اضغط على القسم من البطاقة أعلاه، أو افتح نافذة الأقسام لتفعيل قسم جديد.'
              : 'Choose a department from the card above, or open the departments window to activate a new one.'}
          </p>
        </Card>
      ) : (
        <div className="grid items-start gap-5 xl:grid-cols-[330px_minmax(0,1fr)]">
          {/* Patients rail */}
          <Card className="overflow-hidden rounded-2xl">
            <div className="flex items-center justify-between gap-2 border-b border-line bg-surface-muted/40 px-4 py-3.5">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 shrink-0 text-scarlet-700" />
                  <h2 className="truncate text-sm font-extrabold text-ink">{selectedDepartment.name}</h2>
                </div>
                <p className="mt-1 text-[11px] text-ink-muted">
                  {selectedDepartment.code} · {patientGroups.length} {locale === 'ar' ? 'مريض' : 'patients'}
                </p>
              </div>
              <Badge tone={selectedDepartment.is_open ? 'success' : 'neutral'} dot>
                {selectedDepartment.is_open ? (locale === 'ar' ? 'مفتوح' : 'Open') : (locale === 'ar' ? 'مغلق' : 'Closed')}
              </Badge>
            </div>

            <div className="p-4">
              <Button
                className="w-full"
                onClick={() => setPatientFormOpen((open) => ! open)}
                disabled={! shiftOpen || ! selectedDepartment.is_open}
              >
                <UserPlus className="h-4 w-4" />
                {locale === 'ar' ? 'تسجيل مريض جديد' : 'Register new patient'}
              </Button>

              {patientFormOpen ? (
                <form onSubmit={handleRegister} className="mt-4 grid gap-3 rounded-xl border border-line bg-surface-muted/30 p-3">
                  <Field label={locale === 'ar' ? 'اسم المريض' : 'Patient name'} required>
                    <Input value={patientForm.name} onChange={(event) => setPatientForm({ ...patientForm, name: event.target.value })} required />
                  </Field>
                  <Field label={locale === 'ar' ? 'رقم الهاتف' : 'Phone'} required>
                    <Input value={patientForm.phone} onChange={(event) => setPatientForm({ ...patientForm, phone: event.target.value })} required />
                  </Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label={locale === 'ar' ? 'النوع' : 'Gender'} required>
                      <Select value={patientForm.gender} onChange={(event) => setPatientForm({ ...patientForm, gender: event.target.value })} required>
                        <option value="male">{locale === 'ar' ? 'ذكر' : 'Male'}</option>
                        <option value="female">{locale === 'ar' ? 'أنثى' : 'Female'}</option>
                        <option value="other">{locale === 'ar' ? 'أخرى' : 'Other'}</option>
                      </Select>
                    </Field>
                    <Field label={locale === 'ar' ? 'العمر' : 'Age'} required>
                      <Input type="number" min={0} max={120} value={patientForm.age} onChange={(event) => setPatientForm({ ...patientForm, age: event.target.value })} required />
                    </Field>
                  </div>
                  <Field label={locale === 'ar' ? 'العنوان' : 'Address'} required>
                    <Input value={patientForm.address} onChange={(event) => setPatientForm({ ...patientForm, address: event.target.value })} required />
                  </Field>
                  <Field label={locale === 'ar' ? 'شركة التأمين (اختياري)' : 'Insurance company (optional)'}>
                    <Select value={patientForm.insurance_provider_id} onChange={(event) => setPatientForm({ ...patientForm, insurance_provider_id: event.target.value })}>
                      <option value="">{locale === 'ar' ? 'بدون تأمين' : 'No insurance'}</option>
                      {providers.map((provider) => (
                        <option key={provider.id} value={provider.id}>{provider.name}</option>
                      ))}
                    </Select>
                  </Field>
                  <div className="flex gap-2">
                    <Button type="submit" loading={registerMutation.isPending} className="flex-1">
                      <Check className="h-4 w-4" />
                      {locale === 'ar' ? 'حفظ' : 'Save'}
                    </Button>
                    <Button type="button" variant="outline" onClick={() => setPatientFormOpen(false)}>
                      {locale === 'ar' ? 'إلغاء' : 'Cancel'}
                    </Button>
                  </div>
                </form>
              ) : null}

              {patientVisitsQuery.isLoading ? (
                <TableSkeleton rows={4} />
              ) : patientGroups.length === 0 ? (
                <div className="py-10 text-center text-sm text-ink-muted">
                  <UserRound className="mx-auto mb-2 h-7 w-7 text-ink-subtle" />
                  {locale === 'ar' ? 'لا يوجد مرضى مسجلون بعد.' : 'No patients registered yet.'}
                </div>
              ) : (
                <div className="mt-4 space-y-2">
                  {patientGroups.map((group) => {
                    const active = group.patient.id === selectedPatientId
                    return (
                      <button
                        key={group.patient.id}
                        type="button"
                        onClick={() => selectPatient(group)}
                        className={`flex w-full items-center gap-3 rounded-xl border px-3 py-3 text-right transition ${
                          active
                            ? 'border-scarlet-500 bg-scarlet-50 shadow-sm'
                            : 'border-line bg-surface hover:border-scarlet-200'
                        }`}
                      >
                        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg text-xs font-extrabold ${
                          active ? 'bg-scarlet-800 text-white' : 'bg-surface-muted text-scarlet-700'
                        }`}>
                          {String(group.patient.name_ar || group.patient.name_en || '?').slice(0, 1)}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-bold text-ink">{group.patient.name_ar || group.patient.name_en}</span>
                          <span className="mt-0.5 block text-[11px] text-ink-muted">
                            {group.patient.mrn ?? '—'} · {group.patient.phone ?? '—'}
                          </span>
                        </span>
                        <Badge tone="info">{group.visits[0].queue_label}</Badge>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          </Card>

          {/* Patient workspace */}
          {selectedGroup && selectedPatientVisits[0] ? (
            <Card className="rounded-2xl">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line bg-surface-muted/30 px-5 py-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-extrabold text-ink">{selectedGroup.patient.name_ar || selectedGroup.patient.name_en}</h2>
                    <Badge tone="info">{selectedPatientVisits[0].queue_label}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-ink-muted">
                    {selectedGroup.patient.mrn ?? '—'} · {selectedGroup.patient.phone ?? '—'} · {locale === 'ar' ? 'عمر' : 'Age'} {selectedGroup.patient.age ?? '—'}
                  </p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setSelectedPatientId(null)}>
                  <X className="h-4 w-4" />
                  {locale === 'ar' ? 'إغلاق' : 'Close'}
                </Button>
              </div>

              <div className="p-5">
                <div className="mb-5 flex gap-1.5 rounded-xl border border-line bg-surface p-1.5">
                  {([
                    { id: 'services' as const, label: locale === 'ar' ? 'الخدمات' : 'Services', icon: Stethoscope },
                    { id: 'tests' as const, label: locale === 'ar' ? 'الفحوصات والأشعة' : 'Lab & radiology', icon: FlaskConical },
                  ]).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setWorkspaceTab(tab.id)}
                      className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-bold transition ${
                        workspaceTab === tab.id ? 'bg-scarlet-800 text-white shadow-sm' : 'text-ink hover:bg-surface-muted'
                      }`}
                    >
                      <tab.icon className="h-3.5 w-3.5" />
                      {tab.label}
                    </button>
                  ))}
                </div>

                <form onSubmit={handleAddItems} className="space-y-5">
                  {workspaceTab === 'services' ? (
                    <div>
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-sm font-bold text-ink">
                          <Stethoscope className="h-4 w-4 text-scarlet-700" />
                          {locale === 'ar' ? 'اختر الخدمات' : 'Choose services'}
                        </div>
                        <Button type="button" variant="ghost" size="sm" onClick={() => openCatalog('services')}>
                          <MoreHorizontal className="h-4 w-4" />
                          {locale === 'ar' ? 'المزيد' : 'More'}
                        </Button>
                      </div>
                      <div className="relative mb-3">
                        <Search className="pointer-events-none absolute inset-y-0 start-3 my-auto h-4 w-4 text-ink-subtle" />
                        <Input value={serviceSearch} onChange={(event) => setServiceSearch(event.target.value)} placeholder={locale === 'ar' ? 'ابحث عن خدمة...' : 'Search services...'} className="ps-9" />
                      </div>
                      {selectableList(filteredServices, 'service', serviceIds, (id) => setServiceIds((current) => toggleId(current, id)))}

                      {selectedItems.filter((item) => item.type === 'service').length > 0 ? (
                        <div className="mt-4 space-y-2 rounded-xl border border-scarlet-100 bg-scarlet-50/40 p-3">
                          <p className="text-xs font-bold text-scarlet-800">
                            {locale === 'ar' ? 'إسناد الطبيب والممرض لكل خدمة' : 'Assign doctor and nurse per service'}
                          </p>
                          {selectedItems.filter((item) => item.type === 'service').map((item) => (
                            <div key={item.key} className="grid gap-2 rounded-lg border border-line bg-surface p-2 sm:grid-cols-[1fr_1fr_1fr]">
                              <p className="self-center truncate text-xs font-semibold text-ink">{item.name}</p>
                              <Select
                                value={item.doctor_id}
                                onChange={(event) => setAssignments((current) => ({
                                  ...current,
                                  [item.id]: { doctor_id: event.target.value, nurse_id: current[item.id]?.nurse_id ?? '' },
                                }))}
                                className="h-8 text-xs"
                              >
                                <option value="">{locale === 'ar' ? 'طبيب (اختياري)' : 'Doctor (optional)'}</option>
                                {doctors.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
                              </Select>
                              <Select
                                value={item.nurse_id}
                                onChange={(event) => setAssignments((current) => ({
                                  ...current,
                                  [item.id]: { doctor_id: current[item.id]?.doctor_id ?? '', nurse_id: event.target.value },
                                }))}
                                className="h-8 text-xs"
                              >
                                <option value="">{locale === 'ar' ? 'ممرض (اختياري)' : 'Nurse (optional)'}</option>
                                {nurses.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
                              </Select>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <div className="space-y-5">
                      <div>
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-sm font-bold text-ink">
                            <FlaskConical className="h-4 w-4 text-scarlet-700" />
                            {locale === 'ar' ? 'فحوصات المختبر' : 'Laboratory tests'}
                          </div>
                          <Button type="button" variant="ghost" size="sm" onClick={() => openCatalog('lab-tests')}>
                            <MoreHorizontal className="h-4 w-4" />
                            {locale === 'ar' ? 'المزيد' : 'More'}
                          </Button>
                        </div>
                        <div className="relative mb-3">
                          <Search className="pointer-events-none absolute inset-y-0 start-3 my-auto h-4 w-4 text-ink-subtle" />
                          <Input value={labSearch} onChange={(event) => setLabSearch(event.target.value)} placeholder={locale === 'ar' ? 'ابحث عن فحص...' : 'Search lab tests...'} className="ps-9" />
                        </div>
                        {selectableList(filteredLabTests, 'lab', labIds, (id) => setLabIds((current) => toggleId(current, id)))}
                      </div>
                      <div>
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-sm font-bold text-ink">
                            <ScanLine className="h-4 w-4 text-scarlet-700" />
                            {locale === 'ar' ? 'فحوصات الأشعة' : 'Radiology studies'}
                          </div>
                          <Button type="button" variant="ghost" size="sm" onClick={() => openCatalog('radiology-studies')}>
                            <MoreHorizontal className="h-4 w-4" />
                            {locale === 'ar' ? 'المزيد' : 'More'}
                          </Button>
                        </div>
                        <div className="relative mb-3">
                          <Search className="pointer-events-none absolute inset-y-0 start-3 my-auto h-4 w-4 text-ink-subtle" />
                          <Input value={studySearch} onChange={(event) => setStudySearch(event.target.value)} placeholder={locale === 'ar' ? 'ابحث عن أشعة...' : 'Search radiology studies...'} className="ps-9" />
                        </div>
                        {selectableList(filteredStudies, 'radiology', studyIds, (id) => setStudyIds((current) => toggleId(current, id)))}
                      </div>
                    </div>
                  )}

                  {selectedItems.length > 0 ? (
                    <div className="rounded-xl border border-line bg-surface-muted/30 p-3">
                      <p className="mb-2 text-xs font-bold text-ink">{locale === 'ar' ? 'العناصر المختارة' : 'Selected items'}</p>
                      <div className="space-y-2">
                        {selectedItems.map((item) => {
                          const input = discountInputs[item.key] ?? { type: 'percent' as const, value: '' }
                          return (
                            <div key={item.key} className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2 last:border-0 last:pb-0">
                              <span className="text-xs font-semibold text-ink">{item.name}</span>
                              {canDiscount ? (
                                <div className="flex items-center gap-2">
                                  <Select
                                    value={input.type}
                                    onChange={(event) => setDiscountInputs({
                                      ...discountInputs,
                                      [item.key]: { ...input, type: event.target.value as DiscountInput['type'] },
                                    })}
                                    className="h-8 w-24 text-xs"
                                  >
                                    <option value="percent">{locale === 'ar' ? 'نسبة %' : 'Percent %'}</option>
                                    <option value="amount">{locale === 'ar' ? 'مبلغ' : 'Amount'}</option>
                                  </Select>
                                  <Input
                                    type="number"
                                    min={0}
                                    max={input.type === 'percent' ? 100 : undefined}
                                    value={input.value}
                                    onChange={(event) => setDiscountInputs({ ...discountInputs, [item.key]: { ...input, value: event.target.value } })}
                                    placeholder={locale === 'ar' ? 'الخصم' : 'Discount'}
                                    className="h-8 w-24 text-xs"
                                  />
                                  {discountAmountFor(item) > 0 ? (
                                    <span className="text-xs font-bold text-scarlet-700">-{money(discountAmountFor(item))}</span>
                                  ) : null}
                                </div>
                              ) : null}
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  ) : null}

                  <div className="rounded-xl border border-line p-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-ink">{locale === 'ar' ? 'العناصر المسندة' : 'Assigned items'}</p>
                      <Badge tone="neutral">{visibleAssignedItems.length}</Badge>
                    </div>
                    {visibleAssignedItems.length === 0 ? (
                      <p className="py-4 text-center text-xs text-ink-muted">
                        {locale === 'ar' ? 'لا توجد عناصر مسندة بعد.' : 'No assigned items yet.'}
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {visibleAssignedItems.map(({ item, visit }) => {
                          const editable = canEditVisit(visit)
                          return (
                            <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface p-2.5">
                              <div className="min-w-0">
                                <p className="truncate text-xs font-bold text-ink">{itemName(item, locale)}</p>
                                <p className="mt-0.5 text-[10px] text-ink-muted">
                                  {visit.receipt_number}
                                  {item.doctor_name ? ` · ${locale === 'ar' ? 'الطبيب' : 'Dr'} ${item.doctor_name}` : ''}
                                  {item.nurse_name ? ` · ${locale === 'ar' ? 'الممرض' : 'Nurse'} ${item.nurse_name}` : ''}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-bold tabular-nums text-ink">{money(Number(item.net_price ?? item.price))}</span>
                                <button type="button" onClick={() => printReceipt(visit)} className="rounded-lg p-1.5 text-scarlet-700 hover:bg-scarlet-50" title={locale === 'ar' ? 'طباعة الإيصال' : 'Print receipt'}>
                                  <Printer className="h-3.5 w-3.5" />
                                </button>
                                {editable ? (
                                  <>
                                    {visit.payment_number ? (
                                      <button type="button" onClick={() => setDeletePaymentTarget(visit)} className="rounded-lg p-1.5 text-danger-600 hover:bg-danger-50" title={locale === 'ar' ? 'حذف الدفعة' : 'Delete payment'}>
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    ) : null}
                                    <button type="button" onClick={() => openEdit({ item, visit })} className="rounded-lg p-1.5 text-scarlet-700 hover:bg-scarlet-50" title={locale === 'ar' ? 'تعديل' : 'Edit'}>
                                      <Pencil className="h-3.5 w-3.5" />
                                    </button>
                                    <button type="button" onClick={() => setDeleteItemTarget({ item, visit })} className="rounded-lg p-1.5 text-danger-600 hover:bg-danger-50" title={locale === 'ar' ? 'حذف العنصر' : 'Delete item'}>
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </>
                                ) : null}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label={locale === 'ar' ? 'طريقة الدفع' : 'Payment method'}>
                      <Select value={extraForm.payment_method_id} onChange={(event) => setExtraForm({ ...extraForm, payment_method_id: event.target.value })}>
                        <option value="">{locale === 'ar' ? 'اختر طريقة الدفع' : 'Choose payment method'}</option>
                        {methods.map((method) => (
                          <option key={method.id} value={method.id}>{itemName(method, locale)}</option>
                        ))}
                      </Select>
                    </Field>
                    <Field label={locale === 'ar' ? 'ملاحظات' : 'Notes'}>
                      <Textarea value={extraForm.notes} onChange={(event) => setExtraForm({ ...extraForm, notes: event.target.value })} />
                    </Field>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-scarlet-100 bg-scarlet-50/50 p-3">
                    <div className="text-sm">
                      <span className="text-ink-muted">{locale === 'ar' ? 'الإجمالي قبل الخصم' : 'Gross'}: </span>
                      <span className="font-bold tabular-nums text-ink">{money(selectedGross)}</span>
                      {selectedDiscount > 0 ? (
                        <span className="ms-2 text-xs font-semibold text-danger-600">
                          {locale === 'ar' ? 'الخصم' : 'Discount'}: {money(selectedDiscount)}
                        </span>
                      ) : null}
                      <span className="ms-2 font-extrabold tabular-nums text-scarlet-800">
                        {locale === 'ar' ? 'الصافي' : 'Net'}: {money(selectedNet)}
                      </span>
                    </div>
                    <Button type="submit" loading={addItemsMutation.isPending} disabled={selectedNet <= 0 || ! extraForm.payment_method_id || ! shiftOpen || ! selectedDepartment?.is_open}>
                      <Ticket className="h-4 w-4" />
                      {locale === 'ar' ? 'تحصيل وطباعة الإيصال' : 'Collect & print receipt'}
                    </Button>
                  </div>
                </form>
              </div>
            </Card>
          ) : (
            <Card className="rounded-2xl p-10 text-center text-sm text-ink-muted">
              <UserRound className="mx-auto mb-3 h-8 w-8 text-ink-subtle" />
              {locale === 'ar'
                ? 'اختر مريضاً من القائمة لعرض الخدمات والفحوصات.'
                : 'Choose a patient from the list to show services and tests.'}
            </Card>
          )}
        </div>
      )}

      {/* Shift window: opening a shift only */}
      <Modal
        open={shiftModalOpen}
        onClose={() => setShiftModalOpen(false)}
        title={locale === 'ar' ? 'فتح الوردية' : 'Open shift'}
        footer={
          <Button variant="outline" onClick={() => setShiftModalOpen(false)}>
            {locale === 'ar' ? 'إغلاق النافذة' : 'Close window'}
          </Button>
        }
      >
        <div className="space-y-4">
          {! shiftOpen ? (
            canManageShift ? (
              <div className="space-y-4 rounded-xl border border-line bg-surface-muted/30 p-4">
                <div className="flex items-center gap-2 text-sm font-bold text-ink">
                  <Play className="h-4 w-4 text-scarlet-700" />
                  {locale === 'ar' ? 'فتح وردية جديدة' : 'Open a new shift'}
                </div>
                <Field label={locale === 'ar' ? 'رصيد الصندوق الافتتاحي' : 'Opening cash balance'} required>
                  <Input type="number" min={0} value={shiftForm.opening_balance} onChange={(event) => setShiftForm({ ...shiftForm, opening_balance: event.target.value })} />
                </Field>
                <Field label={locale === 'ar' ? 'ملاحظات' : 'Notes'}>
                  <Textarea value={shiftForm.notes} onChange={(event) => setShiftForm({ ...shiftForm, notes: event.target.value })} />
                </Field>
                <Button onClick={() => openShiftMutation.mutate()} loading={openShiftMutation.isPending} className="w-full">
                  <Play className="h-4 w-4" />
                  {locale === 'ar' ? 'فتح الوردية' : 'Open shift'}
                </Button>
              </div>
            ) : (
              <p className="rounded-xl bg-warning-50 px-4 py-3 text-sm text-warning-800">
                {locale === 'ar' ? 'لا تملك صلاحية فتح الوردية.' : 'You do not have permission to open a shift.'}
              </p>
            )
          ) : null}
        </div>
      </Modal>

      {/* Departments window: open/close icons */}
      <Modal
        open={departmentsModalOpen}
        onClose={() => setDepartmentsModalOpen(false)}
        title={locale === 'ar' ? 'الأقسام' : 'Departments'}
        footer={
          <Button variant="outline" onClick={() => setDepartmentsModalOpen(false)}>
            {locale === 'ar' ? 'إغلاق النافذة' : 'Close window'}
          </Button>
        }
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-muted/30 px-3 py-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-ink">
              <Building2 className="h-4 w-4 text-scarlet-700" />
              {shiftNumber} · {locale === 'ar' ? 'الأقسام المفتوحة' : 'Open departments'}
              <Badge tone="success">{openDepartments.length}</Badge>
            </div>
            <span className="text-[11px] text-ink-muted">
              {locale === 'ar' ? 'اضغط على اسم القسم لعرض مرضاه' : 'Click a department name to show its patients'}
            </span>
          </div>

          {departmentsQuery.isLoading ? (
            <TableSkeleton rows={4} />
          ) : departments.length === 0 ? (
            <p className="py-6 text-center text-sm text-ink-muted">
              {locale === 'ar' ? 'لا توجد أقسام.' : 'No departments available.'}
            </p>
          ) : (
            <div className="space-y-2">
              {departments.map((department) => {
                const session = openDepartments.find((item) => item.department_id === department.id)
                const isOpen = Boolean(session)
                const active = String(department.id) === selectedDepartmentId
                return (
                  <div
                    key={department.id}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 transition ${
                      active ? 'border-scarlet-500 bg-scarlet-50' : 'border-line bg-surface'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => { selectDepartment(department.id); setDepartmentsModalOpen(false) }}
                      className="flex min-w-0 flex-1 items-center gap-2 text-right"
                    >
                      <Building2 className={`h-4 w-4 shrink-0 ${isOpen ? 'text-success-700' : 'text-ink-subtle'}`} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold text-ink">{department.name}</span>
                        <span className="block text-[10px] text-ink-muted">
                          {department.code} · {session?.opened_by_name ?? '—'}
                        </span>
                      </span>
                      <Badge tone={isOpen ? 'success' : 'neutral'} dot>
                        {isOpen ? (locale === 'ar' ? 'مفتوح' : 'Open') : (locale === 'ar' ? 'مغلق' : 'Closed')}
                      </Badge>
                    </button>
                    {canManage ? (
                      <button
                        type="button"
                        onClick={() => departmentActionMutation.mutate({
                          departmentId: department.id,
                          action: isOpen ? 'close' : 'open',
                        })}
                        className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg transition ${
                          isOpen
                            ? 'text-danger-600 hover:bg-danger-50'
                            : 'text-success-700 hover:bg-success-50'
                        }`}
                        title={isOpen ? (locale === 'ar' ? 'إغلاق القسم' : 'Close department') : (locale === 'ar' ? 'فتح القسم' : 'Open department')}
                      >
                        {isOpen ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                      </button>
                    ) : null}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </Modal>

      <Modal
        open={catalogOpen}
        onClose={() => setCatalogOpen(false)}
        title={catalogTitle}
        footer={
          <>
            <Button variant="outline" onClick={() => setCatalogOpen(false)}>{locale === 'ar' ? 'إلغاء' : 'Cancel'}</Button>
            <Button onClick={() => catalogMutation.mutate()} loading={catalogMutation.isPending} disabled={! catalogForm.name_ar.trim() || Number(catalogForm.price) <= 0}>
              <Plus className="h-4 w-4" />
              {locale === 'ar' ? 'إضافة' : 'Add'}
            </Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={locale === 'ar' ? 'الاسم بالعربية' : 'Arabic name'} required>
            <Input value={catalogForm.name_ar} onChange={(event) => setCatalogForm({ ...catalogForm, name_ar: event.target.value })} />
          </Field>
          <Field label={locale === 'ar' ? 'الاسم بالإنجليزية' : 'English name'}>
            <Input value={catalogForm.name_en} onChange={(event) => setCatalogForm({ ...catalogForm, name_en: event.target.value })} />
          </Field>
          <Field label={locale === 'ar' ? 'السعر' : 'Price'} required>
            <Input type="number" min={0} value={catalogForm.price} onChange={(event) => setCatalogForm({ ...catalogForm, price: event.target.value })} />
          </Field>
          <Field label={locale === 'ar' ? 'الرمز (اختياري)' : 'Code (optional)'}>
            <Input value={catalogForm.code} onChange={(event) => setCatalogForm({ ...catalogForm, code: event.target.value })} />
          </Field>
        </div>
      </Modal>

      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={locale === 'ar' ? 'تعديل عنصر مسند' : 'Edit assigned item'}
        footer={
          <>
            <Button variant="outline" onClick={() => setEditTarget(null)}>{locale === 'ar' ? 'إلغاء' : 'Cancel'}</Button>
            <Button onClick={() => updateItemMutation.mutate()} loading={updateItemMutation.isPending}>
              <Check className="h-4 w-4" />
              {locale === 'ar' ? 'حفظ التعديل' : 'Save changes'}
            </Button>
          </>
        }
      >
        {editTarget ? (
          <div className="space-y-4">
            <p className="rounded-xl bg-surface-muted/50 px-3 py-2 text-sm font-bold text-ink">{itemName(editTarget.item, locale)}</p>
            {editTarget.item.type === 'service' ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={locale === 'ar' ? 'الطبيب' : 'Doctor'}>
                  <Select value={editForm.doctor_id} onChange={(event) => setEditForm({ ...editForm, doctor_id: event.target.value })}>
                    <option value="">{locale === 'ar' ? 'بدون طبيب' : 'No doctor'}</option>
                    {doctors.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
                  </Select>
                </Field>
                <Field label={locale === 'ar' ? 'الممرض' : 'Nurse'}>
                  <Select value={editForm.nurse_id} onChange={(event) => setEditForm({ ...editForm, nurse_id: event.target.value })}>
                    <option value="">{locale === 'ar' ? 'بدون ممرض' : 'No nurse'}</option>
                    {nurses.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
                  </Select>
                </Field>
              </div>
            ) : null}
            {canDiscount ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={locale === 'ar' ? 'نوع الخصم' : 'Discount type'}>
                  <Select value={editForm.discount_type} onChange={(event) => setEditForm({ ...editForm, discount_type: event.target.value })}>
                    <option value="percent">{locale === 'ar' ? 'نسبة %' : 'Percent %'}</option>
                    <option value="amount">{locale === 'ar' ? 'مبلغ' : 'Amount'}</option>
                  </Select>
                </Field>
                <Field label={locale === 'ar' ? 'قيمة الخصم' : 'Discount value'}>
                  <Input type="number" min={0} value={editForm.discount_value} onChange={(event) => setEditForm({ ...editForm, discount_value: event.target.value })} />
                </Field>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(deleteItemTarget)}
        onClose={() => setDeleteItemTarget(null)}
        title={locale === 'ar' ? 'حذف العنصر' : 'Delete item'}
        footer={
          <>
            <Button variant="outline" onClick={() => setDeleteItemTarget(null)}>{locale === 'ar' ? 'إلغاء' : 'Cancel'}</Button>
            <Button variant="danger" onClick={() => deleteItemMutation.mutate()} loading={deleteItemMutation.isPending}>
              <Trash2 className="h-4 w-4" />
              {locale === 'ar' ? 'حذف نهائي' : 'Delete permanently'}
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink">
          {locale === 'ar'
            ? 'سيتم حذف العنصر وإزالة مبلغه من القيد والإيراد وحساب شركة التأمين. لا يمكن التراجع.'
            : 'The item and its amount will be removed from the journal, revenue and insurance receivable. This cannot be undone.'}
        </p>
      </Modal>

      <Modal
        open={Boolean(deletePaymentTarget)}
        onClose={() => setDeletePaymentTarget(null)}
        title={locale === 'ar' ? 'حذف الدفعة' : 'Delete payment'}
        footer={
          <>
            <Button variant="outline" onClick={() => setDeletePaymentTarget(null)}>{locale === 'ar' ? 'إلغاء' : 'Cancel'}</Button>
            <Button variant="danger" onClick={() => deletePaymentMutation.mutate()} loading={deletePaymentMutation.isPending}>
              <Trash2 className="h-4 w-4" />
              {locale === 'ar' ? 'حذف الدفعة' : 'Delete payment'}
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink">
          {locale === 'ar'
            ? 'يتم حذف سند الدفع فقط، بينما تبقى الخدمة والقيد المحاسبي كما هما.'
            : 'Only the payment document is deleted. Services and the posted journal remain unchanged.'}
        </p>
      </Modal>
    </div>
  )
}
