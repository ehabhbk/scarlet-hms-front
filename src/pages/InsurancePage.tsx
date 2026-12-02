import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router-dom'
import {
  Ban,
  Building2,
  Check,
  Copy,
  Download,
  FileDown,
  FileText,
  FlaskConical,
  Network,
  Phone,
  Pencil,
  Pill,
  Plus,
  Upload,
  ReceiptText,
  ScanLine,
  Shield,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader, EmptyState, TableSkeleton } from '@/components/ui/PageHeader'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { Pagination } from '@/components/ui/Pagination'
import { Tabs } from '@/components/ui/Tabs'
import { api, parseApiError } from '@/lib/api'
import { useFinance } from '@/lib/finance'
import { usePermission } from '@/hooks/useMeta'
import type {
  ApiEnvelope,
  ApiMeta,
  InsuranceClaim,
  InsuranceContract,
  InsuranceContractService,
  InsuranceProvider,
  InsuranceSubsidiary,
  LabTest,
  Medication,
  PatientInsurance,
  RadiologyStudy,
  Service,
} from '@/lib/types'

type ManageTab = 'service' | 'lab' | 'radiology' | 'pharmacy' | 'classes' | 'claims' | 'subsidiaries' | 'relations'

const moneyNumber = (value: number) => Math.round(value * 100) / 100

const claimStatusLabels: Record<string, string> = {
  submitted: 'مقدمة',
  approved: 'معتمدة',
  rejected: 'مرفوضة',
}

const claimTone = (status: string) => (
  status === 'approved' ? 'success' : status === 'rejected' ? 'danger' : 'warning'
) as 'success' | 'danger' | 'warning'

const catalogPrice = (item: Service | LabTest | Medication) => (
  Number('price' in item ? item.price : item.unit_price) || 0
)

export function InsurancePage() {
  const { t } = useTranslation()
  const { locale, money } = useFinance()
  const queryClient = useQueryClient()
  const canManage = usePermission('insurance.manage')
  const navigate = useNavigate()
  const { providerId: providerIdParam, tab: tabParam } = useParams<{ providerId?: string; tab?: string }>()
  const manageId = providerIdParam && Number.isFinite(Number(providerIdParam)) ? Number(providerIdParam) : null

  const [tab, setTab] = useState<'companies' | 'policies' | 'claims'>('companies')
  const [page, setPage] = useState(1)
  const [addOpen, setAddOpen] = useState(false)
  const [editProvider, setEditProvider] = useState<InsuranceProvider | null>(null)
  const [optionsProvider, setOptionsProvider] = useState<InsuranceProvider | null>(null)
  const [relationsProvider, setRelationsProvider] = useState<InsuranceProvider | null>(null)
  const [subsidiariesProvider, setSubsidiariesProvider] = useState<InsuranceProvider | null>(null)
  const [showAddRelation, setShowAddRelation] = useState(false)
  const [showAddSubsidiary, setShowAddSubsidiary] = useState(false)
  const [manageTab, setManageTab] = useState<ManageTab>(
    tabParam && ['service', 'lab', 'radiology', 'pharmacy', 'classes', 'claims', 'subsidiaries', 'relations'].includes(tabParam)
      ? (tabParam as ManageTab)
      : 'service',
  )

  useEffect(() => {
    if (!tabParam) return
    if (['service', 'lab', 'radiology', 'pharmacy'].includes(tabParam)) {
      if (manageId) navigate(`/insurance/${manageId}/contracts/${tabParam}`, { replace: true })
      return
    }
    if (['classes', 'claims', 'subsidiaries', 'relations'].includes(tabParam)) {
      setManageTab(tabParam as ManageTab)
    }
  }, [tabParam, manageId, navigate])

  const [providerForm, setProviderForm] = useState({
    name: '',
    contact_phone: '',
    patient_share_percent: '0',
    company_share_percent: '100',
  })
  const [providerClassRows, setProviderClassRows] = useState<Array<{ name: string; patient_share_percent: string; company_share_percent: string }>>([
    { name: '', patient_share_percent: '0', company_share_percent: '100' },
  ])
  const [itemForm, setItemForm] = useState({
    item_id: '',
    price: '',
    patient_share_percent: '',
    company_share_percent: '',
  })
  const [subsidiaryForm, setSubsidiaryForm] = useState({ name: '' })
  const [relationForm, setRelationForm] = useState({ label: '', patient_share_percent: '0', company_share_percent: '100' })
  const [classForm, setClassForm] = useState({ name: '', patient_share_percent: '0', company_share_percent: '100' })
  const [editingContractItem, setEditingContractItem] = useState<InsuranceContractService | null>(null)
  const [contractItemForm, setContractItemForm] = useState({
    price: '',
    patient_share_percent: '',
    company_share_percent: '',
    requires_approval: false,
  })
  const [claimExportOpen, setClaimExportOpen] = useState(false)
  const [claimExportStart, setClaimExportStart] = useState('')
  const [claimExportEnd, setClaimExportEnd] = useState('')
  const [copyPickerOpen, setCopyPickerOpen] = useState(false)
  const [copySourceId, setCopySourceId] = useState<number | null>(null)
  const [copyCategory, setCopyCategory] = useState<'service' | 'lab' | 'radiology' | 'pharmacy'>('service')

  const triggerDownload = (blob: Blob, filename: string) => {
    const url = window.URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.URL.revokeObjectURL(url)
  }

  const exportClaims = async () => {
    const params: Record<string, string | number> = {}
    if (claimExportStart) params.start = claimExportStart
    if (claimExportEnd) params.end = claimExportEnd
    if (manageId) params.insurance_provider_id = manageId

    const { data } = await api.get('/insurance-claims/export', { params, responseType: 'blob' })
    triggerDownload(new Blob([data], { type: 'text/csv' }), `insurance-claims-${claimExportStart || 'all'}-${claimExportEnd || 'all'}.csv`)
    setClaimExportOpen(false)
    toast.success(locale === 'ar' ? 'تم تصدير المطالبات' : 'Claims exported')
  }

  const exportContract = async (contractId: number, contractNumber: string, type: 'csv' | 'pdf', category?: string) => {
    const { data } = await api.get(`/insurance-contracts/${contractId}/${type}`, { params: category ? { category } : undefined, responseType: 'blob' })
    triggerDownload(
      new Blob([data], { type: type === 'pdf' ? 'application/pdf' : 'text/csv' }),
      `insurance-contract-${contractNumber}${category ? `-${category}` : ''}.${type}`,
    )
  }

  const invalidateInsurance = () => {
    void queryClient.invalidateQueries({ queryKey: ['insurance-providers'] })
    void queryClient.invalidateQueries({ queryKey: ['insurance-provider'] })
    void queryClient.invalidateQueries({ queryKey: ['insurance-claims'] })
    void queryClient.invalidateQueries({ queryKey: ['patient-insurances'] })
  }

  const providersQuery = useQuery({
    queryKey: ['insurance-providers', page],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<InsuranceProvider[]>>('/insurance-providers', { params: { page, per_page: 24 } })
      return { rows: data.data, meta: data.meta as ApiMeta }
    },
    enabled: tab === 'companies',
  })
  const policiesQuery = useQuery({
    queryKey: ['patient-insurances', page],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<PatientInsurance[]>>('/patient-insurances', { params: { page, per_page: 15 } })
      return { rows: data.data, meta: data.meta as ApiMeta }
    },
    enabled: tab === 'policies',
  })
  const claimsQuery = useQuery({
    queryKey: ['insurance-claims', page],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<InsuranceClaim[]>>('/insurance-claims', { params: { page, per_page: 15 } })
      return { rows: data.data, meta: data.meta as ApiMeta }
    },
    enabled: tab === 'claims',
  })

  const providerQuery = useQuery({
    queryKey: ['insurance-provider', manageId],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<InsuranceProvider>>(`/insurance-providers/${manageId}`)
      return data.data
    },
    enabled: manageId !== null,
  })
  const relationsProviderQuery = useQuery({
    queryKey: ['insurance-provider', relationsProvider?.id],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<InsuranceProvider>>(`/insurance-providers/${relationsProvider?.id}`)
      return data.data
    },
    enabled: relationsProvider !== null,
  })
  const subsidiariesProviderQuery = useQuery({
    queryKey: ['insurance-provider', subsidiariesProvider?.id],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<InsuranceProvider>>(`/insurance-providers/${subsidiariesProvider?.id}`)
      return data.data
    },
    enabled: subsidiariesProvider !== null,
  })

  const servicesQuery = useQuery({
    queryKey: ['insurance-catalog', 'services'],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<Service[]>>('/services', { params: { per_page: 100, is_active: true } })
      return data.data
    },
    enabled: manageId !== null && manageTab === 'service',
  })
  const labTestsQuery = useQuery({
    queryKey: ['insurance-catalog', 'lab-tests'],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<LabTest[]>>('/lab-tests', { params: { per_page: 100, is_active: true } })
      return data.data
    },
    enabled: manageId !== null && manageTab === 'lab',
  })
  const medicationsQuery = useQuery({
    queryKey: ['insurance-catalog', 'medications'],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<Medication[]>>('/medications', { params: { per_page: 100, is_active: true } })
      return data.data
    },
    enabled: manageId !== null && manageTab === 'pharmacy',
  })

  const radiologyStudiesQuery = useQuery({
    queryKey: ['radiology-studies', 'insurance'],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<RadiologyStudy[]>>('/radiology-studies', { params: { per_page: 100, is_active: true } })
      return data.data
    },
    enabled: manageId !== null && manageTab === 'radiology',
  })

  const allContractsQuery = useQuery({
    queryKey: ['insurance-contracts', 'all'],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<InsuranceContract[]>>('/insurance-contracts', { params: { per_page: 100 } })
      return { rows: data.data, meta: data.meta as ApiMeta }
    },
    enabled: manageId !== null,
  })

  const copyContractMutation = useMutation({
    mutationFn: async ({ contractId, category }: { contractId: number; category: 'service' | 'lab' | 'radiology' | 'pharmacy' }) => {
      const { data } = await api.post<ApiEnvelope<InsuranceContract>>(`/insurance-providers/${manageId}/contracts/copy`, {
        contract_id: contractId,
        category,
      })
      return data.data
    },
    onSuccess: () => {
      invalidateInsurance()
      setCopySourceId(null)
      setCopyPickerOpen(false)
      toast.success(locale === 'ar' ? 'تم نسخ العقد' : 'Contract copied')
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const createProviderMutation = useMutation({
    mutationFn: async () => {
      const { data } = await api.post<ApiEnvelope<InsuranceProvider>>('/insurance-providers', {
        name: providerForm.name.trim(),
        contact_phone: providerForm.contact_phone.trim() || null,
        patient_share_percent: Number(providerForm.patient_share_percent || 0),
        company_share_percent: Number(providerForm.company_share_percent || 0),
        is_active: true,
        classes: providerClassRows
          .filter((row) => row.name.trim())
          .map((row) => ({
            name: row.name.trim(),
            patient_share_percent: Number(row.patient_share_percent || 0),
            company_share_percent: Number(row.company_share_percent || 100),
          })),
      })
      return data.data
    },
    onSuccess: () => {
      setAddOpen(false)
      setProviderForm({ name: '', contact_phone: '', patient_share_percent: '0', company_share_percent: '100' })
      setProviderClassRows([{ name: '', patient_share_percent: '0', company_share_percent: '100' }])
      invalidateInsurance()
      toast.success(locale === 'ar' ? 'تمت إضافة شركة التأمين' : 'Insurance company created')
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const updateProviderMutation = useMutation({
    mutationFn: async () => {
      if (!editProvider) throw new Error('No provider selected')
      const { data } = await api.patch<ApiEnvelope<InsuranceProvider>>(`/insurance-providers/${editProvider.id}`, {
        name: providerForm.name.trim(),
        contact_phone: providerForm.contact_phone.trim() || null,
        patient_share_percent: Number(providerForm.patient_share_percent || 0),
        company_share_percent: Number(providerForm.company_share_percent || 0),
      })
      return data.data
    },
    onSuccess: () => {
      setEditProvider(null)
      setAddOpen(false)
      setProviderForm({ name: '', contact_phone: '', patient_share_percent: '0', company_share_percent: '100' })
      setProviderClassRows([{ name: '', patient_share_percent: '0', company_share_percent: '100' }])
      invalidateInsurance()
      toast.success(locale === 'ar' ? 'تم تعديل شركة التأمين' : 'Insurance company updated')
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const deleteProviderMutation = useMutation({
    mutationFn: async (id: number) => {
      await api.delete(`/insurance-providers/${id}`)
    },
    onSuccess: () => {
      invalidateInsurance()
      toast.success(locale === 'ar' ? 'تم حذف شركة التأمين' : 'Insurance company deleted')
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const addContractItemMutation = useMutation({
    mutationFn: async (category: 'service' | 'lab' | 'radiology' | 'pharmacy') => {
      if (! manageId) throw new Error('No provider selected')
      const { data } = await api.post<ApiEnvelope<InsuranceContractService>>(`/insurance-providers/${manageId}/contract-items`, {
        category,
        item_id: itemForm.item_id ? Number(itemForm.item_id) : null,
        price: itemForm.price === '' ? null : Number(itemForm.price),
        patient_share_percent: itemForm.patient_share_percent === '' ? null : Number(itemForm.patient_share_percent),
        company_share_percent: itemForm.company_share_percent === '' ? null : Number(itemForm.company_share_percent),
      })
      return data.data
    },
    onSuccess: () => {
      setItemForm({ item_id: '', price: '', patient_share_percent: '', company_share_percent: '' })
      invalidateInsurance()
      toast.success(locale === 'ar' ? 'تمت إضافة العنصر إلى العقد' : 'Contract item added')
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const deleteContractItemMutation = useMutation({
    mutationFn: async (item: InsuranceContractService) => {
      await api.delete(`/insurance-contract-services/${item.id}`)
    },
    onSuccess: () => {
      invalidateInsurance()
      toast.success(locale === 'ar' ? 'تم حذف عنصر العقد' : 'Contract item deleted')
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const addSubsidiaryMutation = useMutation({
    mutationFn: async () => {
      const providerId = subsidiariesProvider?.id ?? manageId
      if (!providerId) throw new Error('No provider selected')
      const { data } = await api.post<ApiEnvelope<InsuranceSubsidiary>>(`/insurance-providers/${providerId}/subsidiaries`, {
        name: subsidiaryForm.name.trim(),
        is_active: true,
      })
      return data.data
    },
    onSuccess: () => {
      setSubsidiaryForm({ name: '' })
      setShowAddSubsidiary(false)
      invalidateInsurance()
      toast.success(locale === 'ar' ? 'تمت إضافة الشركة الفرعية' : 'Subsidiary added')
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const deleteSubsidiaryMutation = useMutation({
    mutationFn: async (subsidiary: InsuranceSubsidiary) => {
      await api.delete(`/insurance-subsidiaries/${subsidiary.id}`)
    },
    onSuccess: () => {
      invalidateInsurance()
      toast.success(locale === 'ar' ? 'تم حذف الشركة الفرعية' : 'Subsidiary deleted')
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const addRelationMutation = useMutation({
    mutationFn: async () => {
      const providerId = relationsProvider?.id ?? manageId
      if (!providerId) throw new Error('No provider selected')
      const { data } = await api.post(`/insurance-providers/${providerId}/relations`, {
        label: relationForm.label.trim() || null,
        patient_share_percent: Number(relationForm.patient_share_percent || 0),
        company_share_percent: Number(relationForm.company_share_percent || 100),
      })
      return data.data
    },
    onSuccess: () => {
      setRelationForm({ label: '', patient_share_percent: '0', company_share_percent: '100' })
      setShowAddRelation(false)
      invalidateInsurance()
      toast.success(locale === 'ar' ? 'تمت إضافة العلاقة' : 'Relation added')
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const deleteRelationMutation = useMutation({
    mutationFn: async (relationId: number) => {
      await api.delete(`/insurance-provider-relations/${relationId}`)
    },
    onSuccess: () => {
      invalidateInsurance()
      toast.success(locale === 'ar' ? 'تم حذف العلاقة' : 'Relation deleted')
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const approveClaimMutation = useMutation({
    mutationFn: async (claim: InsuranceClaim) => {
      const { data } = await api.post(`/insurance-claims/${claim.id}/approve`, {
        approved_amount: Number(claim.claimed_amount),
      })
      return data.data
    },
    onSuccess: () => {
      invalidateInsurance()
      toast.success(locale === 'ar' ? 'تم اعتماد المطالبة' : 'Claim approved')
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const rejectClaimMutation = useMutation({
    mutationFn: async (claim: InsuranceClaim) => {
      const { data } = await api.post(`/insurance-claims/${claim.id}/reject`)
      return data.data
    },
    onSuccess: () => {
      invalidateInsurance()
      toast.success(locale === 'ar' ? 'تم رفض المطالبة' : 'Claim rejected')
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const addClassMutation = useMutation({
    mutationFn: async () => {
      if (!manageId) throw new Error('No provider selected')
      const { data } = await api.post(`/insurance-providers/${manageId}/classes`, {
        name: classForm.name.trim(),
        patient_share_percent: Number(classForm.patient_share_percent || 0),
        company_share_percent: Number(classForm.company_share_percent || 0),
        is_active: true,
      })
      return data.data
    },
    onSuccess: () => {
      setClassForm({ name: '', patient_share_percent: '0', company_share_percent: '100' })
      invalidateInsurance()
      toast.success(locale === 'ar' ? 'تمت إضافة الفئة' : 'Class added')
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const deleteClassMutation = useMutation({
    mutationFn: async (classId: number) => {
      if (!manageId) throw new Error('No provider selected')
      await api.delete(`/insurance-providers/${manageId}/classes/${classId}`)
    },
    onSuccess: () => {
      invalidateInsurance()
      toast.success(locale === 'ar' ? 'تم حذف الفئة' : 'Class deleted')
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const importContractMutation = useMutation({
    mutationFn: async (category: 'service' | 'lab' | 'radiology' | 'pharmacy') => {
      if (!manageId) throw new Error('No provider selected')
      const { data } = await api.post(`/insurance-providers/${manageId}/contracts/import`, {
        category,
        replace_existing: false,
      })
      return data.data
    },
    onSuccess: () => {
      invalidateInsurance()
      toast.success(locale === 'ar' ? 'تم استيراد عناصر العقد' : 'Contract items imported')
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  const updateContractItemMutation = useMutation({
    mutationFn: async () => {
      if (!editingContractItem) throw new Error('No item selected')
      const { data } = await api.patch(`/insurance-contract-services/${editingContractItem.id}`, {
        price: contractItemForm.price === '' ? 0 : Number(contractItemForm.price),
        patient_share_percent: contractItemForm.patient_share_percent === '' ? 0 : Number(contractItemForm.patient_share_percent),
        company_share_percent: contractItemForm.company_share_percent === '' ? 0 : Number(contractItemForm.company_share_percent),
        requires_approval: contractItemForm.requires_approval,
      })
      return data.data
    },
    onSuccess: () => {
      setEditingContractItem(null)
      invalidateInsurance()
      toast.success(locale === 'ar' ? 'تم تحديث عنصر العقد' : 'Contract item updated')
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })


  const current = tab === 'companies' ? providersQuery : tab === 'policies' ? policiesQuery : claimsQuery
  const rows = current.data?.rows ?? []
  const pagination = current.data?.meta?.pagination
  const providers = providersQuery.data?.rows ?? []
  const provider = providerQuery.data
  const contractItems = provider?.contract_items ?? provider?.contracts?.flatMap((contract) => contract.services ?? []) ?? []
  const catalog: Array<Service | LabTest | Medication | RadiologyStudy> = manageTab === 'service'
    ? (servicesQuery.data ?? [])
    : manageTab === 'lab'
      ? (labTestsQuery.data ?? [])
      : manageTab === 'radiology'
        ? (radiologyStudiesQuery.data ?? [])
        : manageTab === 'pharmacy'
          ? (medicationsQuery.data ?? [])
          : []

  const handleCatalogChange = (value: string) => {
    const selected = catalog.find((item) => String(item.id) === value)
    setItemForm((form) => ({
      ...form,
      item_id: value,
      price: selected ? String(catalogPrice(selected)) : '',
      patient_share_percent: form.patient_share_percent || String(provider?.patient_share_percent ?? ''),
      company_share_percent: form.company_share_percent || String(provider?.company_share_percent ?? ''),
    }))
  }

  const renderClasses = () => {
    const classes = provider?.classes ?? []
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-line bg-surface-muted/20 p-3">
          <p className="mb-2 flex items-center gap-2 text-xs font-extrabold text-ink">
            <Shield className="h-4 w-4 text-scarlet-700" />
            {locale === 'ar' ? 'إضافة فئة تأمين (A / B / ...)' : 'Add insurance class (A / B / ...)'}
          </p>
          <div className="grid gap-2 sm:grid-cols-3">
            <Field label={locale === 'ar' ? 'اسم الفئة' : 'Class name'}>
              <Input value={classForm.name} onChange={(event) => setClassForm({ ...classForm, name: event.target.value })} placeholder={locale === 'ar' ? 'مثال: A' : 'e.g. A'} />
            </Field>
            <Field label={locale === 'ar' ? 'تحمل المريض %' : 'Patient share %'}>
              <Input type="number" min={0} max={100} value={classForm.patient_share_percent}
                onChange={(event) => {
                  const v = event.target.value
                  setClassForm({ ...classForm, patient_share_percent: v, company_share_percent: v === '' ? '' : String(moneyNumber(100 - Number(v))) })
                }} />
            </Field>
            <Field label={locale === 'ar' ? 'تحمل الشركة %' : 'Company share %'}>
              <Input type="number" min={0} max={100} value={classForm.company_share_percent}
                onChange={(event) => {
                  const v = event.target.value
                  setClassForm({ ...classForm, company_share_percent: v, patient_share_percent: v === '' ? '' : String(moneyNumber(100 - Number(v))) })
                }} />
            </Field>
          </div>
          <div className="mt-2 flex justify-end">
            <Button size="sm" onClick={() => addClassMutation.mutate()} loading={addClassMutation.isPending}
              disabled={!classForm.name.trim() || Math.abs(Number(classForm.patient_share_percent || 0) + Number(classForm.company_share_percent || 0) - 100) > 0.01}>
              <Plus className="h-3.5 w-3.5" />
              {locale === 'ar' ? 'إضافة فئة' : 'Add class'}
            </Button>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-line">
          {classes.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-ink-muted">
              {locale === 'ar' ? 'لا توجد فئات. أضف فئات مثل A أو B لتحديد نسب التحمل.' : 'No classes. Add classes like A or B to define share percentages.'}
            </p>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>{locale === 'ar' ? 'الفئة' : 'Class'}</th>
                  <th>{locale === 'ar' ? 'تحمل المريض' : 'Patient share'}</th>
                  <th>{locale === 'ar' ? 'تحمل الشركة' : 'Company share'}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {classes.map((cls) => (
                  <tr key={cls.id}>
                    <td className="font-extrabold text-ink">{cls.name}</td>
                    <td className="tabular-nums">{Number(cls.patient_share_percent)}%</td>
                    <td className="tabular-nums">{Number(cls.company_share_percent)}%</td>
                    <td className="text-end">
                      {canManage ? (
                        <Button variant="ghost" size="icon" onClick={() => deleteClassMutation.mutate(cls.id)} loading={deleteClassMutation.isPending}>
                          <Trash2 className="h-4 w-4 text-danger-600" />
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    )
  }

  const renderContractSection = (category: 'service' | 'lab' | 'radiology' | 'pharmacy') => {
    const items = contractItems.filter((item) => (item.category ?? 'service') === category)
    const contract = provider?.contracts?.find((entry) => (entry.services ?? []).some((service) => (service.category ?? 'service') === category))
    const CatalogIcon = category === 'service' ? Building2 : category === 'lab' ? FlaskConical : category === 'radiology' ? ScanLine : Pill
    const title = category === 'service' ? 'عقود الخدمات' : category === 'lab' ? 'عقود الفحوصات' : category === 'radiology' ? 'عقود الاشعة' : 'عقود الصيدلية'

    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-line bg-surface-muted/20 p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-xs font-extrabold text-ink">
              <CatalogIcon className="h-4 w-4 text-scarlet-700" />
              {locale === 'ar' ? `إضافة عنصر إلى ${title}` : `Add item to ${title}`}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => importContractMutation.mutate(category)}
                loading={importContractMutation.isPending}
                disabled={! provider}
              >
                <Upload className="h-3.5 w-3.5" />
                {locale === 'ar' ? 'استيراد الكل' : 'Import all'}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => { setCopySourceId(null); setCopyCategory(category); setCopyPickerOpen(true) }}
                disabled={! provider}
              >
                <Copy className="h-3.5 w-3.5" />
                {locale === 'ar' ? 'نسخ من شركة أخرى' : 'Copy from another company'}
              </Button>
              {contract ? (
                <>
                  <Button size="sm" variant="outline" onClick={() => void exportContract(contract.id, contract.contract_number, 'csv', category)}>
                    <Download className="h-3.5 w-3.5" />
                    {locale === 'ar' ? 'تصدير إكسل' : 'Export Excel'}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => void exportContract(contract.id, contract.contract_number, 'pdf', category)}>
                    <FileDown className="h-3.5 w-3.5" />
                    {locale === 'ar' ? 'تصدير PDF' : 'Export PDF'}
                  </Button>
                </>
              ) : null}
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <Field label={locale === 'ar' ? 'العنصر' : 'Catalog item'} className="sm:col-span-2">
              <Select value={itemForm.item_id} onChange={(event) => handleCatalogChange(event.target.value)}>
                <option value="">{locale === 'ar' ? 'اختر من القائمة' : 'Choose from catalog'}</option>
                {catalog.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.code ? `${item.code} — ` : ''}{item.name_ar}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={locale === 'ar' ? 'السعر' : 'Price'}>
              <Input
                type="number"
                min={0}
                value={itemForm.price}
                onChange={(event) => setItemForm({ ...itemForm, price: event.target.value })}
              />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label={locale === 'ar' ? 'تحمل المريض %' : 'Patient %'}>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={itemForm.patient_share_percent}
                  placeholder={String(provider?.patient_share_percent ?? 0)}
                  onChange={(event) => setItemForm({ ...itemForm, patient_share_percent: event.target.value })}
                />
              </Field>
              <Field label={locale === 'ar' ? 'تحمل الشركة %' : 'Company %'}>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={itemForm.company_share_percent}
                  placeholder={String(provider?.company_share_percent ?? 100)}
                  onChange={(event) => setItemForm({ ...itemForm, company_share_percent: event.target.value })}
                />
              </Field>
            </div>
          </div>
          <div className="mt-2 flex justify-end">
            <Button
              size="sm"
              onClick={() => addContractItemMutation.mutate(category)}
              loading={addContractItemMutation.isPending}
              disabled={! itemForm.item_id}
            >
              <Plus className="h-3.5 w-3.5" />
              {locale === 'ar' ? 'إضافة للعقد' : 'Add to contract'}
            </Button>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-line">
          {items.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-ink-muted">
              {locale === 'ar' ? 'لا توجد عناصر في هذا العقد بعد.' : 'No items in this contract yet.'}
            </p>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>{locale === 'ar' ? 'الرمز' : 'Code'}</th>
                  <th>{locale === 'ar' ? 'العنصر' : 'Item'}</th>
                  <th>{locale === 'ar' ? 'السعر' : 'Price'}</th>
                  <th>{locale === 'ar' ? 'تحمل المريض' : 'Patient'}</th>
                  <th>{locale === 'ar' ? 'تحمل الشركة' : 'Company'}</th>
                  <th>{locale === 'ar' ? 'موافقة' : 'Approval'}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td className="font-mono text-xs">{item.service_code}</td>
                    <td className="font-semibold text-ink">{item.service_name}</td>
                    <td className="tabular-nums">{money(Number(item.price))}</td>
                    <td className="tabular-nums">{Number(item.patient_share_percent ?? 0)}%</td>
                    <td className="tabular-nums">{Number(item.company_share_percent ?? 0)}%</td>
                    <td>
                      <Badge tone={item.requires_approval ? 'warning' : 'neutral'}>
                        {item.requires_approval ? (locale === 'ar' ? 'يتطلب موافقة' : 'Required') : (locale === 'ar' ? 'لا' : 'No')}
                      </Badge>
                    </td>
                    <td className="text-end">
                      {canManage ? (
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => {
                              setEditingContractItem(item)
                              setContractItemForm({
                                price: String(item.price ?? ''),
                                patient_share_percent: String(item.patient_share_percent ?? ''),
                                company_share_percent: String(item.company_share_percent ?? ''),
                                requires_approval: Boolean(item.requires_approval),
                              })
                            }}
                            title={locale === 'ar' ? 'تعديل' : 'Edit'}
                          >
                            <Pencil className="h-4 w-4 text-scarlet-700" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => deleteContractItemMutation.mutate(item)}
                            loading={deleteContractItemMutation.isPending}
                            title={locale === 'ar' ? 'حذف' : 'Delete'}
                          >
                            <Trash2 className="h-4 w-4 text-danger-600" />
                          </Button>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    )
  }

  const renderClaims = () => {
    const claims = provider?.claims ?? []
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-extrabold text-ink">
            {locale === 'ar' ? 'مطالبات هذه الشركة' : 'Claims for this company'}
          </p>
          <Button size="sm" variant="outline" onClick={() => setClaimExportOpen(true)}>
            <Download className="h-3.5 w-3.5" />
            {locale === 'ar' ? 'تصدير المطالبات' : 'Export claims'}
          </Button>
        </div>
        {claims.length === 0 ? (
          <p className="rounded-xl border border-line px-4 py-8 text-center text-sm text-ink-muted">
            {locale === 'ar' ? 'لا توجد مطالبات لهذه الشركة.' : 'No claims for this company.'}
          </p>
        ) : claims.map((claim) => (
          <div key={claim.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line p-3">
            <div className="min-w-0">
              <p className="font-mono text-[11px] text-ink-subtle">{claim.claim_number}</p>
              <p className="truncate text-sm font-extrabold text-ink">
                {claim.patient?.display_name ?? claim.patient?.mrn ?? `#${claim.patient_id}`}
              </p>
              <p className="mt-0.5 text-xs text-ink-muted">
                {locale === 'ar' ? 'المطالب به' : 'Claimed'}: <b className="text-ink">{money(Number(claim.claimed_amount))}</b>
                {' · '}
                {locale === 'ar' ? 'المعتمد' : 'Approved'}: <b className="text-ink">{money(Number(claim.approved_amount))}</b>
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Badge tone={claimTone(claim.status)} dot>
                {locale === 'ar' ? (claimStatusLabels[claim.status] ?? claim.status) : claim.status}
              </Badge>
              {canManage && claim.status === 'submitted' ? (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => approveClaimMutation.mutate(claim)}
                    loading={approveClaimMutation.isPending}
                  >
                    <Check className="h-3.5 w-3.5" />
                    {locale === 'ar' ? 'اعتماد' : 'Approve'}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => rejectClaimMutation.mutate(claim)}
                    loading={rejectClaimMutation.isPending}
                  >
                    <Ban className="h-3.5 w-3.5" />
                    {locale === 'ar' ? 'رفض' : 'Reject'}
                  </Button>
                </>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    )
  }

  const renderSubsidiariesContent = (subsidiaries: InsuranceSubsidiary[]) => (
    <div className="space-y-3">
      {canManage ? (
        !showAddSubsidiary ? (
          <Button size="sm" onClick={() => setShowAddSubsidiary(true)}>
            <Plus className="h-3.5 w-3.5" />
            {locale === 'ar' ? 'إضافة شركة فرعية' : 'Add subsidiary'}
          </Button>
        ) : (
          <div className="rounded-xl border border-line bg-surface-muted/20 p-3 space-y-2">
            <Field label={locale === 'ar' ? 'اسم الشركة الفرعية' : 'Subsidiary name'}>
              <Input value={subsidiaryForm.name} onChange={(event) => setSubsidiaryForm({ name: event.target.value })} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="outline" onClick={() => { setShowAddSubsidiary(false); setSubsidiaryForm({ name: '' }) }}>{locale === 'ar' ? 'إلغاء' : 'Cancel'}</Button>
              <Button size="sm" onClick={() => addSubsidiaryMutation.mutate()} loading={addSubsidiaryMutation.isPending} disabled={!subsidiaryForm.name.trim()}>
                <Check className="h-3.5 w-3.5" />
                {locale === 'ar' ? 'إضافة' : 'Add'}
              </Button>
            </div>
          </div>
        )
      ) : null}

      <div className="space-y-2">
        {subsidiaries.length === 0 ? (
          <p className="rounded-xl border border-line px-4 py-8 text-center text-sm text-ink-muted">
            {locale === 'ar' ? 'لا توجد شركات فرعية.' : 'No subsidiaries.'}
          </p>
        ) : subsidiaries.map((subsidiary) => (
          <div key={subsidiary.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line p-3">
            <p className="text-sm font-extrabold text-ink">{subsidiary.name}</p>
            {canManage ? (
              <Button variant="ghost" size="icon" onClick={() => deleteSubsidiaryMutation.mutate(subsidiary)}>
                <Trash2 className="h-4 w-4 text-danger-600" />
              </Button>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  )

  const renderRelationsContent = (relations: NonNullable<InsuranceProvider['relations']>) => (
    <div className="space-y-3">
      {canManage ? (
        !showAddRelation ? (
          <Button size="sm" onClick={() => setShowAddRelation(true)}>
            <Plus className="h-3.5 w-3.5" />
            {locale === 'ar' ? 'إضافة علاقة' : 'Add relation'}
          </Button>
        ) : (
          <div className="rounded-xl border border-line bg-surface-muted/20 p-3 space-y-2">
            <Field label={locale === 'ar' ? 'العلاقة' : 'Relation'}>
              <Input
                value={relationForm.label}
                placeholder={locale === 'ar' ? 'مثال: أم' : 'e.g. Mother'}
                onChange={(event) => setRelationForm({ ...relationForm, label: event.target.value })}
              />
            </Field>
            <div className="grid gap-2 sm:grid-cols-2">
              <Field label={locale === 'ar' ? 'تحمل المريض %' : 'Patient share %'}>
                <Input type="number" min={0} max={100} value={relationForm.patient_share_percent}
                  onChange={(event) => {
                    const v = event.target.value
                    setRelationForm({ ...relationForm, patient_share_percent: v, company_share_percent: v === '' ? '' : String(moneyNumber(100 - Number(v))) })
                  }} />
              </Field>
              <Field label={locale === 'ar' ? 'تحمل الشركة %' : 'Company share %'}>
                <Input type="number" min={0} max={100} value={relationForm.company_share_percent}
                  onChange={(event) => {
                    const v = event.target.value
                    setRelationForm({ ...relationForm, company_share_percent: v, patient_share_percent: v === '' ? '' : String(moneyNumber(100 - Number(v))) })
                  }} />
              </Field>
            </div>
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="outline" onClick={() => { setShowAddRelation(false); setRelationForm({ label: '', patient_share_percent: '0', company_share_percent: '100' }) }}>{locale === 'ar' ? 'إلغاء' : 'Cancel'}</Button>
              <Button size="sm" onClick={() => addRelationMutation.mutate()} loading={addRelationMutation.isPending}
                disabled={!relationForm.label.trim() || Math.abs(Number(relationForm.patient_share_percent || 0) + Number(relationForm.company_share_percent || 0) - 100) > 0.01}>
                <Check className="h-3.5 w-3.5" />
                {locale === 'ar' ? 'إضافة' : 'Add'}
              </Button>
            </div>
          </div>
        )
      ) : null}

      <div className="space-y-2">
        {relations.length === 0 ? (
          <p className="rounded-xl border border-line px-4 py-8 text-center text-sm text-ink-muted">
            {locale === 'ar' ? 'لا توجد علاقات مسجلة.' : 'No relations recorded.'}
          </p>
        ) : relations.map((relation) => (
          <div key={relation.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line p-3">
            <div>
              <p className="text-sm font-extrabold text-ink">{relation.label || relation.related_provider?.name || relation.relation_type}</p>
              <p className="mt-0.5 text-xs text-ink-muted">
                {locale === 'ar'
                  ? `المريض ${Number(relation.patient_share_percent ?? 0)}% · الشركة ${Number(relation.company_share_percent ?? 0)}%`
                  : `Patient ${Number(relation.patient_share_percent ?? 0)}% · Company ${Number(relation.company_share_percent ?? 0)}%`}
              </p>
            </div>
            {canManage ? (
              <Button variant="ghost" size="icon" onClick={() => deleteRelationMutation.mutate(relation.id)}>
                <Trash2 className="h-4 w-4 text-danger-600" />
              </Button>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  )

  return (
    <div>
      <PageHeader
        title={t('nav.insurance')}
        subtitle={locale === 'ar' ? 'إدارة شركات التأمين والعقود والمطالبات والعلاقات' : 'Manage insurance companies, contracts, claims and relations'}
        actions={canManage ? (
          <Button onClick={() => { setEditProvider(null); setProviderForm({ name: '', contact_phone: '', patient_share_percent: '0', company_share_percent: '100' }); setProviderClassRows([{ name: '', patient_share_percent: '0', company_share_percent: '100' }]); setAddOpen(true) }}>
            <Plus className="h-4 w-4" />
            {locale === 'ar' ? 'إضافة شركة' : 'Add company'}
          </Button>
        ) : undefined}
      />

      <Tabs
        items={[
          { id: 'companies', label: locale === 'ar' ? 'الشركات' : 'Companies', count: providersQuery.data?.meta?.pagination?.total },
          { id: 'policies', label: locale === 'ar' ? 'بوليصات المرضى' : 'Patient policies' },
          { id: 'claims', label: locale === 'ar' ? 'المطالبات' : 'Claims' },
        ]}
        value={tab}
        onChange={(value) => { setTab(value as typeof tab); setPage(1) }}
      />

      <div className="mt-4">
        {tab === 'companies' ? (
          providersQuery.isLoading ? (
            <div className="table-shell"><TableSkeleton rows={6} /></div>
          ) : providers.length === 0 ? (
            <div className="table-shell">
              <EmptyState
                icon={Shield}
                title={locale === 'ar' ? 'لا توجد شركات تأمين' : 'No insurance companies'}
                description={locale === 'ar' ? 'أضف أول شركة تأمين للبدء في إدارة العقود والمطالبات.' : 'Add your first insurance company to manage contracts and claims.'}
                action={canManage ? <Button onClick={() => { setEditProvider(null); setProviderForm({ name: '', contact_phone: '', patient_share_percent: '0', company_share_percent: '100' }); setProviderClassRows([{ name: '', patient_share_percent: '0', company_share_percent: '100' }]); setAddOpen(true) }}><Plus className="h-4 w-4" />{locale === 'ar' ? 'إضافة شركة' : 'Add company'}</Button> : undefined}
              />
            </div>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {providers.map((item) => (
                  <div
                    key={item.id}
                    className="group rounded-2xl border border-line bg-surface p-4 text-start transition hover:border-scarlet-300 hover:shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <button type="button" className="min-w-0 flex-1 text-start" onClick={() => setOptionsProvider(item)}>
                        <p className="truncate text-base font-extrabold text-ink">{item.name}</p>
                        <p className="mt-0.5 font-mono text-[11px] text-ink-subtle">{item.code}</p>
                      </button>
                      <div className="flex items-center gap-1">
                        <Badge tone={item.is_active ? 'success' : 'neutral'} dot>
                          {item.is_active ? (locale === 'ar' ? 'نشطة' : 'Active') : (locale === 'ar' ? 'متوقفة' : 'Inactive')}
                        </Badge>
                        {canManage ? (
                          <>
                            <button
                              type="button"
                              className="rounded-lg p-1.5 text-scarlet-700 hover:bg-scarlet-50"
                              title={locale === 'ar' ? 'تعديل' : 'Edit'}
                              onClick={() => {
                                setEditProvider(item)
                                setProviderForm({
                                  name: item.name ?? '',
                                  contact_phone: item.contact_phone ?? '',
                                  patient_share_percent: String(item.patient_share_percent ?? 0),
                                  company_share_percent: String(item.company_share_percent ?? item.coverage_percent ?? 100),
                                })
                                setProviderClassRows([{ name: '', patient_share_percent: '0', company_share_percent: '100' }])
                                setAddOpen(true)
                              }}
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              className="rounded-lg p-1.5 text-danger-600 hover:bg-danger-50"
                              title={locale === 'ar' ? 'حذف' : 'Delete'}
                              onClick={() => {
                                if (window.confirm(locale === 'ar' ? `حذف شركة ${item.name}؟` : `Delete ${item.name}?`)) {
                                  deleteProviderMutation.mutate(item.id)
                                }
                              }}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </>
                        ) : null}
                      </div>
                    </div>
                    <button type="button" className="mt-3 w-full text-start" onClick={() => setOptionsProvider(item)}>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="rounded-xl bg-surface-muted/60 p-2">
                          <p className="text-[10px] font-bold text-ink-subtle">{locale === 'ar' ? 'تحمل المريض' : 'Patient share'}</p>
                          <p className="mt-0.5 text-sm font-extrabold tabular-nums text-ink">{Number(item.patient_share_percent ?? 0)}%</p>
                        </div>
                        <div className="rounded-xl bg-surface-muted/60 p-2">
                          <p className="text-[10px] font-bold text-ink-subtle">{locale === 'ar' ? 'تحمل الشركة' : 'Company share'}</p>
                          <p className="mt-0.5 text-sm font-extrabold tabular-nums text-ink">{Number(item.company_share_percent ?? item.coverage_percent ?? 0)}%</p>
                        </div>
                      </div>
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
                        <span className="flex items-center gap-1"><Phone className="h-3 w-3" />{item.contact_phone ?? '—'}</span>
                        <span className="flex items-center gap-2">
                          <span className="flex items-center gap-1"><FileText className="h-3 w-3" />{item.contracts_count ?? 0}</span>
                          <span className="flex items-center gap-1"><ReceiptText className="h-3 w-3" />{item.claims_count ?? 0}</span>
                          <span className="flex items-center gap-1"><Network className="h-3 w-3" />{item.subsidiaries_count ?? 0}</span>
                        </span>
                      </div>
                    </button>
                  </div>
                ))}
              </div>
              {pagination ? (
                <div className="mt-3 table-shell">
                  <Pagination page={pagination.current_page} lastPage={pagination.last_page} total={pagination.total} from={pagination.from} to={pagination.to} onChange={setPage} />
                </div>
              ) : null}
            </>
          )
        ) : current.isLoading ? (
          <div className="table-shell"><TableSkeleton rows={8} /></div>
        ) : rows.length === 0 ? (
          <div className="table-shell"><EmptyState icon={Shield} title={t('common.noData')} /></div>
        ) : (
          <div className="table-shell">
            {tab === 'policies' ? (
              <table className="data-table">
                <thead><tr><th>{locale === 'ar' ? 'المريض' : 'Patient'}</th><th>{locale === 'ar' ? 'الشركة' : 'Provider'}</th><th>{locale === 'ar' ? 'رقم البوليصة' : 'Policy #'}</th><th>{locale === 'ar' ? 'الحالة' : 'Status'}</th></tr></thead>
                <tbody>
                  {(rows as PatientInsurance[]).map((policy) => (
                    <tr key={policy.id}>
                      <td>{policy.patient?.display_name ?? policy.patient_id}</td>
                      <td>{policy.provider?.name ?? policy.insurance_provider_id}</td>
                      <td className="font-mono text-xs">{policy.policy_number}</td>
                      <td><Badge tone="info" dot>{policy.status}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="data-table">
                <thead><tr><th>{locale === 'ar' ? 'رقم المطالبة' : 'Claim #'}</th><th>{locale === 'ar' ? 'المريض' : 'Patient'}</th><th>{locale === 'ar' ? 'المطالب به' : 'Claimed'}</th><th>{locale === 'ar' ? 'المعتمد' : 'Approved'}</th><th>{locale === 'ar' ? 'الحالة' : 'Status'}</th></tr></thead>
                <tbody>
                  {(rows as InsuranceClaim[]).map((claim) => (
                    <tr key={claim.id}>
                      <td className="font-mono text-xs">{claim.claim_number}</td>
                      <td>{claim.patient?.display_name ?? claim.patient_id}</td>
                      <td className="tabular-nums">{money(Number(claim.claimed_amount))}</td>
                      <td className="tabular-nums">{money(Number(claim.approved_amount))}</td>
                      <td><Badge tone={claimTone(claim.status)} dot>{locale === 'ar' ? (claimStatusLabels[claim.status] ?? claim.status) : claim.status}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {pagination ? <Pagination page={pagination.current_page} lastPage={pagination.last_page} total={pagination.total} from={pagination.from} to={pagination.to} onChange={setPage} /> : null}
          </div>
        )}
      </div>

      <Modal
        open={addOpen}
        onClose={() => { setAddOpen(false); setEditProvider(null) }}
        title={editProvider ? (locale === 'ar' ? 'تعديل شركة التأمين' : 'Edit insurance company') : (locale === 'ar' ? 'إضافة شركة تأمين' : 'Add insurance company')}
        footer={
          <>
            <Button variant="outline" onClick={() => { setAddOpen(false); setEditProvider(null) }}>{locale === 'ar' ? 'إلغاء' : 'Cancel'}</Button>
            <Button
              onClick={() => editProvider ? updateProviderMutation.mutate() : createProviderMutation.mutate()}
              loading={editProvider ? updateProviderMutation.isPending : createProviderMutation.isPending}
              disabled={
                ! providerForm.name.trim()
                || Math.abs(Number(providerForm.patient_share_percent || 0) + Number(providerForm.company_share_percent || 0) - 100) > 0.01
              }
            >
              <Check className="h-4 w-4" />
              {locale === 'ar' ? 'حفظ' : 'Save'}
            </Button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={locale === 'ar' ? 'اسم الشركة' : 'Company name'} required className="sm:col-span-2">
            <Input value={providerForm.name} onChange={(event) => setProviderForm({ ...providerForm, name: event.target.value })} />
          </Field>
          <Field label={locale === 'ar' ? 'رقم هاتف الشركة' : 'Company phone'} className="sm:col-span-2">
            <Input value={providerForm.contact_phone} onChange={(event) => setProviderForm({ ...providerForm, contact_phone: event.target.value })} />
          </Field>
          <Field label={locale === 'ar' ? 'تحمل المريض %' : 'Patient share %'}>
            <Input
              type="number"
              min={0}
              max={100}
              value={providerForm.patient_share_percent}
              onChange={(event) => {
                const value = event.target.value
                setProviderForm({
                  ...providerForm,
                  patient_share_percent: value,
                  company_share_percent: value === '' ? '' : String(moneyNumber(100 - Number(value))),
                })
              }}
            />
          </Field>
          <Field label={locale === 'ar' ? 'تحمل الشركة %' : 'Company share %'}>
            <Input
              type="number"
              min={0}
              max={100}
              value={providerForm.company_share_percent}
              onChange={(event) => {
                const value = event.target.value
                setProviderForm({
                  ...providerForm,
                  company_share_percent: value,
                  patient_share_percent: value === '' ? '' : String(moneyNumber(100 - Number(value))),
                })
              }}
            />
          </Field>
          <p className="text-[11px] text-ink-muted sm:col-span-2">
            {locale === 'ar' ? 'مجموع تحمل المريض وتحمل الشركة يجب أن يساوي 100%.' : 'Patient share and company share must add up to 100%.'}
          </p>
        </div>

        {!editProvider ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-extrabold text-ink">
                {locale === 'ar' ? 'الفئات (مثال: A, B)' : 'Classes (e.g. A, B)'}
              </p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setProviderClassRows([...providerClassRows, { name: '', patient_share_percent: '0', company_share_percent: '100' }])}
              >
                <Plus className="h-3.5 w-3.5" />
                {locale === 'ar' ? 'إضافة فئة' : 'Add class'}
              </Button>
            </div>
            {providerClassRows.map((row, index) => (
              <div key={index} className="grid gap-2 rounded-xl border border-line p-3 sm:grid-cols-3">
                <Field label={locale === 'ar' ? 'الفئة' : 'Class'}>
                  <Input
                    value={row.name}
                    placeholder={locale === 'ar' ? 'مثال: A' : 'e.g. A'}
                    onChange={(event) => setProviderClassRows(providerClassRows.map((r, i) => (i === index ? { ...r, name: event.target.value } : r)))}
                  />
                </Field>
                <Field label={locale === 'ar' ? 'تحمل المريض %' : 'Patient share %'}>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={row.patient_share_percent}
                    onChange={(event) => {
                      const v = event.target.value
                      setProviderClassRows(providerClassRows.map((r, i) => (i === index ? { ...r, patient_share_percent: v, company_share_percent: v === '' ? '' : String(moneyNumber(100 - Number(v))) } : r)))
                    }}
                  />
                </Field>
                <Field label={locale === 'ar' ? 'تحمل الشركة %' : 'Company share %'}>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={row.company_share_percent}
                    onChange={(event) => {
                      const v = event.target.value
                      setProviderClassRows(providerClassRows.map((r, i) => (i === index ? { ...r, company_share_percent: v, patient_share_percent: v === '' ? '' : String(moneyNumber(100 - Number(v))) } : r)))
                    }}
                  />
                </Field>
              </div>
            ))}
          </div>
        ) : null}
      </Modal>

      {manageId !== null ? (
        <div className="fixed inset-0 z-40 overflow-y-auto bg-app">
          <div className="mx-auto max-w-6xl space-y-4 p-4 lg:p-6">
            <PageHeader
              title={provider?.name ?? (locale === 'ar' ? 'إدارة شركة التأمين' : 'Insurance company')}
              subtitle={provider ? `${provider.code}${provider.contact_phone ? ` · ${provider.contact_phone}` : ''}` : undefined}
              actions={
                <Button variant="outline" onClick={() => navigate('/insurance')}>
                  {locale === 'ar' ? 'رجوع للشركات' : 'Back to companies'}
                </Button>
              }
            />
            {providerQuery.isLoading ? (
              <TableSkeleton rows={6} />
            ) : provider ? (
              <div className="space-y-4">
                <div className="grid gap-2 sm:grid-cols-3">
                  <div className="rounded-xl border border-line bg-surface-muted/30 p-3">
                    <p className="text-[11px] font-bold text-ink-subtle">{locale === 'ar' ? 'تحمل المريض' : 'Patient share'}</p>
                    <p className="mt-1 text-lg font-extrabold tabular-nums text-ink">{Number(provider.patient_share_percent ?? 0)}%</p>
                  </div>
                  <div className="rounded-xl border border-line bg-surface-muted/30 p-3">
                    <p className="text-[11px] font-bold text-ink-subtle">{locale === 'ar' ? 'تحمل الشركة' : 'Company share'}</p>
                    <p className="mt-1 text-lg font-extrabold tabular-nums text-ink">{Number(provider.company_share_percent ?? provider.coverage_percent ?? 0)}%</p>
                  </div>
                  <div className="rounded-xl border border-line bg-surface-muted/30 p-3">
                    <p className="text-[11px] font-bold text-ink-subtle">{locale === 'ar' ? 'الهاتف' : 'Phone'}</p>
                    <p className="mt-1 text-sm font-extrabold text-ink">{provider.contact_phone ?? '—'}</p>
                  </div>
                </div>

                <Tabs
                  items={[
                    { id: 'service', label: locale === 'ar' ? 'عقود الخدمات' : 'Service contracts', count: contractItems.filter((item) => (item.category ?? 'service') === 'service').length },
                    { id: 'lab', label: locale === 'ar' ? 'عقود الفحوصات' : 'Lab contracts', count: contractItems.filter((item) => item.category === 'lab').length },
                    { id: 'radiology', label: locale === 'ar' ? 'عقود الاشعة' : 'Radiology contracts', count: contractItems.filter((item) => item.category === 'radiology').length },
                    { id: 'pharmacy', label: locale === 'ar' ? 'عقود الصيدلية' : 'Pharmacy contracts', count: contractItems.filter((item) => item.category === 'pharmacy').length },
                    { id: 'classes', label: locale === 'ar' ? 'الفئات' : 'Classes', count: provider.classes?.length ?? 0 },
                    { id: 'claims', label: locale === 'ar' ? 'المطالبة' : 'Claims', count: provider.claims?.length ?? 0 },
                    { id: 'subsidiaries', label: locale === 'ar' ? 'الشركات الفرعية' : 'Subsidiaries', count: provider.subsidiaries?.length ?? 0 },
                    { id: 'relations', label: locale === 'ar' ? 'العلاقات' : 'Relations', count: provider.relations?.length ?? 0 },
                  ]}
                  value={manageTab}
                  onChange={(value) => {
                    const next = value as ManageTab
                    if (next === 'subsidiaries') {
                      setSubsidiariesProvider(provider ?? ({ id: manageId } as InsuranceProvider))
                      setShowAddSubsidiary(false)
                      return
                    }
                    if (next === 'relations') {
                      setRelationsProvider(provider ?? ({ id: manageId } as InsuranceProvider))
                      setShowAddRelation(false)
                      return
                    }
                    if (['service', 'lab', 'radiology', 'pharmacy'].includes(next)) {
                      if (manageId) navigate(`/insurance/${manageId}/contracts/${next}`)
                      return
                    }
                    setManageTab(next)
                    if (manageId) navigate(`/insurance/${manageId}/${next}`, { replace: true })
                    if (value === 'claims') setClaimExportOpen(true)
                  }}
                />

                {manageTab === 'service' ? renderContractSection('service') : null}
                {manageTab === 'lab' ? renderContractSection('lab') : null}
                {manageTab === 'radiology' ? renderContractSection('radiology') : null}
                {manageTab === 'pharmacy' ? renderContractSection('pharmacy') : null}
                {manageTab === 'classes' ? renderClasses() : null}
                {manageTab === 'claims' ? renderClaims() : null}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      <Modal
        open={copyPickerOpen}
        onClose={() => { setCopyPickerOpen(false); setCopySourceId(null) }}
        title={locale === 'ar' ? 'نسخ عقد من شركة أخرى' : 'Copy contract from another company'}
      >
        <div className="space-y-3">
          <Field label={locale === 'ar' ? 'العقد المصدر' : 'Source contract'}>
            <Select value={String(copySourceId ?? '')} onChange={(event) => setCopySourceId(event.target.value ? Number(event.target.value) : null)}>
              <option value="">{locale === 'ar' ? 'اختر عقداً' : 'Choose a contract'}</option>
              {allContractsQuery.data?.rows
                .filter((entry) => entry.insurance_provider_id !== manageId)
                .filter((entry) => (entry.services ?? []).some((service) => (service.category ?? 'service') === copyCategory))
                .map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.provider?.name ? `${entry.provider.name} — ` : ''}{entry.contract_number}
                  </option>
                ))}
            </Select>
          </Field>
          <Button
            onClick={() => {
              if (copySourceId) copyContractMutation.mutate({ contractId: copySourceId, category: copyCategory })
            }}
            loading={copyContractMutation.isPending}
            disabled={! copySourceId}
          >
            <Check className="h-4 w-4" />
            {locale === 'ar' ? 'نسخ العقد' : 'Copy contract'}
          </Button>
        </div>
      </Modal>

      <Modal
        open={Boolean(optionsProvider)}
        onClose={() => setOptionsProvider(null)}
        title={optionsProvider?.name ?? (locale === 'ar' ? 'خيارات الشركة' : 'Company options')}
      >
        {optionsProvider ? (
          <div className="grid gap-2 sm:grid-cols-2">
            <Button variant="outline" className="justify-start" onClick={() => { navigate(`/insurance/${optionsProvider.id}/contracts/service`); setOptionsProvider(null) }}>
              <Building2 className="h-4 w-4" /> {locale === 'ar' ? 'عقود الخدمات' : 'Service contracts'}
            </Button>
            <Button variant="outline" className="justify-start" onClick={() => { navigate(`/insurance/${optionsProvider.id}/contracts/lab`); setOptionsProvider(null) }}>
              <FlaskConical className="h-4 w-4" /> {locale === 'ar' ? 'عقود المختبر' : 'Lab contracts'}
            </Button>
            <Button variant="outline" className="justify-start" onClick={() => { navigate(`/insurance/${optionsProvider.id}/contracts/radiology`); setOptionsProvider(null) }}>
              <ScanLine className="h-4 w-4" /> {locale === 'ar' ? 'عقود الأشعة' : 'Radiology contracts'}
            </Button>
            <Button variant="outline" className="justify-start" onClick={() => { navigate(`/insurance/${optionsProvider.id}/contracts/pharmacy`); setOptionsProvider(null) }}>
              <Pill className="h-4 w-4" /> {locale === 'ar' ? 'عقود الصيدلية' : 'Pharmacy contracts'}
            </Button>
            <Button variant="outline" className="justify-start" onClick={() => { setRelationsProvider(optionsProvider); setShowAddRelation(false); setOptionsProvider(null) }}>
              <Network className="h-4 w-4" /> {locale === 'ar' ? 'العلاقات' : 'Relations'}
            </Button>
            <Button variant="outline" className="justify-start" onClick={() => { setSubsidiariesProvider(optionsProvider); setShowAddSubsidiary(false); setOptionsProvider(null) }}>
              <Network className="h-4 w-4" /> {locale === 'ar' ? 'الشركات الفرعية' : 'Subsidiaries'}
            </Button>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(relationsProvider)}
        onClose={() => { setRelationsProvider(null); setShowAddRelation(false) }}
        title={locale === 'ar' ? `علاقات ${relationsProvider?.name ?? ''}` : `Relations - ${relationsProvider?.name ?? ''}`}
      >
        {relationsProviderQuery.isLoading ? <TableSkeleton rows={3} /> : renderRelationsContent(relationsProviderQuery.data?.relations ?? [])}
      </Modal>

      <Modal
        open={Boolean(subsidiariesProvider)}
        onClose={() => { setSubsidiariesProvider(null); setShowAddSubsidiary(false) }}
        title={locale === 'ar' ? `الشركات الفرعية - ${subsidiariesProvider?.name ?? ''}` : `Subsidiaries - ${subsidiariesProvider?.name ?? ''}`}
      >
        {subsidiariesProviderQuery.isLoading ? <TableSkeleton rows={3} /> : renderSubsidiariesContent(subsidiariesProviderQuery.data?.subsidiaries ?? [])}
      </Modal>

      <Modal
        open={Boolean(editingContractItem)}
        onClose={() => setEditingContractItem(null)}
        title={locale === 'ar' ? 'تعديل عنصر العقد' : 'Edit contract item'}
        footer={
          <>
            <Button variant="outline" onClick={() => setEditingContractItem(null)}>{locale === 'ar' ? 'إلغاء' : 'Cancel'}</Button>
            <Button onClick={() => updateContractItemMutation.mutate()} loading={updateContractItemMutation.isPending}>
              <Check className="h-4 w-4" />
              {locale === 'ar' ? 'حفظ' : 'Save'}
            </Button>
          </>
        }
      >
        {editingContractItem ? (
          <div className="space-y-3">
            <p className="rounded-xl bg-surface-muted/50 px-3 py-2 text-xs font-bold text-ink">
              {editingContractItem.service_code} · {editingContractItem.service_name}
            </p>
            <Field label={locale === 'ar' ? 'السعر' : 'Price'}>
              <Input type="number" min={0} value={contractItemForm.price} onChange={(event) => setContractItemForm({ ...contractItemForm, price: event.target.value })} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={locale === 'ar' ? 'تحمل المريض %' : 'Patient share %'}>
                <Input type="number" min={0} max={100} value={contractItemForm.patient_share_percent} onChange={(event) => setContractItemForm({ ...contractItemForm, patient_share_percent: event.target.value })} />
              </Field>
              <Field label={locale === 'ar' ? 'تحمل الشركة %' : 'Company share %'}>
                <Input type="number" min={0} max={100} value={contractItemForm.company_share_percent} onChange={(event) => setContractItemForm({ ...contractItemForm, company_share_percent: event.target.value })} />
              </Field>
            </div>
            <label className="flex items-center gap-2 rounded-lg border border-line bg-surface p-2.5 text-xs font-semibold text-ink">
              <input type="checkbox" checked={contractItemForm.requires_approval} onChange={(event) => setContractItemForm({ ...contractItemForm, requires_approval: event.target.checked })} />
              {locale === 'ar' ? 'يتطلب موافقة الشركة قبل تقديم الخدمة' : 'Requires company approval before service'}
            </label>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={claimExportOpen}
        onClose={() => setClaimExportOpen(false)}
        title={locale === 'ar' ? 'تصدير مطالبات التأمين' : 'Export insurance claims'}
      >
        <div className="space-y-3">
          <Field label={locale === 'ar' ? 'من تاريخ' : 'From date'}>
            <Input type="date" value={claimExportStart} onChange={(event) => setClaimExportStart(event.target.value)} />
          </Field>
          <Field label={locale === 'ar' ? 'إلى تاريخ' : 'To date'}>
            <Input type="date" value={claimExportEnd} onChange={(event) => setClaimExportEnd(event.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setClaimExportOpen(false)}>{locale === 'ar' ? 'إلغاء' : 'Cancel'}</Button>
            <Button onClick={() => void exportClaims()}>
              <Download className="h-4 w-4" />
              {locale === 'ar' ? 'تصدير' : 'Export'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
