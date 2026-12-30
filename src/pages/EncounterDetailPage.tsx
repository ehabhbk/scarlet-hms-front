import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Download,
  Eye,
  FileDown,
  FileText,
  FlaskConical,
  HeartPulse,
  History as HistoryIcon,
  Image as ImageIcon,
  Loader2,
  Lock,
  Minus,
  Pencil,
  Pill,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  Save,
  ScanLine,
  Stethoscope,
  Trash2,
  User,
  Users,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader, EmptyState } from '@/components/ui/PageHeader'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Field, Input, Select, Textarea } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { Tabs } from '@/components/ui/Tabs'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { StatusBadge } from '@/components/ui/StatusBadge'
import { api, parseApiError } from '@/lib/api'
import { pharmacyApi } from '@/lib/pharmacyApi'
import { printLabOrderReport } from '@/utils/printLabOrder'
import type {
  ApiEnvelope,
  Appointment,
  Encounter,
  EncounterCatalogs,
  EncounterHistoryData,
  EncounterServiceItem,
  LabOrder,
  PatientAllergy,
  PatientCondition,
  PatientVital,
  Prescription,
  QueueBoard,
  QueueTicket,
  RadiologyImage,
  RadiologyOrder,
  VitalSign,
} from '@/lib/types'
import { formatDate, formatDateTime, nameOf, patientDisplayName } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useLocale } from '@/hooks/useLocale'
import { useAuthStore } from '@/stores/auth'
import { usePermission, useMeta } from '@/hooks/useMeta'

interface HistoryForm extends EncounterHistoryData {
  current_illness: NonNullable<EncounterHistoryData['current_illness']>
  surgical_history: NonNullable<EncounterHistoryData['surgical_history']>
}

type ExaminationKey =
  | 'general_appearance'
  | 'skin'
  | 'head_neck'
  | 'eyes'
  | 'ent'
  | 'chest'
  | 'heart'
  | 'abdomen'
  | 'extremities'
  | 'neurological'
  | 'notes'

type ExaminationForm = Record<ExaminationKey, string>

const emptyExamination: ExaminationForm = {
  general_appearance: '',
  skin: '',
  head_neck: '',
  eyes: '',
  ent: '',
  chest: '',
  heart: '',
  abdomen: '',
  extremities: '',
  neurological: '',
  notes: '',
}

interface EncounterChart {
  lab_orders: LabOrder[]
  radiology_orders: RadiologyOrder[]
  prescriptions: Prescription[]
  appointments: Appointment[]
}

const emptyHistory: HistoryForm = {
  current_complaint: '',
  current_illness: {
    pain_location: '',
    spread: '',
    accompanying_symptoms: '',
    repetition: '',
    aggravating_factors: '',
    relieving_factors: '',
    pain_extent: '',
  },
  previous_illness: '',
  surgical_history: {
    chronic_diseases: '',
    previous_surgeries: '',
    previous_hospitalization: '',
    vaccinations: '',
  },
  drug_history: '',
  allergies: '',
  family_history: '',
  social_history: '',
}

const emptyVitals = {
  temperature_c: '',
  heart_rate: '',
  respiratory_rate: '',
  systolic_bp: '',
  diastolic_bp: '',
  oxygen_saturation: '',
  weight_kg: '',
  height_cm: '',
  pain_score: '',
  notes: '',
}

const emptyDiagnosis = {
  icd10_code: '',
  name_ar: '',
  name_en: '',
  type: 'primary',
  certainty: 'suspected',
  notes: '',
}

const emptyNote = { type: 'progress', content: '', sign: false }

const bloodTypes = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']

const emptyAllergyDraft = { allergen: '', reaction: '', severity: 'mild' }
const emptyConditionDraft = { type: 'chronic', code: '', name_ar: '', name_en: '', diagnosed_on: '', notes: '' }

type RequestKind = 'service' | 'lab' | 'radiology'

interface RequestCatalogItem {
  id: number
  code?: string
  name_ar: string
  name_en?: string | null
  price: number
  unit?: string | null
  modality?: string | null
}

function todayISO() {
  return new Date().toISOString().slice(0, 10)
}

function nowTime() {
  const now = new Date()
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

function vitalFlags(vital: PatientVital | VitalSign): string[] {
  const flags: string[] = []
  const temperature = Number(vital.temperature_c)
  const heartRate = Number(vital.heart_rate)
  const systolic = Number(vital.systolic_bp)
  const oxygen = Number(vital.oxygen_saturation)
  if (Number.isFinite(temperature) && temperature >= 38) flags.push('fever')
  if (Number.isFinite(heartRate) && heartRate > 100) flags.push('tachycardia')
  if (Number.isFinite(heartRate) && heartRate < 60) flags.push('bradycardia')
  if (Number.isFinite(systolic) && systolic >= 140) flags.push('high_systolic')
  if (Number.isFinite(oxygen) && oxygen < 94) flags.push('low_oxygen')
  return flags
}

export function EncounterDetailPage() {
  const { t } = useTranslation()
  const locale = useLocale()
  const navigate = useNavigate()
  const params = useParams()
  const encounterId = Number(params.id)
  const user = useAuthStore((state) => state.user)
  const queryClient = useQueryClient()
  const { data: meta } = useMeta()
  const canUpdate = usePermission('encounters.update')
  const canSign = usePermission('encounters.sign')
  const canUpdatePatient = usePermission('patients.update')
  const canAddVitals = usePermission('vitals.create')
  const canAddDiagnosis = usePermission('diagnoses.create')
  const canAddNote = usePermission('clinical_notes.create')
  const canCreateAppointment = usePermission('appointments.create')

  const [history, setHistory] = useState<HistoryForm>(emptyHistory)
  const [examination, setExamination] = useState<ExaminationForm>(emptyExamination)
  const [vitalsOpen, setVitalsOpen] = useState(false)
  const [diagnosisOpen, setDiagnosisOpen] = useState(false)
  const [noteOpen, setNoteOpen] = useState(false)
  const [signOpen, setSignOpen] = useState(false)
  const [vitalsForm, setVitalsForm] = useState(emptyVitals)
  const [diagnosisForm, setDiagnosisForm] = useState(emptyDiagnosis)
  const [noteForm, setNoteForm] = useState(emptyNote)
  const [tab, setTab] = useState('patient')
  const [callOpen, setCallOpen] = useState(false)
  const [allergyEditor, setAllergyEditor] = useState<{ open: boolean; editing: PatientAllergy | null }>({ open: false, editing: null })
  const [conditionEditor, setConditionEditor] = useState<{ open: boolean; editing: PatientCondition | null }>({ open: false, editing: null })
  const [allergyDraft, setAllergyDraft] = useState(emptyAllergyDraft)
  const [conditionDraft, setConditionDraft] = useState(emptyConditionDraft)

  const [assignDrafts, setAssignDrafts] = useState<Record<number, { doctor_id: string; nurse_ids: string[] }>>({})
  const [assignOpen, setAssignOpen] = useState<Record<number, 'doctor' | 'nurse' | null>>({})
  const [requestOpen, setRequestOpen] = useState(false)
  const [requestKind, setRequestKind] = useState<RequestKind>('service')
  const [requestSelected, setRequestSelected] = useState<number[]>([])
  const [requestQuantities, setRequestQuantities] = useState<Record<number, string>>({})
  const [requestDoctorId, setRequestDoctorId] = useState('')
  const [requestNurseIds, setRequestNurseIds] = useState<string[]>([])
  const [deleteTarget, setDeleteTarget] = useState<EncounterServiceItem | null>(null)
  const [labViewOrder, setLabViewOrder] = useState<LabOrder | null>(null)
  const [labHistoryOpen, setLabHistoryOpen] = useState(false)

  const [appointmentOpen, setAppointmentOpen] = useState(false)
  const [appointmentForm, setAppointmentForm] = useState({
    date: todayISO(),
    time: nowTime(),
    duration: '30',
    type: 'new',
    doctor_id: '',
    reason: '',
  })

  const [viewer, setViewer] = useState<{ image: RadiologyImage; url: string | null } | null>(null)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const dragRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null)

  const { data: encounter, isLoading } = useQuery({
    queryKey: ['encounter', encounterId],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<Encounter>>(`/encounters/${encounterId}`)
      return data.data
    },
    enabled: Number.isFinite(encounterId),
  })

  useEffect(() => {
    if (!encounter) return
    const data = encounter.history_data
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHistory({
      ...emptyHistory,
      ...(data ?? {}),
      current_illness: { ...emptyHistory.current_illness, ...(data?.current_illness ?? {}) },
      surgical_history: { ...emptyHistory.surgical_history, ...(data?.surgical_history ?? {}) },
    })
    const exam = encounter.examination_data ?? {}
    setExamination({
      ...emptyExamination,
      ...Object.fromEntries(
        Object.entries(exam).map(([key, value]) => [key, value ?? '']),
      ),
    } as ExaminationForm)
  }, [encounter])

  const branchId = Number(user?.branch_id ?? 0) || undefined
  const departmentId = encounter?.department_id ?? undefined
  const patientId = encounter?.patient?.id

  const { data: queueBoard } = useQuery({
    queryKey: ['queue-board', branchId, departmentId, encounterId],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<QueueBoard>>('/queues', {
        params: { branch_id: branchId, department_id: departmentId },
      })
      return data.data
    },
    enabled: Boolean(branchId && departmentId),
  })

  const { data: previousEncounters } = useQuery({
    queryKey: ['encounters', 'patient-history', patientId],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<Encounter[]>>('/encounters', {
        params: { patient_id: patientId, per_page: 20 },
      })
      return data.data
    },
    enabled: Boolean(patientId),
  })

  const { data: patientVitals } = useQuery({
    queryKey: ['encounters', 'patient-vitals', encounterId],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<PatientVital[]>>(`/encounters/${encounterId}/patient-vitals`)
      return data.data
    },
    enabled: Boolean(encounterId),
  })

  const { data: services } = useQuery({
    queryKey: ['encounters', 'services', encounterId],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<EncounterServiceItem[]>>(`/encounters/${encounterId}/services`, {
        params: { current: 1 },
      })
      return data.data
    },
    enabled: Boolean(encounterId),
  })

  const { data: catalogs } = useQuery({
    queryKey: ['encounters', 'catalogs'],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<EncounterCatalogs>>('/encounters/catalogs')
      return data.data
    },
    enabled: Boolean(encounterId),
    staleTime: 5 * 60 * 1000,
  })

  const { data: chart } = useQuery({
    queryKey: ['encounters', 'chart', encounterId],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<EncounterChart>>(`/encounters/${encounterId}/chart`)
      return data.data
    },
    enabled: Boolean(encounterId),
  })

  const labOrders = chart?.lab_orders ?? []
  const radiologyOrders = chart?.radiology_orders ?? []
  const prescriptions = chart?.prescriptions ?? []
  const appointments = chart?.appointments ?? []

  // Medication request (clinic -> pharmacy)
  const [rxModalOpen, setRxModalOpen] = useState(false)
  const [rxSearch, setRxSearch] = useState('')
  const [rxItems, setRxItems] = useState<Array<{ medication_id: number; name: string; price: number; quantity: string; dosage: string; frequency: string; duration: string; instructions: string }>>([])
  const [rxNotes, setRxNotes] = useState('')
  const rxMeds = useQuery({
    queryKey: ['encounter-rx-meds', rxSearch],
    queryFn: () => pharmacyApi.medications({ search: rxSearch, status: 'active', per_page: 15 }),
    enabled: rxModalOpen && rxSearch.trim().length >= 1,
  })
  const addRxMed = (med: { id: number; name_ar: string; name_en?: string | null; sale_price?: number | string | null; unit_price?: number | string | null }) => {
    if (rxItems.some((i) => i.medication_id === med.id)) return
    setRxItems((prev) => [...prev, {
      medication_id: med.id,
      name: med.name_en || med.name_ar,
      price: Number(med.sale_price ?? med.unit_price ?? 0),
      quantity: '1',
      dosage: '',
      frequency: '',
      duration: '',
      instructions: '',
    }])
    setRxSearch('')
  }
  const updateRxItem = (id: number, patch: Partial<(typeof rxItems)[number]>) => {
    setRxItems((prev) => prev.map((i) => i.medication_id === id ? { ...i, ...patch } : i))
  }
  const removeRxItem = (id: number) => setRxItems((prev) => prev.filter((i) => i.medication_id !== id))
  const submitRx = useMutation({
    mutationFn: async () => {
      if (!encounter) throw new Error('No encounter')
      if (rxItems.length === 0) throw new Error('No items')
      return api.post('/prescriptions', {
        patient_id: encounter.patient_id,
        encounter_id: encounter.id,
        branch_id: encounter.branch_id,
        doctor_id: encounter.doctor_id ?? undefined,
        notes: rxNotes || undefined,
        items: rxItems.map((i) => ({
          medication_id: i.medication_id,
          quantity: Number(i.quantity) || 1,
          dosage: i.dosage || undefined,
          frequency: i.frequency || undefined,
          duration: i.duration || undefined,
          instructions: i.instructions || undefined,
        })),
      })
    },
    onSuccess: () => {
      toast.success(t('encounters.rxSent', { defaultValue: 'Medication request sent to pharmacy.' }))
      setRxModalOpen(false)
      setRxItems([])
      setRxNotes('')
      setRxSearch('')
      invalidate()
      void queryClient.invalidateQueries({ queryKey: ['pharmacy'] })
    },
    onError: (error) => toast.error(parseApiError(error).message || t('errors.generic')),
  })

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['encounter', encounterId] })
    void queryClient.invalidateQueries({ queryKey: ['encounters'] })
    void queryClient.invalidateQueries({ queryKey: ['patient-timeline'] })
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    void queryClient.invalidateQueries({ queryKey: ['queues'] })
    void queryClient.invalidateQueries({ queryKey: ['queue-board'] })
    void queryClient.invalidateQueries({ queryKey: ['public-queue'] })
    void queryClient.invalidateQueries({ queryKey: ['reception', 'public-queue'] })
    void queryClient.invalidateQueries({ queryKey: ['reception', 'visits'] })
  }

  const historyMutation = useMutation({
    mutationFn: async () => {
      await api.patch(`/encounters/${encounterId}`, { history_data: history })
    },
    onSuccess: () => {
      toast.success(t('encounters.historySaved'))
      invalidate()
    },
    onError: (error) => toast.error(parseApiError(error).message || t('errors.generic')),
  })

  const examinationMutation = useMutation({
    mutationFn: async () => {
      await api.patch(`/encounters/${encounterId}`, { examination_data: examination })
    },
    onSuccess: () => {
      toast.success(t('encounters.examinationSaved'))
      invalidate()
    },
    onError: (error) => toast.error(parseApiError(error).message || t('errors.generic')),
  })

  const deleteRequestMutation = useMutation({
    mutationFn: async (item: EncounterServiceItem) => {
      await api.delete(`/encounters/${encounterId}/services/${item.id}`)
      return item
    },
    onSuccess: () => {
      toast.success(t('encounters.requestDeleted'))
      setDeleteTarget(null)
      void queryClient.invalidateQueries({ queryKey: ['encounters', 'services', encounterId] })
      void queryClient.invalidateQueries({ queryKey: ['encounters', 'chart', encounterId] })
      void queryClient.invalidateQueries({ queryKey: ['reception', 'visits'] })
    },
    onError: (error) => toast.error(parseApiError(error).message || t('errors.generic')),
  })

  const refreshPatient = () => {
    void queryClient.invalidateQueries({ queryKey: ['encounter', encounterId] })
    void queryClient.invalidateQueries({ queryKey: ['encounters'] })
    if (patientId) {
      void queryClient.invalidateQueries({ queryKey: ['patient', patientId] })
      void queryClient.invalidateQueries({ queryKey: ['patient-timeline', patientId] })
      void queryClient.invalidateQueries({ queryKey: ['encounters', 'patient-history', patientId] })
    }
  }

  const bloodTypeMutation = useMutation({
    mutationFn: async (bloodType: string) => {
      await api.patch(`/patients/${patientId}`, { blood_type: bloodType || null })
    },
    onSuccess: () => {
      toast.success(t('common.saved'))
      refreshPatient()
    },
    onError: (error) => toast.error(parseApiError(error).message || t('errors.generic')),
  })

  const openAllergyEditor = (allergy?: PatientAllergy) => {
    setAllergyDraft(
      allergy
        ? { allergen: allergy.allergen, reaction: allergy.reaction ?? '', severity: allergy.severity }
        : emptyAllergyDraft,
    )
    setAllergyEditor({ open: true, editing: allergy ?? null })
  }

  const openConditionEditor = (condition?: PatientCondition) => {
    setConditionDraft(
      condition
        ? {
            type: condition.type,
            code: condition.code ?? '',
            name_ar: condition.name_ar,
            name_en: condition.name_en ?? '',
            diagnosed_on: condition.diagnosed_on ? condition.diagnosed_on.slice(0, 10) : '',
            notes: condition.notes ?? '',
          }
        : emptyConditionDraft,
    )
    setConditionEditor({ open: true, editing: condition ?? null })
  }

  const allergyMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        allergen: allergyDraft.allergen.trim(),
        reaction: allergyDraft.reaction.trim() || null,
        severity: allergyDraft.severity,
      }
      if (allergyEditor.editing) {
        await api.patch(`/patients/${patientId}/allergies/${allergyEditor.editing.id}`, payload)
      } else {
        await api.post(`/patients/${patientId}/allergies`, payload)
      }
    },
    onSuccess: () => {
      toast.success(allergyEditor.editing ? t('common.saved') : t('patients.allergyAdded'))
      setAllergyEditor({ open: false, editing: null })
      refreshPatient()
    },
    onError: (error) => toast.error(parseApiError(error).message || t('errors.generic')),
  })

  const conditionMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        type: conditionDraft.type,
        code: conditionDraft.code.trim() || null,
        name_ar: conditionDraft.name_ar.trim(),
        name_en: conditionDraft.name_en.trim() || null,
        diagnosed_on: conditionDraft.diagnosed_on || null,
        notes: conditionDraft.notes.trim() || null,
      }
      if (conditionEditor.editing) {
        await api.patch(`/patients/${patientId}/conditions/${conditionEditor.editing.id}`, payload)
      } else {
        await api.post(`/patients/${patientId}/conditions`, payload)
      }
    },
    onSuccess: () => {
      toast.success(conditionEditor.editing ? t('common.saved') : t('patients.conditionAdded'))
      setConditionEditor({ open: false, editing: null })
      refreshPatient()
    },
    onError: (error) => toast.error(parseApiError(error).message || t('errors.generic')),
  })

  const deleteAllergyMutation = useMutation({
    mutationFn: async (allergy: PatientAllergy) => {
      await api.delete(`/patients/${patientId}/allergies/${allergy.id}`)
    },
    onSuccess: () => {
      toast.success(t('patients.allergyRemoved'))
      setAllergyEditor({ open: false, editing: null })
      refreshPatient()
    },
    onError: (error) => toast.error(parseApiError(error).message || t('errors.generic')),
  })

  const deleteConditionMutation = useMutation({
    mutationFn: async (condition: PatientCondition) => {
      await api.delete(`/patients/${patientId}/conditions/${condition.id}`)
    },
    onSuccess: () => {
      toast.success(t('patients.conditionRemoved'))
      setConditionEditor({ open: false, editing: null })
      refreshPatient()
    },
    onError: (error) => toast.error(parseApiError(error).message || t('errors.generic')),
  })

  const signMutation = useMutation({
    mutationFn: async () => {
      const { data } = await api.post<ApiEnvelope<Encounter>>(`/encounters/${encounterId}/sign`)
      return data.data
    },
    onSuccess: () => {
      toast.success(t('encounters.signSuccess'))
      setSignOpen(false)
      invalidate()
      navigate('/encounters')
    },
    onError: (error) => toast.error(parseApiError(error).message || t('encounters.signRequiresContent')),
  })

  const callNextMutation = useMutation({
    mutationFn: async () => {
      const { data } = await api.post<ApiEnvelope<QueueTicket>>('/queues/next', {
        branch_id: branchId,
        department_id: departmentId,
        doctor_id: encounter?.doctor_id ?? undefined,
      })
      return data.data
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['queues'] })
      void queryClient.invalidateQueries({ queryKey: ['reception', 'public-queue'] })
    },
    onError: (error) => toast.error(parseApiError(error).message || t('encounters.callNextSubtitle')),
  })

  const vitalsMutation = useMutation({
    mutationFn: async () => {
      const payload = Object.fromEntries(
        Object.entries(vitalsForm).map(([key, value]) => [key, value === '' ? null : value]),
      )
      await api.post(`/encounters/${encounterId}/vitals`, payload)
    },
    onSuccess: () => {
      toast.success(t('encounters.vitalsSaved'))
      setVitalsOpen(false)
      setVitalsForm(emptyVitals)
      invalidate()
      void queryClient.invalidateQueries({ queryKey: ['encounters', 'patient-vitals', encounterId] })
    },
    onError: (error) => toast.error(parseApiError(error).message || t('errors.generic')),
  })

  const diagnosisMutation = useMutation({
    mutationFn: async () => {
      await api.post(`/encounters/${encounterId}/diagnoses`, diagnosisForm)
    },
    onSuccess: () => {
      toast.success(t('encounters.diagnosisAdded'))
      setDiagnosisOpen(false)
      setDiagnosisForm(emptyDiagnosis)
      invalidate()
    },
    onError: (error) => toast.error(parseApiError(error).message || t('errors.generic')),
  })

  const noteMutation = useMutation({
    mutationFn: async () => {
      await api.post(`/encounters/${encounterId}/notes`, noteForm)
    },
    onSuccess: () => {
      toast.success(t('encounters.noteAdded'))
      setNoteOpen(false)
      setNoteForm(emptyNote)
      invalidate()
    },
    onError: (error) => toast.error(parseApiError(error).message || t('errors.generic')),
  })

  const assignMutation = useMutation({
    mutationFn: async (item: EncounterServiceItem) => {
      const draft = assignDrafts[item.id] ?? {
        doctor_id: item.doctor_id ? String(item.doctor_id) : '',
        nurse_ids: (item.nurse_ids ?? []).map(String),
      }
      await api.patch(`/encounters/${encounterId}/services/${item.id}`, {
        doctor_id: draft.doctor_id ? Number(draft.doctor_id) : null,
        nurse_ids: draft.nurse_ids.map(Number),
      })
    },
    onSuccess: () => {
      toast.success(t('clinic.assignmentSaved'))
      void queryClient.invalidateQueries({ queryKey: ['encounters', 'services', encounterId] })
      void queryClient.invalidateQueries({ queryKey: ['reception', 'visits'] })
    },
    onError: (error) => toast.error(parseApiError(error).message || t('errors.generic')),
  })

  const requestMutation = useMutation({
    mutationFn: async () => {
      await api.post(`/encounters/${encounterId}/requests`, {
        items: requestSelected.map((id) => ({
          type: requestKind,
          id,
          quantity: Math.max(1, Number(requestQuantities[id] ?? 1) || 1),
          doctor_id: requestDoctorId ? Number(requestDoctorId) : null,
          nurse_ids: requestNurseIds.map(Number),
        })),
      })
    },
    onSuccess: () => {
      toast.success(t('encounters.serviceRequested'))
      setRequestOpen(false)
      setRequestSelected([])
      setRequestQuantities({})
      setRequestNurseIds([])
      void queryClient.invalidateQueries({ queryKey: ['encounters', 'services', encounterId] })
      void queryClient.invalidateQueries({ queryKey: ['encounters', 'chart', encounterId] })
      void queryClient.invalidateQueries({ queryKey: ['reception', 'visits'] })
    },
    onError: (error) => toast.error(parseApiError(error).message || t('errors.generic')),
  })

  const appointmentMutation = useMutation({
    mutationFn: async () => {
      await api.post('/appointments', {
        patient_id: patientId,
        branch_id: encounter?.branch_id,
        department_id: encounter?.department_id,
        doctor_id: appointmentForm.doctor_id ? Number(appointmentForm.doctor_id) : null,
        scheduled_at: `${appointmentForm.date}T${appointmentForm.time}:00`,
        duration_minutes: Number(appointmentForm.duration) || 30,
        type: appointmentForm.type,
        reason: appointmentForm.reason || null,
      })
    },
    onSuccess: () => {
      toast.success(t('encounters.appointmentCreated'))
      setAppointmentOpen(false)
      void queryClient.invalidateQueries({ queryKey: ['encounters', 'chart', encounterId] })
      void queryClient.invalidateQueries({ queryKey: ['appointments'] })
    },
    onError: (error) => toast.error(parseApiError(error).message || t('errors.generic')),
  })

  const medicalFileMutation = useMutation({
    mutationFn: async () => {
      const { data } = await api.get<Blob>(`/encounters/${encounterId}/medical-file`, { responseType: 'blob' })
      return data
    },
    onSuccess: (blob) => downloadBlob(blob, `medical-file-${encounter?.encounter_number ?? encounterId}.pdf`),
    onError: (error) => toast.error(parseApiError(error).message || t('errors.generic')),
  })

  const ArrowBack = locale === 'ar' ? ArrowRight : ArrowLeft

  const openRequest = (kind: RequestKind) => {
    setRequestKind(kind)
    setRequestSelected([])
    setRequestQuantities({})
    setRequestNurseIds(encounter?.nurse_id ? [String(encounter.nurse_id)] : [])
    setRequestDoctorId(encounter?.doctor_id ? String(encounter.doctor_id) : user?.id ? String(user.id) : '')
    setRequestOpen(true)
  }

  const openViewer = async (image: RadiologyImage) => {
    if (viewer?.url) URL.revokeObjectURL(viewer.url)
    setViewer({ image, url: null })
    setZoom(1)
    setPan({ x: 0, y: 0 })
    try {
      const { data } = await api.get<Blob>(`/radiology-images/${image.id}/download`, { responseType: 'blob' })
      setViewer({ image, url: URL.createObjectURL(data) })
    } catch (error) {
      toast.error(parseApiError(error).message || t('errors.generic'))
    }
  }

  const closeViewer = () => {
    if (viewer?.url) URL.revokeObjectURL(viewer.url)
    setViewer(null)
    setZoom(1)
    setPan({ x: 0, y: 0 })
  }

  const staff = meta?.doctors ?? []
  const doctors = staff.filter((member) => member.staff_type !== 'nurse')
  const nurses = staff.filter((member) => member.staff_type === 'nurse')

  const catalogFor = (kind: RequestKind): RequestCatalogItem[] => {
    if (kind === 'service') return catalogs?.services ?? []
    if (kind === 'lab') return catalogs?.lab_tests ?? []
    return catalogs?.radiology_studies ?? []
  }

  if (isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-2 text-sm text-ink-muted">
        <Loader2 className="h-5 w-5 animate-spin text-scarlet-700" />
        {t('common.loading')}
      </div>
    )
  }

  if (!encounter) {
    return (
      <div className="card">
        <EmptyState icon={Stethoscope} title={t('errors.notFound')} action={<Button onClick={() => navigate('/encounters')}>{t('common.back')}</Button>} />
      </div>
    )
  }

  const signed = encounter.is_signed
  const locked = signed || encounter.status === 'cancelled'
  const patient = encounter.patient
  const allergies = patient?.allergies?.filter((allergy) => allergy.status === 'active') ?? []
  const conditions = patient?.conditions ?? []
  const vitals = encounter.vital_signs ?? []
  const diagnoses = encounter.diagnoses ?? []
  const notes = encounter.clinical_notes ?? []
  const allVitals: Array<PatientVital | VitalSign> = patientVitals ?? vitals
  const serviceItems = (services ?? []).filter((item) => item.kind === 'service')
  const labItems = (services ?? []).filter((item) => item.kind === 'lab')
  const radiologyItems = (services ?? []).filter((item) => item.kind === 'radiology')

  const flagLabel = (flag: string) => {
    const labels: Record<string, { ar: string; en: string }> = {
      fever: { ar: 'حمى', en: 'Fever' },
      tachycardia: { ar: 'تسرع النبض', en: 'Tachycardia' },
      bradycardia: { ar: 'بطء النبض', en: 'Bradycardia' },
      high_systolic: { ar: 'ارتفاع الانقباضي', en: 'High systolic' },
      low_oxygen: { ar: 'انخفاض الأكسجين', en: 'Low oxygen' },
    }
    return locale === 'ar' ? labels[flag]?.ar ?? flag : labels[flag]?.en ?? flag
  }

  const examinationFields: Array<{ key: ExaminationKey; label: string }> = [
    { key: 'general_appearance', label: t('encounters.examGeneral') },
    { key: 'skin', label: t('encounters.examSkin') },
    { key: 'head_neck', label: t('encounters.examHeadNeck') },
    { key: 'eyes', label: t('encounters.examEyes') },
    { key: 'ent', label: t('encounters.examEnt') },
    { key: 'chest', label: t('encounters.examChest') },
    { key: 'heart', label: t('encounters.examHeart') },
    { key: 'abdomen', label: t('encounters.examAbdomen') },
    { key: 'extremities', label: t('encounters.examExtremities') },
    { key: 'neurological', label: t('encounters.examNeurological') },
  ]

  const currentIllnessFields: Array<{ key: keyof NonNullable<EncounterHistoryData['current_illness']>; label: string }> = [
    { key: 'pain_location', label: t('encounters.painLocation') },
    { key: 'spread', label: t('encounters.spread') },
    { key: 'accompanying_symptoms', label: t('encounters.accompanyingSymptoms') },
    { key: 'repetition', label: t('encounters.repetition') },
    { key: 'aggravating_factors', label: t('encounters.aggravatingFactors') },
    { key: 'relieving_factors', label: t('encounters.relievingFactors') },
    { key: 'pain_extent', label: t('encounters.painExtent') },
  ]

  const surgicalFields: Array<{ key: keyof NonNullable<EncounterHistoryData['surgical_history']>; label: string }> = [
    { key: 'chronic_diseases', label: t('encounters.chronicDiseases') },
    { key: 'previous_surgeries', label: t('encounters.previousSurgeries') },
    { key: 'previous_hospitalization', label: t('encounters.previousHospitalization') },
    { key: 'vaccinations', label: t('encounters.vaccinations') },
  ]

  const callTicket = queueBoard?.tickets
    ? (queueBoard.tickets.find((ticket) => ticket.status === 'called' || ticket.status === 'in_progress') ?? queueBoard.tickets.find((ticket) => ticket.status === 'waiting')) ?? null
    : null

  const draftFor = (item: EncounterServiceItem) =>
    assignDrafts[item.id] ?? {
      doctor_id: item.doctor_id ? String(item.doctor_id) : '',
      nurse_ids: (item.nurse_ids ?? []).map(String),
    }

  const setDraft = (item: EncounterServiceItem, patch: Partial<{ doctor_id: string; nurse_ids: string[] }>) => {
    setAssignDrafts((current) => ({
      ...current,
      [item.id]: { ...draftFor(item), ...patch },
    }))
  }

  const serviceCards = (items: EncounterServiceItem[], emptyText: string) => {
    if (!items.length) {
      return <p className="px-5 py-6 text-center text-xs text-ink-subtle">{emptyText}</p>
    }

    return (
      <div className="space-y-2 p-4">
        {items.map((item) => {
          const draft = draftFor(item)
          const assignMode = assignOpen[item.id] ?? null
          return (
            <div key={item.id} className="rounded-xl border border-line bg-surface p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <Badge tone={item.kind === 'service' ? 'scarlet' : item.kind === 'lab' ? 'warning' : 'info'}>
                    {t(`encounters.requestKind.${item.kind}`)}
                  </Badge>
                  <p className="truncate text-sm font-semibold text-ink">
                    {locale === 'ar' ? item.name_ar : item.name_en || item.name_ar}
                  </p>
                </div>
                <div className="flex items-center gap-2 text-[11px] text-ink-muted">
                  {item.quantity && item.quantity > 1 ? <Badge tone="neutral">×{item.quantity}</Badge> : null}
                  <span>{item.price}</span>
                  <Badge tone={item.is_paid ? 'success' : 'neutral'}>{item.is_paid ? t('clinic.paid') : t('clinic.unpaid')}</Badge>
                  {!locked && item.requested_by === user?.id && Number(item.paid_amount ?? 0) <= 0.009 ? (
                    <button
                      type="button"
                      title={t('encounters.deleteRequest')}
                      aria-label={t('encounters.deleteRequest')}
                      onClick={() => setDeleteTarget(item)}
                      className="rounded-lg p-1 text-ink-subtle transition hover:bg-danger-50 hover:text-danger-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-ink-muted">
                <span className="inline-flex items-center gap-1">
                  {t('encounters.doctor')}: <span className="font-semibold text-ink">{item.doctor_name ?? '—'}</span>
                  <button
                    type="button"
                    title={t('encounters.assignDoctor')}
                    aria-label={t('encounters.assignDoctor')}
                    onClick={() => setAssignOpen((c) => ({ ...c, [item.id]: c[item.id] === 'doctor' ? null : 'doctor' }))}
                    className={cn(
                      'rounded-md p-1 transition',
                      assignMode === 'doctor' ? 'bg-scarlet-100 text-scarlet-700' : 'text-ink-subtle hover:bg-scarlet-50 hover:text-scarlet-700',
                    )}
                  >
                    <Stethoscope className="h-3.5 w-3.5" />
                  </button>
                </span>
                <span className="inline-flex items-center gap-1">
                  {t('encounters.selectNurses')}: <span className="font-semibold text-ink">{item.nurse_names?.length ? item.nurse_names.join(' · ') : '—'}</span>
                  <button
                    type="button"
                    title={t('encounters.assignNurse')}
                    aria-label={t('encounters.assignNurse')}
                    onClick={() => setAssignOpen((c) => ({ ...c, [item.id]: c[item.id] === 'nurse' ? null : 'nurse' }))}
                    className={cn(
                      'rounded-md p-1 transition',
                      assignMode === 'nurse' ? 'bg-scarlet-100 text-scarlet-700' : 'text-ink-subtle hover:bg-scarlet-50 hover:text-scarlet-700',
                    )}
                  >
                    <Users className="h-3.5 w-3.5" />
                  </button>
                </span>
              </div>
              {assignMode ? (
                <div className="mt-2.5 flex flex-col gap-2 border-t border-line pt-2.5 sm:flex-row sm:items-end">
                  {assignMode === 'doctor' ? (
                    <Field label={t('encounters.assignedDoctor')} className="flex-1">
                      <Select value={draft.doctor_id} onChange={(event) => setDraft(item, { doctor_id: event.target.value })}>
                        <option value="">{t('clinic.selectDoctor')}</option>
                        {doctors.map((doctor) => (
                          <option key={doctor.id} value={doctor.id}>
                            {doctor.name}{doctor.department ? ` — ${nameOf(doctor.department, locale)}` : ''}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  ) : (
                    <Field label={t('encounters.assignedNurses')} className="flex-1">
                      <select
                        multiple
                        value={draft.nurse_ids}
                        onChange={(event) => setDraft(item, { nurse_ids: Array.from(event.target.selectedOptions, (option) => option.value) })}
                        className="min-h-[2.5rem] w-full rounded-xl border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-scarlet-500 focus:outline-none focus:ring-2 focus:ring-scarlet-500/20"
                      >
                        {nurses.map((nurse) => (
                          <option key={nurse.id} value={nurse.id}>
                            {nurse.name}{nurse.department ? ` — ${nameOf(nurse.department, locale)}` : ''}
                          </option>
                        ))}
                      </select>
                    </Field>
                  )}
                  <Button
                    size="sm"
                    loading={assignMutation.isPending && assignMutation.variables?.id === item.id}
                    onClick={() => assignMutation.mutate(item)}
                  >
                    {t('common.save')}
                  </Button>
                </div>
              ) : null}
            </div>
          )
        })}
      </div>
    )
  }

  const latestVital = allVitals[0]
  const previousVital = allVitals[1]
  const vitalChangeMetrics: Array<{ key: keyof VitalSign; label: string; suffix?: string }> = [
    { key: 'systolic_bp', label: t('encounters.systolic') },
    { key: 'diastolic_bp', label: t('encounters.diastolic') },
    { key: 'heart_rate', label: t('encounters.heartRate') },
    { key: 'respiratory_rate', label: t('encounters.respiratoryRate') },
    { key: 'oxygen_saturation', label: t('encounters.oxygenSaturation') },
    { key: 'temperature_c', label: t('encounters.temperature') },
    { key: 'weight_kg', label: t('encounters.weight') },
    { key: 'height_cm', label: t('encounters.height') },
    { key: 'pain_score', label: t('encounters.painScore') },
  ]

  const vitalMetricValue = (record: PatientVital | VitalSign, key: keyof VitalSign) => {
    const value = record[key]
    return value === null || value === undefined || value === '' ? null : Number(value)
  }

  return (
    <div>
      <PageHeader
        eyebrow={encounter.encounter_number}
        title={patient ? patientDisplayName(patient, locale) : t('encounters.title')}
        subtitle={`${patient?.mrn ?? ''}${patient?.age !== null && patient?.age !== undefined ? ` · ${patient.age} ${t('common.years')}` : ''} · ${formatDateTime(encounter.started_at, locale)}`}
        actions={
          <>
            <Button variant="ghost" size="sm" onClick={() => navigate('/encounters')}>
              <ArrowBack className="h-4 w-4" />
              {t('common.back')}
            </Button>
            <Button variant="outline" size="sm" loading={medicalFileMutation.isPending} onClick={() => medicalFileMutation.mutate()}>
              <FileDown className="h-4 w-4" />
              {t('encounters.medicalFile')}
            </Button>
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              <Printer className="h-4 w-4" />
              {t('common.print')}
            </Button>
            {!signed && canSign ? (
              <Button size="sm" onClick={() => setSignOpen(true)}>
                <CheckCircle2 className="h-4 w-4" />
                {t('encounters.signButton')}
              </Button>
            ) : null}
          </>
        }
      />

      {signed ? (
        <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-success-100 bg-success-50 px-4 py-3">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-success-700" />
          <div>
            <p className="text-sm font-bold text-success-700">{t('encounters.signedImmutable')}</p>
            <p className="mt-0.5 text-xs text-success-700/80">
              {t('encounters.lockedBanner', {
                date: formatDateTime(encounter.signed_at, locale),
                name: encounter.signed_by ?? '—',
              })}
            </p>
          </div>
        </div>
      ) : null}

      <div className="mb-5 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={signed ? 'signed' : encounter.status} />
          <Badge tone="neutral">{encounter.type}</Badge>
          <Badge tone="scarlet">{encounter.encounter_number}</Badge>
          {encounter.department ? <Badge tone="info">{nameOf(encounter.department, locale)}</Badge> : null}
          {encounter.doctor ? <Badge tone="neutral">{encounter.doctor.name}</Badge> : null}
        </div>
        <Tabs
          centered
          size="lg"
          value={tab}
          onChange={setTab}
          items={[
            { id: 'patient', label: t('encounters.tabPatientVisits'), icon: <User className="h-6 w-6" /> },
            { id: 'history', label: t('encounters.tabHistory'), icon: <HistoryIcon className="h-6 w-6" /> },
            { id: 'vitals', label: t('encounters.vitalSigns'), icon: <Activity className="h-6 w-6" /> },
            { id: 'clinical', label: t('encounters.tabClinicalExam'), icon: <Stethoscope className="h-6 w-6" /> },
            { id: 'diagnoses', label: t('encounters.diagnoses'), icon: <FileText className="h-6 w-6" /> },
            { id: 'lab', label: t('encounters.tabLab'), icon: <FlaskConical className="h-6 w-6" /> },
            { id: 'services', label: t('encounters.tabServices'), icon: <Receipt className="h-6 w-6" /> },
            { id: 'radiology', label: t('encounters.tabRadiology'), icon: <ScanLine className="h-6 w-6" /> },
            { id: 'treatments', label: t('encounters.tabTreatments'), icon: <Pill className="h-6 w-6" /> },
            { id: 'appointments', label: t('encounters.tabAppointments'), icon: <CalendarDays className="h-6 w-6" /> },
            { id: 'notes', label: t('encounters.notes'), icon: <ClipboardList className="h-6 w-6" /> },
          ]}
        />
      </div>

      {tab === 'patient' ? (
        <div className="grid gap-4 xl:grid-cols-3">
          <div className="card">
            <div className="flex items-center gap-2 border-b border-line px-5 py-4">
              <User className="h-4 w-4 text-scarlet-700" />
              <h2 className="text-sm font-bold text-ink">{t('encounters.tabPatient')}</h2>
            </div>
            <div className="space-y-3 p-4">
              <Link
                to={`/patients/${patient?.id}`}
                className="flex items-center gap-3 rounded-xl border border-line bg-surface-muted/50 p-3 transition hover:border-scarlet-200"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-scarlet-800 text-sm font-bold text-white">
                  {patientDisplayName(patient, locale).charAt(0)}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-ink">{patientDisplayName(patient, locale)}</p>
                  <p className="text-[11px] text-ink-muted">{patient?.mrn}</p>
                </div>
              </Link>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg bg-surface-muted/60 px-2.5 py-2">
                  <p className="text-[10px] font-semibold text-ink-subtle">{locale === 'ar' ? 'النوع' : 'Gender'}</p>
                  <p className="mt-0.5 text-xs font-bold text-ink">
                    {patient?.gender === 'female' ? (locale === 'ar' ? 'أنثى' : 'Female') : patient?.gender === 'male' ? (locale === 'ar' ? 'ذكر' : 'Male') : (locale === 'ar' ? 'أخرى' : 'Other')}
                  </p>
                </div>
                <div className="rounded-lg bg-surface-muted/60 px-2.5 py-2">
                  <p className="text-[10px] font-semibold text-ink-subtle">{locale === 'ar' ? 'العمر' : 'Age'}</p>
                  <p className="mt-0.5 text-xs font-bold text-ink">{patient?.age ?? '—'}</p>
                </div>
                <div className="rounded-lg bg-surface-muted/60 px-2.5 py-2">
                  <p className="text-[10px] font-semibold text-ink-subtle">{locale === 'ar' ? 'فصيلة الدم' : 'Blood type'}</p>
                  {canUpdatePatient && patient?.id ? (
                    <Select
                      value={patient.blood_type ?? ''}
                      onChange={(event) => bloodTypeMutation.mutate(event.target.value)}
                      disabled={bloodTypeMutation.isPending}
                      className="mt-1 h-8 text-xs"
                      aria-label={t('patients.bloodType')}
                    >
                      <option value="">—</option>
                      {bloodTypes.map((type) => <option key={type} value={type}>{type}</option>)}
                    </Select>
                  ) : (
                    <p className="mt-0.5 text-xs font-bold text-ink">{patient?.blood_type ?? '—'}</p>
                  )}
                </div>
                <div className="rounded-lg bg-surface-muted/60 px-2.5 py-2">
                  <p className="text-[10px] font-semibold text-ink-subtle">{locale === 'ar' ? 'الهاتف' : 'Phone'}</p>
                  <p className="mt-0.5 text-xs font-bold text-ink" dir="ltr">{patient?.phone ?? '—'}</p>
                </div>
              </div>
              <div className="space-y-1 text-xs">
                <p className="text-ink-muted">{locale === 'ar' ? 'العنوان' : 'Address'}: <span className="font-semibold text-ink">{patient?.address ?? '—'}</span></p>
                <p className="text-ink-muted">{locale === 'ar' ? 'التأمين' : 'Insurance'}: <span className="font-semibold text-ink">{encounter.insurance?.provider ?? '—'}</span></p>
              </div>
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-[11px] font-bold text-ink-muted">
                    <AlertTriangle className="h-3.5 w-3.5 text-danger-600" />
                    {t('encounters.allergies')}
                  </p>
                  {canUpdatePatient && patient?.id ? (
                    <button
                      type="button"
                      onClick={() => openAllergyEditor()}
                      className="inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-[10px] font-bold text-scarlet-700 transition hover:bg-scarlet-50"
                    >
                      <Plus className="h-3 w-3" />
                      {t('patients.addAllergy')}
                    </button>
                  ) : null}
                </div>
                {allergies.length ? (
                  <div className="flex flex-wrap gap-1.5">
                    {allergies.map((allergy) => (
                      canUpdatePatient ? (
                        <button
                          key={allergy.id}
                          type="button"
                          onClick={() => openAllergyEditor(allergy)}
                          title={t('common.edit')}
                          className="inline-flex items-center gap-1 rounded-full bg-danger-50 px-2.5 py-1 text-[11px] font-semibold text-danger-700 ring-1 ring-inset ring-danger-100 transition hover:bg-danger-100"
                        >
                          {allergy.allergen}
                          <Pencil className="h-2.5 w-2.5 opacity-60" />
                        </button>
                      ) : (
                        <Badge key={allergy.id} tone="danger">{allergy.allergen}</Badge>
                      )
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-ink-subtle">{locale === 'ar' ? 'لا توجد حساسية مسجلة' : 'No allergies recorded'}</p>
                )}
              </div>
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-[11px] font-bold text-ink-muted">
                    <HeartPulse className="h-3.5 w-3.5 text-scarlet-700" />
                    {t('encounters.conditions')}
                  </p>
                  {canUpdatePatient && patient?.id ? (
                    <button
                      type="button"
                      onClick={() => openConditionEditor()}
                      className="inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-[10px] font-bold text-scarlet-700 transition hover:bg-scarlet-50"
                    >
                      <Plus className="h-3 w-3" />
                      {t('patients.addCondition')}
                    </button>
                  ) : null}
                </div>
                {conditions.length ? (
                  <div className="flex flex-wrap gap-1.5">
                    {conditions.map((condition) => {
                      const label = locale === 'ar' ? condition.name_ar : condition.name_en || condition.name_ar
                      return canUpdatePatient ? (
                        <button
                          key={condition.id}
                          type="button"
                          onClick={() => openConditionEditor(condition)}
                          title={t('common.edit')}
                          className="inline-flex items-center gap-1 rounded-full bg-scarlet-50 px-2.5 py-1 text-[11px] font-semibold text-scarlet-800 ring-1 ring-inset ring-scarlet-100 transition hover:bg-scarlet-100"
                        >
                          {label}
                          <Pencil className="h-2.5 w-2.5 opacity-60" />
                        </button>
                      ) : (
                        <Badge key={condition.id} tone="scarlet">{label}</Badge>
                      )
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-ink-subtle">{locale === 'ar' ? 'لا توجد أمراض مزمنة' : 'No chronic conditions'}</p>
                )}
              </div>
            </div>
          </div>

          <div className="space-y-4 xl:col-span-2">
            <div className="card">
              <div className="flex items-center gap-2 border-b border-line px-5 py-4">
                <FileText className="h-4 w-4 text-scarlet-700" />
                <h2 className="text-sm font-bold text-ink">{t('encounters.tabVisit')}</h2>
              </div>
              <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
                {[
                  { label: t('encounters.encounterNumber'), value: encounter.encounter_number },
                  { label: t('encounters.status'), value: encounter.is_signed ? t('encounters.signed') : encounter.status },
                  { label: t('encounters.type'), value: encounter.type },
                  { label: t('encounters.department'), value: encounter.department ? nameOf(encounter.department, locale) : '—' },
                  { label: t('encounters.doctor'), value: encounter.doctor?.name ?? '—' },
                  { label: t('encounters.branch'), value: encounter.branch ? nameOf(encounter.branch, locale) : '—' },
                  { label: t('encounters.startedAt'), value: formatDateTime(encounter.started_at, locale) },
                  { label: t('encounters.signedAt'), value: encounter.signed_at ? formatDateTime(encounter.signed_at, locale) : '—' },
                ].map((tile) => (
                  <div key={tile.label} className="rounded-xl border border-line bg-surface-muted/50 p-3">
                    <p className="text-[10px] font-semibold text-ink-subtle">{tile.label}</p>
                    <p className="mt-0.5 text-sm font-bold text-ink">{tile.value}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="card">
              <div className="flex items-center gap-2 border-b border-line px-5 py-4">
                <ClipboardList className="h-4 w-4 text-scarlet-700" />
                <h2 className="text-sm font-bold text-ink">{t('encounters.tabPrevious')}</h2>
              </div>
              {previousEncounters && previousEncounters.filter((item) => item.id !== encounterId).length ? (
                <div className="divide-y divide-line">
                  {previousEncounters.filter((item) => item.id !== encounterId).map((item) => (
                    <Link
                      key={item.id}
                      to={`/encounters/${item.id}`}
                      className="flex items-center justify-between gap-3 px-5 py-3.5 transition hover:bg-surface-muted/40"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-ink">{item.encounter_number}</p>
                        <p className="text-[11px] text-ink-muted">{item.department ? nameOf(item.department, locale) : '—'} · {item.doctor?.name ?? '—'}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge tone={item.is_signed ? 'success' : 'neutral'}>{item.is_signed ? t('encounters.signed') : item.status}</Badge>
                        <span className="text-[11px] text-ink-muted">{formatDateTime(item.started_at, locale)}</span>
                      </div>
                    </Link>
                  ))}
                </div>
              ) : (
                <EmptyState icon={ClipboardList} title={t('encounters.noEncounters')} className="py-8" />
              )}
            </div>
          </div>
        </div>
      ) : null}

      {tab === 'history' ? (
        <div className="card">
          <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-4">
            <div className="flex items-center gap-2">
              <HistoryIcon className="h-4 w-4 text-scarlet-700" />
              <h2 className="text-sm font-bold text-ink">{t('encounters.historyTitle')}</h2>
            </div>
            {!locked && canUpdate ? (
              <Button size="sm" loading={historyMutation.isPending} onClick={() => historyMutation.mutate()}>
                <Save className="h-3.5 w-3.5" />
                {t('encounters.saveHistory')}
              </Button>
            ) : null}
          </div>
          <div className="space-y-6 p-5">
            <section>
              <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-ink-subtle">{t('encounters.historySectionCurrent')}</h3>
              <Field label={t('encounters.currentComplaint')}>
                {locked ? (
                  <div className="min-h-[2.75rem] whitespace-pre-wrap rounded-xl border border-line bg-surface-muted/60 px-3.5 py-2.5 text-sm text-ink">{history.current_complaint || '—'}</div>
                ) : (
                  <Textarea rows={2} value={history.current_complaint ?? ''} disabled={!canUpdate} onChange={(event) => setHistory({ ...history, current_complaint: event.target.value })} />
                )}
              </Field>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {currentIllnessFields.map((field) => (
                  <Field key={field.key} label={field.label}>
                    {locked ? (
                      <div className="min-h-[2.5rem] rounded-xl border border-line bg-surface-muted/60 px-3 py-2 text-sm text-ink">{history.current_illness[field.key] || '—'}</div>
                    ) : (
                      <Input
                        value={history.current_illness[field.key] ?? ''}
                        disabled={!canUpdate}
                        onChange={(event) => setHistory({
                          ...history,
                          current_illness: { ...history.current_illness, [field.key]: event.target.value },
                        })}
                      />
                    )}
                  </Field>
                ))}
              </div>
            </section>

            <section>
              <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-ink-subtle">{t('encounters.historySectionPrevious')}</h3>
              <Field label={t('encounters.previousIllness')}>
                {locked ? (
                  <div className="min-h-[2.75rem] whitespace-pre-wrap rounded-xl border border-line bg-surface-muted/60 px-3.5 py-2.5 text-sm text-ink">{history.previous_illness || '—'}</div>
                ) : (
                  <Textarea rows={2} value={history.previous_illness ?? ''} disabled={!canUpdate} onChange={(event) => setHistory({ ...history, previous_illness: event.target.value })} />
                )}
              </Field>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {surgicalFields.map((field) => (
                  <Field key={field.key} label={field.label}>
                    {locked ? (
                      <div className="min-h-[4.5rem] whitespace-pre-wrap rounded-xl border border-line bg-surface-muted/60 px-3.5 py-2.5 text-sm leading-relaxed text-ink">{history.surgical_history[field.key] || '—'}</div>
                    ) : (
                      <Textarea
                        rows={3}
                        value={history.surgical_history[field.key] ?? ''}
                        disabled={!canUpdate}
                        onChange={(event) => setHistory({
                          ...history,
                          surgical_history: { ...history.surgical_history, [field.key]: event.target.value },
                        })}
                      />
                    )}
                  </Field>
                ))}
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Field label={t('encounters.drugHistory')}>
                  {locked ? (
                    <div className="min-h-[4.5rem] whitespace-pre-wrap rounded-xl border border-line bg-surface-muted/60 px-3.5 py-2.5 text-sm leading-relaxed text-ink">{history.drug_history || '—'}</div>
                  ) : (
                    <Textarea rows={3} value={history.drug_history ?? ''} disabled={!canUpdate} onChange={(event) => setHistory({ ...history, drug_history: event.target.value })} />
                  )}
                </Field>
                <Field label={t('encounters.historyAllergies')}>
                  {locked ? (
                    <div className="min-h-[4.5rem] whitespace-pre-wrap rounded-xl border border-line bg-surface-muted/60 px-3.5 py-2.5 text-sm leading-relaxed text-ink">{history.allergies || '—'}</div>
                  ) : (
                    <Textarea rows={3} value={history.allergies ?? ''} disabled={!canUpdate} onChange={(event) => setHistory({ ...history, allergies: event.target.value })} />
                  )}
                </Field>
              </div>
            </section>

            <section>
              <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-ink-subtle">{t('encounters.historySectionFamily')}</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t('encounters.familyHistory')}>
                  {locked ? (
                    <div className="min-h-[2.75rem] whitespace-pre-wrap rounded-xl border border-line bg-surface-muted/60 px-3.5 py-2.5 text-sm text-ink">{history.family_history || '—'}</div>
                  ) : (
                    <Textarea rows={2} value={history.family_history ?? ''} disabled={!canUpdate} onChange={(event) => setHistory({ ...history, family_history: event.target.value })} />
                  )}
                </Field>
                <Field label={t('encounters.socialHistory')}>
                  {locked ? (
                    <div className="min-h-[2.75rem] whitespace-pre-wrap rounded-xl border border-line bg-surface-muted/60 px-3.5 py-2.5 text-sm text-ink">{history.social_history || '—'}</div>
                  ) : (
                    <Textarea rows={2} value={history.social_history ?? ''} disabled={!canUpdate} onChange={(event) => setHistory({ ...history, social_history: event.target.value })} />
                  )}
                </Field>
              </div>
            </section>
          </div>
        </div>
      ) : null}

      {tab === 'clinical' ? (
        <div className="card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
            <div className="flex items-center gap-2">
              <Stethoscope className="h-4 w-4 text-scarlet-700" />
              <div>
                <h2 className="text-sm font-bold text-ink">{t('encounters.examinationTitle')}</h2>
                <p className="mt-0.5 text-[11px] text-ink-muted">{t('encounters.examinationHint')}</p>
              </div>
            </div>
            {!locked && canUpdate ? (
              <Button size="sm" loading={examinationMutation.isPending} onClick={() => examinationMutation.mutate()}>
                <Save className="h-3.5 w-3.5" />
                {t('encounters.saveExamination')}
              </Button>
            ) : null}
          </div>

          <div className="space-y-5 p-5">
            <section>
              <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-ink-subtle">{t('encounters.examSectionGeneral')}</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                {examinationFields.slice(0, 2).map((field) => (
                  <Field key={field.key} label={field.label}>
                    {locked ? (
                      <div className="min-h-[4.5rem] whitespace-pre-wrap rounded-xl border border-line bg-surface-muted/60 px-3.5 py-2.5 text-sm leading-relaxed text-ink">
                        {examination[field.key] || '—'}
                      </div>
                    ) : (
                      <Textarea
                        rows={3}
                        value={examination[field.key]}
                        disabled={!canUpdate}
                        onChange={(event) => setExamination({ ...examination, [field.key]: event.target.value })}
                      />
                    )}
                  </Field>
                ))}
              </div>
            </section>

            <section>
              <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-ink-subtle">{t('encounters.examSectionSystems')}</h3>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {examinationFields.slice(2).map((field) => (
                  <Field key={field.key} label={field.label}>
                    {locked ? (
                      <div className="min-h-[4.5rem] whitespace-pre-wrap rounded-xl border border-line bg-surface-muted/60 px-3.5 py-2.5 text-sm leading-relaxed text-ink">
                        {examination[field.key] || '—'}
                      </div>
                    ) : (
                      <Textarea
                        rows={3}
                        value={examination[field.key]}
                        disabled={!canUpdate}
                        onChange={(event) => setExamination({ ...examination, [field.key]: event.target.value })}
                      />
                    )}
                  </Field>
                ))}
              </div>
            </section>

            <Field label={t('encounters.examNotes')}>
              {locked ? (
                <div className="min-h-[4.5rem] whitespace-pre-wrap rounded-xl border border-line bg-surface-muted/60 px-3.5 py-2.5 text-sm leading-relaxed text-ink">
                  {examination.notes || '—'}
                </div>
              ) : (
                <Textarea
                  rows={3}
                  value={examination.notes}
                  disabled={!canUpdate}
                  onChange={(event) => setExamination({ ...examination, notes: event.target.value })}
                />
              )}
            </Field>
          </div>
        </div>
      ) : null}

      {tab === 'vitals' ? (
        <div className="space-y-4">
          <div className="card">
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-scarlet-700" />
                <div>
                  <h2 className="text-sm font-bold text-ink">{t('encounters.vitalSigns')}</h2>
                  <p className="text-[11px] text-ink-muted">{t('encounters.vitalsAcrossVisits')}</p>
                </div>
              </div>
              {!locked && canAddVitals ? (
                <Button size="sm" variant="secondary" onClick={() => setVitalsOpen(true)}>
                  <Plus className="h-3.5 w-3.5" />
                  {t('encounters.addVitals')}
                </Button>
              ) : null}
            </div>

            {allVitals.length ? (
              <div className="divide-y divide-line">
                {allVitals.map((record) => {
                  const flags = record.flags ?? vitalFlags(record)
                  const metrics = [
                    { label: t('encounters.bloodPressure'), value: record.systolic_bp && record.diastolic_bp ? `${record.systolic_bp}/${record.diastolic_bp}` : '—' },
                    { label: t('encounters.heartRate'), value: record.heart_rate },
                    { label: t('encounters.respiratoryRate'), value: record.respiratory_rate },
                    { label: t('encounters.oxygenSaturation'), value: record.oxygen_saturation },
                    { label: t('encounters.temperature'), value: record.temperature_c },
                    { label: t('encounters.height'), value: record.height_cm },
                    { label: t('encounters.weight'), value: record.weight_kg },
                    { label: t('encounters.bmi'), value: record.bmi },
                    { label: t('encounters.painScore'), value: record.pain_score },
                    { label: t('encounters.allergy'), value: allergies.length ? allergies.map((allergy) => allergy.allergen).join(' · ') : '—' },
                  ]
                  return (
                    <div key={`${record.id}-${record.encounter_id ?? 'x'}`} className="px-5 py-4">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-xs font-bold text-ink">{formatDateTime(record.recorded_at, locale)}</p>
                          {'encounter_number' in record && record.encounter_number ? (
                            <Badge tone="neutral">{record.encounter_number}</Badge>
                          ) : null}
                          {flags.map((flag) => (
                            <Badge key={flag} tone="warning" dot>{flagLabel(flag)}</Badge>
                          ))}
                        </div>
                        <p className="text-[10px] text-ink-subtle">
                          {t('encounters.recordedBy')}: <span className="font-semibold text-ink">{record.recorded_by ?? '—'}</span>
                        </p>
                      </div>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                        {metrics.map((metric) => (
                          <div key={metric.label} className="rounded-xl border border-line bg-surface-muted/50 px-3 py-2">
                            <p className="text-[9px] font-semibold text-ink-subtle">{metric.label}</p>
                            <p className="mt-0.5 text-sm font-bold text-ink">{metric.value ?? '—'}</p>
                          </div>
                        ))}
                      </div>
                      {record.notes ? <p className="mt-2 text-xs text-ink-muted">{record.notes}</p> : null}
                    </div>
                  )
                })}
              </div>
            ) : (
              <EmptyState icon={Activity} title={t('encounters.noVitals')} description={t('encounters.noVitalsHint')} />
            )}

            <div className="border-t border-line bg-surface-muted/30 px-5 py-4">
              <p className="mb-2 text-[11px] font-bold text-ink-muted">{t('encounters.changeSinceLast')}</p>
              {latestVital && previousVital ? (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                  {vitalChangeMetrics.map((metric) => {
                    const latest = vitalMetricValue(latestVital, metric.key)
                    const previous = vitalMetricValue(previousVital, metric.key)
                    const delta = latest !== null && previous !== null ? latest - previous : null
                    const TrendIcon = delta === null ? Minus : delta > 0 ? ArrowUp : delta < 0 ? ArrowDown : Minus
                    return (
                      <div key={metric.key} className="rounded-xl border border-line bg-surface px-3 py-2">
                        <p className="text-[10px] font-semibold text-ink-subtle">{metric.label}</p>
                        <p className="mt-0.5 flex items-center gap-1 text-sm font-bold text-ink">
                          {latest ?? '—'}
                          {delta !== null && delta !== 0 ? (
                            <span className={`inline-flex items-center gap-0.5 text-[10px] font-semibold ${delta > 0 ? 'text-warning-700' : 'text-info-700'}`}>
                              <TrendIcon className="h-3 w-3" />
                              {Math.abs(delta).toFixed(1)}
                            </span>
                          ) : null}
                        </p>
                        <p className="text-[10px] text-ink-subtle">{t('encounters.latestReading')} · {t('encounters.stable')}</p>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <p className="text-xs text-ink-subtle">{t('encounters.noPreviousReading')}</p>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {tab === 'diagnoses' ? (
        <div className="card">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 className="text-sm font-bold text-ink">{t('encounters.diagnoses')}</h2>
            {!locked && canAddDiagnosis ? (
              <Button size="sm" variant="secondary" onClick={() => setDiagnosisOpen(true)}>
                <Plus className="h-3.5 w-3.5" />
                {t('encounters.addDiagnosis')}
              </Button>
            ) : null}
          </div>
          {diagnoses.length ? (
            <div className="divide-y divide-line">
              {diagnoses.map((diagnosis) => (
                <div key={diagnosis.id} className="flex items-start gap-3 px-5 py-3.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-scarlet-50 text-scarlet-700">
                    <FileText className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-ink">
                      {locale === 'ar' ? diagnosis.name_ar : diagnosis.name_en || diagnosis.name_ar}
                    </p>
                    <p className="mt-0.5 text-[11px] text-ink-muted">
                      {diagnosis.icd10_code ?? '—'}
                      {diagnosis.diagnosed_by ? ` · ${diagnosis.diagnosed_by}` : ''}
                      {diagnosis.created_at ? ` · ${formatDate(diagnosis.created_at, locale)}` : ''}
                    </p>
                    {diagnosis.notes ? <p className="mt-1 text-xs text-ink-subtle">{diagnosis.notes}</p> : null}
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <Badge tone={diagnosis.type === 'primary' ? 'scarlet' : 'neutral'}>{t(`encounters.${diagnosis.type}`)}</Badge>
                    <Badge tone={diagnosis.certainty === 'confirmed' ? 'success' : diagnosis.certainty === 'rule_out' ? 'neutral' : 'warning'}>
                      {t(`encounters.${diagnosis.certainty === 'rule_out' ? 'ruleOut' : diagnosis.certainty}`)}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState icon={FileText} title={t('encounters.noDiagnoses')} />
          )}
        </div>
      ) : null}

      {tab === 'lab' ? (
        <div className="space-y-4">
          <div className="card">
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <div className="flex items-center gap-2">
                <FlaskConical className="h-4 w-4 text-scarlet-700" />
                <h2 className="text-sm font-bold text-ink">{t('encounters.requestedServices')}</h2>
              </div>
              {!locked && canUpdate ? (
                <Button size="sm" variant="secondary" onClick={() => openRequest('lab')}>
                  <Plus className="h-3.5 w-3.5" />
                  {t('encounters.requestLab')}
                </Button>
              ) : null}
            </div>
            {serviceCards(labItems, t('encounters.noRequestedItems'))}
          </div>

          <div className="card">
            <div className="flex items-center gap-2 border-b border-line px-5 py-4">
              <FlaskConical className="h-4 w-4 text-scarlet-700" />
              <h2 className="text-sm font-bold text-ink">{t('encounters.tabLab')}</h2>
            </div>
            {labOrders && labOrders.length ? (
              <div className="divide-y divide-line">
                {labOrders.map((order) => (
                  <div key={order.id} className="px-5 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-bold text-ink">{order.order_number}</p>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            const settingsMap = Object.fromEntries(
                              ((meta?.settings ?? []) as Array<{ key: string; value: unknown }>).map((s) => [s.key, typeof s.value === 'string' ? s.value : '']),
                            )
                            const ok = printLabOrderReport(order, { patient, settings: settingsMap, locale })
                            if (!ok) toast.error(t('encounters.noPrintableLabResult'))
                          }}
                        >
                          <Eye className="h-3.5 w-3.5" />
                          {t('encounters.fullResult')}
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setLabHistoryOpen(true)}>
                          <HistoryIcon className="h-3.5 w-3.5" />
                          {t('encounters.previousResults')}
                        </Button>
                        <Badge tone={order.status === 'completed' ? 'success' : order.status === 'cancelled' ? 'neutral' : 'warning'}>{order.status}</Badge>
                      </div>
                    </div>
                    <p className="mt-0.5 text-[11px] text-ink-muted">{order.doctor?.name ?? '—'} · {order.ordered_at ? formatDateTime(order.ordered_at, locale) : ''}</p>
                    {order.items?.length ? (
                      <div className="mt-2 overflow-hidden rounded-xl border border-line">
                        <table className="w-full text-xs">
                          <thead className="bg-surface-muted text-[10px] text-ink-subtle">
                            <tr>
                              <th className="px-3 py-2 text-start font-semibold">{t('encounters.tabLab')}</th>
                              <th className="px-3 py-2 text-start font-semibold">{t('encounters.labResult')}</th>
                              <th className="px-3 py-2 text-start font-semibold">{t('encounters.status')}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-line">
                            {order.items.map((item) => (
                              <tr key={item.id}>
                                <td className="px-3 py-2 font-semibold text-ink">{locale === 'ar' ? item.test?.name_ar : item.test?.name_en || item.test?.name_ar}</td>
                                <td className="px-3 py-2 text-ink-muted">
                                  {item.result_value ?? '—'} {item.result_unit ?? item.test?.unit ?? ''}
                                  {item.flag ? <Badge tone="warning" className="ms-1">{item.flag}</Badge> : null}
                                </td>
                                <td className="px-3 py-2 text-ink-muted">{item.status}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p className="mt-2 text-xs text-ink-subtle">{t('encounters.noLabResults')}</p>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState icon={FlaskConical} title={t('encounters.noLabOrders')} />
            )}
          </div>
        </div>
      ) : null}

      {tab === 'services' ? (
        <div className="card">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <div className="flex items-center gap-2">
              <Receipt className="h-4 w-4 text-scarlet-700" />
              <h2 className="text-sm font-bold text-ink">{t('encounters.tabServices')}</h2>
            </div>
            {!locked && canUpdate ? (
              <Button size="sm" variant="secondary" onClick={() => openRequest('service')}>
                <Plus className="h-3.5 w-3.5" />
                {t('encounters.addService')}
              </Button>
            ) : null}
          </div>
          {serviceCards(serviceItems, t('encounters.noRequestedItems'))}
        </div>
      ) : null}

      {tab === 'radiology' ? (
        <div className="space-y-4">
          <div className="card">
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <div className="flex items-center gap-2">
                <ScanLine className="h-4 w-4 text-scarlet-700" />
                <h2 className="text-sm font-bold text-ink">{t('encounters.requestedServices')}</h2>
              </div>
              {!locked && canUpdate ? (
                <Button size="sm" variant="secondary" onClick={() => openRequest('radiology')}>
                  <Plus className="h-3.5 w-3.5" />
                  {t('encounters.requestRadiology')}
                </Button>
              ) : null}
            </div>
            {serviceCards(radiologyItems, t('encounters.noRequestedItems'))}
          </div>

          <div className="card">
            <div className="flex items-center gap-2 border-b border-line px-5 py-4">
              <ScanLine className="h-4 w-4 text-scarlet-700" />
              <h2 className="text-sm font-bold text-ink">{t('encounters.tabRadiology')}</h2>
            </div>
            {radiologyOrders && radiologyOrders.length ? (
              <div className="divide-y divide-line">
                {radiologyOrders.map((order) => (
                  <div key={order.id} className="px-5 py-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-bold text-ink">{order.order_number}</p>
                      <Badge tone={order.status === 'completed' ? 'success' : order.status === 'result_received' ? 'warning' : 'neutral'}>{order.status}</Badge>
                    </div>
                    <p className="mt-0.5 text-[11px] text-ink-muted">
                      {order.study_description || order.study?.name_ar || '—'} · {order.doctor?.name ?? '—'} · {order.ordered_at ? formatDateTime(order.ordered_at, locale) : ''}
                    </p>
                    {order.report ? (
                      <div className="mt-2 rounded-xl border border-line bg-surface-muted/40 p-3">
                        <p className="text-[10px] font-bold text-ink-subtle">{t('encounters.radiologyReport')}</p>
                        <p className="mt-1 whitespace-pre-wrap text-xs text-ink">{order.report}</p>
                        {order.reporter ? <p className="mt-1 text-[10px] text-ink-subtle">{t('encounters.reportedBy')}: {order.reporter.name}</p> : null}
                      </div>
                    ) : null}
                    {order.images?.length ? (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {order.images.map((image) => (
                          <button
                            key={image.id}
                            type="button"
                            onClick={() => void openViewer(image)}
                            className="group flex h-20 w-24 flex-col items-center justify-center gap-1 rounded-xl border border-line bg-surface-muted/50 text-ink-subtle transition hover:border-scarlet-300 hover:text-scarlet-700"
                          >
                            <ImageIcon className="h-5 w-5" />
                            <span className="text-[9px]">{image.modality ?? t('encounters.tabRadiology')}</span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-2 text-xs text-ink-subtle">{t('encounters.noImages')}</p>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState icon={ScanLine} title={t('encounters.noRadiologyOrders')} />
            )}
          </div>
        </div>
      ) : null}

      {tab === 'treatments' ? (
        <div className="card">
          <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-4">
            <div className="flex items-center gap-2">
              <Pill className="h-4 w-4 text-scarlet-700" />
              <h2 className="text-sm font-bold text-ink">{t('encounters.tabTreatments')}</h2>
            </div>
            {!locked && canUpdate ? (
              <Button size="sm" onClick={() => setRxModalOpen(true)}>
                <Plus className="h-3.5 w-3.5" />
                {t('encounters.requestMedication', { defaultValue: 'Request medication' })}
              </Button>
            ) : null}
          </div>
          {prescriptions && prescriptions.length ? (
            <div className="divide-y divide-line">
              {prescriptions.map((prescription) => (
                <div key={prescription.id} className="px-5 py-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold text-ink">{prescription.prescription_number}</p>
                    <Badge tone={prescription.status === 'dispensed' ? 'success' : 'warning'}>{prescription.status}</Badge>
                  </div>
                  <p className="mt-0.5 text-[11px] text-ink-muted">{prescription.doctor?.name ?? '-'} - {prescription.prescribed_at ? formatDateTime(prescription.prescribed_at, locale) : ''}</p>
                  {prescription.items?.length ? (
                    <div className="mt-2 space-y-1">
                      {prescription.items.map((item) => (
                        <div key={item.id} className="flex flex-wrap items-center gap-2 text-xs">
                          <Badge tone="neutral">{item.medication?.name_en || item.medication?.name_ar || '-'}</Badge>
                          {item.dosage ? <span className="text-ink-muted">{item.dosage}</span> : null}
                          {item.frequency ? <span className="text-ink-muted">· {item.frequency}</span> : null}
                          {item.duration ? <span className="text-ink-muted">· {item.duration}</span> : null}
                          {item.quantity ? <span className="text-ink-muted">· Qty {item.quantity}</span> : null}
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          ) : (
            <EmptyState icon={Pill} title={t('encounters.noPrescriptions')} />
          )}
        </div>
      ) : null}

      <Modal
        open={rxModalOpen}
        onClose={() => setRxModalOpen(false)}
        title={t('encounters.requestMedication', { defaultValue: 'Request medication' })}
        size="lg"
        footer={(
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRxModalOpen(false)}>{t('common.cancel')}</Button>
            <Button loading={submitRx.isPending} disabled={rxItems.length === 0} onClick={() => submitRx.mutate()}>
              {t('encounters.sendToPharmacy', { defaultValue: 'Send to pharmacy' })}
            </Button>
          </div>
        )}
      >
        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-ink">{t('pharmacy.pos.medication', { defaultValue: 'Medication' })}</label>
            <Input
              value={rxSearch}
              onChange={(e) => setRxSearch(e.target.value)}
              placeholder={t('encounters.searchMedication', { defaultValue: 'Type medication name...' })}
              autoFocus
            />
            {rxSearch.trim().length >= 1 && (rxMeds.data?.data?.length ?? 0) > 0 ? (
              <div className="mt-2 max-h-48 overflow-auto rounded-xl border border-line bg-white shadow-sm">
                {(rxMeds.data?.data ?? []).map((med) => (
                  <button
                    key={med.id}
                    type="button"
                    className="flex w-full items-center justify-between px-3 py-2 text-start text-sm hover:bg-scarlet-50"
                    onClick={() => addRxMed(med as any)}
                  >
                    <span className="font-medium text-ink">{med.name_en || med.name_ar}</span>
                    <span className="text-xs text-ink-muted">{Number(med.sale_price ?? med.unit_price ?? 0).toFixed(2)}</span>
                  </button>
                ))}
              </div>
            ) : rxSearch.trim().length >= 1 && !rxMeds.isLoading ? (
              <p className="mt-2 text-xs text-ink-muted">{t('common.noData')}</p>
            ) : null}
          </div>

          {rxItems.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-ink-muted">
              {t('encounters.addMedicationHint', { defaultValue: 'Search and select medications to add to the request.' })}
            </p>
          ) : (
            <div className="space-y-3">
              {rxItems.map((item) => (
                <div key={item.medication_id} className="rounded-xl border border-line bg-surface/40 p-3">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-ink">{item.name}</p>
                      <p className="text-xs text-ink-muted">{item.price.toFixed(2)}</p>
                    </div>
                    <Button variant="ghost" size="sm" onClick={() => removeRxItem(item.medication_id)}>{t('common.remove', { defaultValue: 'Remove' })}</Button>
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                    <Field label={t('pharmacy.rx.quantity', { defaultValue: 'Qty' })}>
                      <Input type="number" min="1" value={item.quantity} onChange={(e) => updateRxItem(item.medication_id, { quantity: e.target.value })} />
                    </Field>
                    <Field label={t('pharmacy.rx.dosage', { defaultValue: 'Dosage' })}>
                      <Input value={item.dosage} onChange={(e) => updateRxItem(item.medication_id, { dosage: e.target.value })} placeholder="500mg" />
                    </Field>
                    <Field label={t('pharmacy.rx.frequency', { defaultValue: 'Frequency' })}>
                      <Input value={item.frequency} onChange={(e) => updateRxItem(item.medication_id, { frequency: e.target.value })} placeholder="3x/day" />
                    </Field>
                    <Field label={t('pharmacy.rx.duration', { defaultValue: 'Duration' })}>
                      <Input value={item.duration} onChange={(e) => updateRxItem(item.medication_id, { duration: e.target.value })} placeholder="5 days" />
                    </Field>
                    <Field label={t('pharmacy.rx.instructions', { defaultValue: 'Instructions' })}>
                      <Input value={item.instructions} onChange={(e) => updateRxItem(item.medication_id, { instructions: e.target.value })} />
                    </Field>
                  </div>
                </div>
              ))}
            </div>
          )}

          <Field label={t('pharmacy.catalog.notes', { defaultValue: 'Notes' })}>
            <Textarea value={rxNotes} onChange={(e) => setRxNotes(e.target.value)} rows={2} />
          </Field>
        </div>
      </Modal>

      {tab === 'appointments' ? (
        <div className="card">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <div className="flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-scarlet-700" />
              <h2 className="text-sm font-bold text-ink">{t('encounters.tabAppointments')}</h2>
            </div>
            {!locked && (canCreateAppointment || canUpdate) ? (
              <Button size="sm" variant="secondary" onClick={() => setAppointmentOpen(true)}>
                <Plus className="h-3.5 w-3.5" />
                {t('encounters.addAppointment')}
              </Button>
            ) : null}
          </div>
          {appointments && appointments.length ? (
            <div className="divide-y divide-line">
              {appointments.map((appointment) => (
                <div key={appointment.id} className="px-5 py-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold text-ink">{appointment.appointment_number}</p>
                    <Badge tone={appointment.status === 'completed' ? 'success' : appointment.status === 'cancelled' ? 'neutral' : 'info'}>{appointment.status}</Badge>
                  </div>
                  <p className="mt-0.5 text-[11px] text-ink-muted">{appointment.doctor?.name ?? '—'} · {appointment.scheduled_at ? formatDateTime(appointment.scheduled_at, locale) : ''}</p>
                  <p className="mt-0.5 text-[10px] text-ink-subtle">
                    {t('encounters.requestedBy')}: {appointment.requested_by ?? appointment.doctor?.name ?? '—'}
                  </p>
                  {appointment.reason ? <p className="mt-1 text-xs text-ink-subtle">{appointment.reason}</p> : null}
                </div>
              ))}
            </div>
          ) : (
            <EmptyState icon={CalendarDays} title={t('encounters.noAppointments')} />
          )}
        </div>
      ) : null}

      {tab === 'notes' ? (
        <div className="card">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <div>
              <h2 className="text-sm font-bold text-ink">{t('encounters.notes')}</h2>
              <p className="mt-0.5 text-[11px] text-ink-muted">{t('encounters.signNoteHint')}</p>
            </div>
            {!locked && canAddNote ? (
              <Button size="sm" variant="secondary" onClick={() => setNoteOpen(true)}>
                <Plus className="h-3.5 w-3.5" />
                {t('encounters.addNote')}
              </Button>
            ) : null}
          </div>
          {notes.length ? (
            <div className="divide-y divide-line">
              {notes.map((note) => (
                <div key={note.id} className="px-5 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ClipboardList className="h-4 w-4 text-scarlet-700" />
                      <p className="text-xs font-bold text-ink">{t(`encounters.${note.type}`)}</p>
                      <Badge tone={note.is_signed ? 'success' : 'warning'} dot>
                        {note.is_signed ? t('encounters.signed') : t('encounters.draft')}
                      </Badge>
                    </div>
                    <p className="text-[10px] text-ink-subtle">
                      {note.author ? `${note.author} · ` : ''}
                      {formatDateTime(note.created_at, locale)}
                    </p>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-ink">{note.content}</p>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState icon={ClipboardList} title={t('encounters.noNotes')} />
          )}
        </div>
      ) : null}

      <Modal
        open={vitalsOpen}
        onClose={() => setVitalsOpen(false)}
        title={t('encounters.addVitalsTitle')}
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setVitalsOpen(false)}>{t('common.cancel')}</Button>
            <Button loading={vitalsMutation.isPending} onClick={() => vitalsMutation.mutate()}>{t('common.save')}</Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {(
            [
              ['temperature_c', t('encounters.temperature'), '37.0', '0.1'],
              ['heart_rate', t('encounters.heartRate'), '80', '1'],
              ['respiratory_rate', t('encounters.respiratoryRate'), '18', '1'],
              ['systolic_bp', t('encounters.systolic'), '120', '1'],
              ['diastolic_bp', t('encounters.diastolic'), '80', '1'],
              ['oxygen_saturation', t('encounters.oxygenSaturation'), '98', '1'],
              ['weight_kg', t('encounters.weight'), '70', '0.1'],
              ['height_cm', t('encounters.height'), '170', '0.1'],
              ['pain_score', t('encounters.painScore'), '0', '1'],
            ] as const
          ).map(([key, label, placeholder, step]) => (
            <Field key={key} label={label}>
              <Input
                type="number"
                step={step}
                min={0}
                value={vitalsForm[key]}
                onChange={(event) => setVitalsForm({ ...vitalsForm, [key]: event.target.value })}
                placeholder={placeholder}
              />
            </Field>
          ))}
          <Field label={t('patients.notes')} className="sm:col-span-2 lg:col-span-3">
            <Input
              value={vitalsForm.notes}
              onChange={(event) => setVitalsForm({ ...vitalsForm, notes: event.target.value })}
            />
          </Field>
        </div>
      </Modal>

      <Modal
        open={diagnosisOpen}
        onClose={() => setDiagnosisOpen(false)}
        title={t('encounters.addDiagnosisTitle')}
        footer={
          <>
            <Button variant="outline" onClick={() => setDiagnosisOpen(false)}>{t('common.cancel')}</Button>
            <Button
              loading={diagnosisMutation.isPending}
              disabled={!diagnosisForm.name_ar.trim()}
              onClick={() => diagnosisMutation.mutate()}
            >
              {t('common.save')}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('encounters.diagnosisNameAr')} required>
              <Input
                value={diagnosisForm.name_ar}
                onChange={(event) => setDiagnosisForm({ ...diagnosisForm, name_ar: event.target.value })}
                autoFocus
              />
            </Field>
            <Field label={t('encounters.diagnosisNameEn')}>
              <Input
                dir="ltr"
                value={diagnosisForm.name_en}
                onChange={(event) => setDiagnosisForm({ ...diagnosisForm, name_en: event.target.value })}
              />
            </Field>
            <Field label={t('encounters.icd10')}>
              <Input
                dir="ltr"
                value={diagnosisForm.icd10_code}
                onChange={(event) => setDiagnosisForm({ ...diagnosisForm, icd10_code: event.target.value })}
                placeholder="R07.4"
              />
            </Field>
            <Field label={t('encounters.certainty')}>
              <Select
                value={diagnosisForm.certainty}
                onChange={(event) => setDiagnosisForm({ ...diagnosisForm, certainty: event.target.value })}
              >
                <option value="suspected">{t('encounters.suspected')}</option>
                <option value="confirmed">{t('encounters.confirmed')}</option>
                <option value="rule_out">{t('encounters.ruleOut')}</option>
              </Select>
            </Field>
            <Field label={t('encounters.primary')}>
              <Select
                value={diagnosisForm.type}
                onChange={(event) => setDiagnosisForm({ ...diagnosisForm, type: event.target.value })}
              >
                <option value="primary">{t('encounters.primary')}</option>
                <option value="secondary">{t('encounters.secondary')}</option>
              </Select>
            </Field>
          </div>
          <Field label={t('encounters.diagnosisNotes')}>
            <Textarea
              rows={2}
              value={diagnosisForm.notes}
              onChange={(event) => setDiagnosisForm({ ...diagnosisForm, notes: event.target.value })}
            />
          </Field>
        </div>
      </Modal>

      <Modal
        open={noteOpen}
        onClose={() => setNoteOpen(false)}
        title={t('encounters.addNoteTitle')}
        footer={
          <>
            <Button variant="outline" onClick={() => setNoteOpen(false)}>{t('common.cancel')}</Button>
            <Button
              loading={noteMutation.isPending}
              disabled={!noteForm.content.trim()}
              onClick={() => noteMutation.mutate()}
            >
              {t('encounters.saveNote')}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label={t('encounters.noteType')}>
            <Select value={noteForm.type} onChange={(event) => setNoteForm({ ...noteForm, type: event.target.value })}>
              <option value="progress">{t('encounters.progress')}</option>
              <option value="nursing">{t('encounters.nursing')}</option>
              <option value="consultation">{t('encounters.consultation')}</option>
              <option value="discharge">{t('encounters.discharge')}</option>
            </Select>
          </Field>
          <Field label={t('encounters.noteContent')} required>
            <Textarea
              rows={5}
              value={noteForm.content}
              onChange={(event) => setNoteForm({ ...noteForm, content: event.target.value })}
              placeholder={t('encounters.notePlaceholder')}
              autoFocus
            />
          </Field>
          <label className="flex items-center gap-2 text-xs font-medium text-ink-muted">
            <input
              type="checkbox"
              checked={noteForm.sign}
              onChange={(event) => setNoteForm({ ...noteForm, sign: event.target.checked })}
              className="h-4 w-4 rounded border-line-strong text-scarlet-800 focus:ring-scarlet-500"
            />
            {t('encounters.signNote')}
          </label>
        </div>
      </Modal>

      <Modal
        open={requestOpen}
        onClose={() => setRequestOpen(false)}
        title={t('encounters.requestTitle')}
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setRequestOpen(false)}>{t('common.cancel')}</Button>
            <Button
              loading={requestMutation.isPending}
              disabled={!requestSelected.length}
              onClick={() => requestMutation.mutate()}
            >
              {t('encounters.sendRequest')}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Badge tone={requestKind === 'service' ? 'scarlet' : requestKind === 'lab' ? 'warning' : 'info'}>
              {t(`encounters.requestKind.${requestKind}`)}
            </Badge>
            <p className="text-xs text-ink-muted">{t('encounters.requestTitle')}</p>
          </div>
          <div>
            <p className="mb-1.5 text-[11px] font-semibold text-ink-muted">{t('encounters.selectItems')}</p>
            <div className="max-h-56 overflow-y-auto rounded-xl border border-line bg-surface p-2">
              {catalogFor(requestKind).length ? (
                catalogFor(requestKind).map((item) => (
                  <label key={item.id} className="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-surface-muted/60">
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={requestSelected.includes(item.id)}
                        onChange={(event) => {
                          setRequestSelected((current) => (
                            event.target.checked ? [...current, item.id] : current.filter((id) => id !== item.id)
                          ))
                        }}
                        className="h-4 w-4 rounded border-line-strong text-scarlet-800 focus:ring-scarlet-500"
                      />
                      <span className="font-semibold text-ink">{locale === 'ar' ? item.name_ar : item.name_en || item.name_ar}</span>
                      {item.code ? <span className="text-ink-subtle">{item.code}</span> : null}
                    </span>
                    <span className="flex items-center gap-2">
                      {requestSelected.includes(item.id) ? (
                        <span className="flex items-center gap-1">
                          <span className="text-[10px] text-ink-subtle">{t('encounters.quantity')}</span>
                          <input
                            type="number"
                            min={1}
                            max={50}
                            value={requestQuantities[item.id] ?? '1'}
                            onChange={(event) => setRequestQuantities((current) => ({ ...current, [item.id]: event.target.value }))}
                            onClick={(event) => event.stopPropagation()}
                            className="h-7 w-16 rounded-lg border border-line-strong bg-surface px-2 py-0.5 text-xs text-ink focus:border-scarlet-500 focus:outline-none focus:ring-2 focus:ring-scarlet-500/20"
                          />
                        </span>
                      ) : null}
                      <span className="font-semibold text-ink">{item.price}</span>
                    </span>
                  </label>
                ))
              ) : (
                <p className="px-2 py-4 text-center text-xs text-ink-subtle">{t('encounters.noCatalogItems')}</p>
              )}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('encounters.assignedDoctor')}>
              <Select value={requestDoctorId} onChange={(event) => setRequestDoctorId(event.target.value)}>
                <option value="">{t('clinic.selectDoctor')}</option>
                {doctors.map((doctor) => (
                  <option key={doctor.id} value={doctor.id}>
                    {doctor.name}{doctor.department ? ` — ${nameOf(doctor.department, locale)}` : ''}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('encounters.assignedNurses')}>
              <div className="max-h-28 overflow-y-auto rounded-xl border border-line bg-surface p-2">
                {nurses.length ? nurses.map((nurse) => (
                  <label key={nurse.id} className="flex items-center gap-2 rounded px-1 py-0.5 text-xs">
                    <input
                      type="checkbox"
                      checked={requestNurseIds.includes(String(nurse.id))}
                      onChange={(event) => {
                        setRequestNurseIds((current) => (
                          event.target.checked ? [...current, String(nurse.id)] : current.filter((id) => id !== String(nurse.id))
                        ))
                      }}
                      className="h-4 w-4 rounded border-line-strong text-scarlet-800 focus:ring-scarlet-500"
                    />
                    <span className="text-ink">{nurse.name}</span>
                    {nurse.department ? <span className="text-ink-subtle">— {nameOf(nurse.department, locale)}</span> : null}
                  </label>
                )) : <p className="text-xs text-ink-subtle">{t('common.noData')}</p>}
              </div>
            </Field>
          </div>
        </div>
      </Modal>

      <Modal
        open={appointmentOpen}
        onClose={() => setAppointmentOpen(false)}
        title={t('appointments.newTitle')}
        description={t('appointments.newSubtitle')}
        footer={
          <>
            <Button variant="outline" onClick={() => setAppointmentOpen(false)}>{t('common.cancel')}</Button>
            <Button
              loading={appointmentMutation.isPending}
              disabled={!appointmentForm.date || !appointmentForm.time}
              onClick={() => appointmentMutation.mutate()}
            >
              {t('appointments.book')}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('appointments.date')} required>
              <Input type="date" value={appointmentForm.date} onChange={(event) => setAppointmentForm({ ...appointmentForm, date: event.target.value })} />
            </Field>
            <Field label={t('appointments.time')} required>
              <Input type="time" value={appointmentForm.time} onChange={(event) => setAppointmentForm({ ...appointmentForm, time: event.target.value })} />
            </Field>
            <Field label={t('appointments.duration')}>
              <Input type="number" min={5} max={240} value={appointmentForm.duration} onChange={(event) => setAppointmentForm({ ...appointmentForm, duration: event.target.value })} />
            </Field>
            <Field label={t('appointments.type')}>
              <Select value={appointmentForm.type} onChange={(event) => setAppointmentForm({ ...appointmentForm, type: event.target.value })}>
                <option value="new">{t('appointments.typeNew')}</option>
                <option value="follow_up">{t('appointments.typeFollowUp')}</option>
                <option value="consultation">{t('appointments.typeConsultation')}</option>
                <option value="walk_in">{t('appointments.typeWalkIn')}</option>
              </Select>
            </Field>
            <Field label={t('appointments.doctor')} className="sm:col-span-2">
              <Select value={appointmentForm.doctor_id} onChange={(event) => setAppointmentForm({ ...appointmentForm, doctor_id: event.target.value })}>
                <option value="">{t('appointments.selectDoctor')}</option>
                {doctors.map((doctor) => (
                  <option key={doctor.id} value={doctor.id}>{doctor.name}</option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label={t('appointments.reason')}>
            <Textarea rows={2} value={appointmentForm.reason} onChange={(event) => setAppointmentForm({ ...appointmentForm, reason: event.target.value })} />
          </Field>
        </div>
      </Modal>

      <Modal
        open={Boolean(viewer)}
        onClose={closeViewer}
        title={t('encounters.tabRadiology')}
        size="2xl"
        footer={
          <div className="flex w-full items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Button variant="outline" size="icon" title={t('encounters.zoomOut')} onClick={() => setZoom((value) => Math.max(0.5, value - 0.25))}>
                <ZoomOut className="h-4 w-4" />
              </Button>
              <span className="min-w-12 text-center text-xs font-semibold text-ink-muted">{Math.round(zoom * 100)}%</span>
              <Button variant="outline" size="icon" title={t('encounters.zoomIn')} onClick={() => setZoom((value) => Math.min(4, value + 0.25))}>
                <ZoomIn className="h-4 w-4" />
              </Button>
              <Button variant="outline" size="icon" title={t('encounters.resetZoom')} onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }) }}>
                <RotateCcw className="h-4 w-4" />
              </Button>
            </div>
            <div className="flex items-center gap-2">
              {viewer?.url ? (
                <a href={viewer.url} download={`radiology-${viewer.image.id}`} className="inline-flex">
                  <Button variant="outline" size="sm">
                    <Download className="h-4 w-4" />
                    {t('common.download')}
                  </Button>
                </a>
              ) : null}
              <Button variant="outline" size="sm" onClick={closeViewer}>{t('encounters.callClose')}</Button>
            </div>
          </div>
        }
      >
        <div
          className="relative flex h-[60vh] items-center justify-center overflow-hidden rounded-xl bg-slate-900"
          onWheel={(event) => {
            event.preventDefault()
            setZoom((value) => Math.min(4, Math.max(0.5, value - Math.sign(event.deltaY) * 0.15)))
          }}
          onPointerDown={(event) => {
            dragRef.current = { x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y }
            event.currentTarget.setPointerCapture(event.pointerId)
          }}
          onPointerMove={(event) => {
            if (!dragRef.current) return
            setPan({
              x: dragRef.current.panX + (event.clientX - dragRef.current.x),
              y: dragRef.current.panY + (event.clientY - dragRef.current.y),
            })
          }}
          onPointerUp={() => { dragRef.current = null }}
          onPointerCancel={() => { dragRef.current = null }}
        >
          {viewer?.url ? (
            <img
              src={viewer.url}
              alt={`radiology-${viewer.image.id}`}
              draggable={false}
              className="max-h-full max-w-full select-none object-contain transition-transform duration-75"
              style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
            />
          ) : (
            <div className="flex flex-col items-center gap-2 text-slate-300">
              <Loader2 className="h-6 w-6 animate-spin" />
              <span className="text-xs">{t('common.loading')}</span>
            </div>
          )}
          <button
            type="button"
            onClick={closeViewer}
            className="absolute end-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-black/40 text-white transition hover:bg-black/60"
            aria-label={t('encounters.callClose')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </Modal>

      <Modal
        open={callOpen}
        onClose={() => setCallOpen(false)}
        title={t('encounters.callNextTitle')}
        description={t('encounters.callNextSubtitle')}
      >
        <div className="space-y-4">
          {callTicket ? (
            <>
              <div className="rounded-xl border border-line bg-surface-muted/50 p-4 text-center">
                <p className="text-[10px] font-semibold text-ink-subtle">{t('encounters.callPatient')}</p>
                <p className="mt-0.5 text-lg font-bold text-ink">{callTicket.patient ? patientDisplayName(callTicket.patient, locale) : t('encounters.callPatient')}</p>
                <div className="mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-ink-muted">
                  <span>
                    {t('encounters.callReceipt')}: <span className="font-bold text-ink">{callTicket.display_number}</span>
                  </span>
                  <span>
                    {t('encounters.callDepartment')}: <span className="font-bold text-ink">{callTicket.department ? nameOf(callTicket.department, locale) : '—'}</span>
                  </span>
                  <span>
                    {t('encounters.callDoctor')}: <span className="font-bold text-ink">{callTicket.doctor?.name ?? '—'}</span>
                  </span>
                </div>
              </div>
              <div className="rounded-xl border border-line bg-scarlet-50 px-4 py-3 text-center">
                <p className="text-sm font-bold text-scarlet-800">{t('encounters.callPrompt', { patient: callTicket.patient ? patientDisplayName(callTicket.patient, locale) : '', department: callTicket.department ? nameOf(callTicket.department, locale) : '', doctor: callTicket.doctor?.name ?? '' })}</p>
              </div>
              <div className="flex items-center justify-center gap-2">
                {callTicket.encounter_id ? (
                  <Button onClick={() => navigate('/encounters/' + callTicket.encounter_id)}>{t('encounters.callGoToPatient')}</Button>
                ) : null}
                {!callTicket.encounter_id ? (
                  <Button loading={callNextMutation.isPending} onClick={() => callNextMutation.mutate()}>{t('encounters.callNow')}</Button>
                ) : null}
                <Button variant="outline" onClick={() => setCallOpen(false)}>{t('encounters.callClose')}</Button>
              </div>
            </>
          ) : (
            <div className="rounded-xl border border-line bg-surface-muted/50 p-6 text-center">
              <p className="text-sm font-bold text-ink">{t('encounters.callNoNext')}</p>
              <Button loading={callNextMutation.isPending} onClick={() => callNextMutation.mutate()}>{t('encounters.callNow')}</Button>
            </div>
          )}
        </div>
      </Modal>

      <Modal
        open={Boolean(labViewOrder)}
        onClose={() => setLabViewOrder(null)}
        title={t('encounters.fullResultTitle')}
        description={labViewOrder ? `${labViewOrder.order_number} · ${labViewOrder.ordered_at ? formatDateTime(labViewOrder.ordered_at, locale) : ''}` : undefined}
        size="2xl"
        footer={
          <>
            <Button variant="outline" onClick={() => setLabViewOrder(null)}>{t('encounters.callClose')}</Button>
            <Button onClick={() => window.print()}>
              <Printer className="h-4 w-4" />
              {t('common.print')}
            </Button>
          </>
        }
      >
        {labViewOrder ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-line bg-surface-muted/40 px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[10px] font-semibold text-ink-subtle">{t('encounters.patient')}</p>
                  <p className="text-sm font-bold text-ink">{patient ? patientDisplayName(patient, locale) : '—'}</p>
                  <p className="text-[11px] text-ink-muted">{patient?.mrn ?? '—'}</p>
                </div>
                <div className="text-end">
                  <p className="text-[10px] font-semibold text-ink-subtle">{t('encounters.encounterNumber')}</p>
                  <p className="text-sm font-bold text-ink">{labViewOrder.order_number}</p>
                  <p className="text-[11px] text-ink-muted">{labViewOrder.doctor?.name ?? '—'}</p>
                </div>
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-line">
              <table className="w-full text-xs">
                <thead className="bg-surface-muted text-[10px] text-ink-subtle">
                  <tr>
                    <th className="px-3 py-2 text-start font-semibold">{t('encounters.tabLab')}</th>
                    <th className="px-3 py-2 text-start font-semibold">{t('encounters.resultValue')}</th>
                    <th className="px-3 py-2 text-start font-semibold">{t('encounters.referenceRange')}</th>
                    <th className="px-3 py-2 text-start font-semibold">{t('encounters.flag')}</th>
                    <th className="px-3 py-2 text-start font-semibold">{t('encounters.approvedBy')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {(labViewOrder.items ?? []).flatMap((item) => {
                    const values = item.values?.length
                      ? item.values.map((value) => ({
                          key: `${item.id}-${value.id}`,
                          name: locale === 'ar'
                            ? value.parameter?.name_ar ?? item.test?.name_ar ?? '—'
                            : value.parameter?.name_en || value.parameter?.name_ar || item.test?.name_en || item.test?.name_ar || '—',
                          value: value.value ?? item.result_value ?? '—',
                          unit: value.parameter?.unit ?? item.result_unit ?? item.test?.unit ?? '',
                          range: value.parameter?.reference_range ?? item.test?.reference_range ?? '—',
                          flag: value.flag ?? item.flag,
                          approved: item.approved_by_user?.name ?? '—',
                        }))
                      : [{
                          key: String(item.id),
                          name: locale === 'ar' ? item.test?.name_ar ?? '—' : item.test?.name_en || item.test?.name_ar || '—',
                          value: item.result_value ?? '—',
                          unit: item.result_unit ?? item.test?.unit ?? '',
                          range: item.test?.reference_range ?? '—',
                          flag: item.flag,
                          approved: item.approved_by_user?.name ?? '—',
                        }]
                    return values
                  }).map((row) => (
                    <tr key={row.key}>
                      <td className="px-3 py-2 font-semibold text-ink">{row.name}</td>
                      <td className="px-3 py-2 text-ink-muted">{row.value} {row.unit}</td>
                      <td className="px-3 py-2 text-ink-muted">{row.range}</td>
                      <td className="px-3 py-2">
                        {row.flag ? <Badge tone={row.flag === 'normal' ? 'success' : 'warning'}>{row.flag}</Badge> : '—'}
                      </td>
                      <td className="px-3 py-2 text-ink-muted">{row.approved}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {labViewOrder.status !== 'completed' ? (
              <p className="rounded-xl border border-warning-100 bg-warning-50 px-4 py-2.5 text-xs font-semibold text-warning-700">
                {t('encounters.resultNotApproved')}
              </p>
            ) : null}
          </div>
        ) : null}
      </Modal>

      <Modal
        open={labHistoryOpen}
        onClose={() => setLabHistoryOpen(false)}
        title={t('encounters.previousResultsTitle')}
        size="2xl"
        footer={<Button variant="outline" onClick={() => setLabHistoryOpen(false)}>{t('encounters.callClose')}</Button>}
      >
        {labOrders.length ? (
          <div className="space-y-3">
            {labOrders.map((order) => (
              <button
                key={order.id}
                type="button"
                onClick={() => {
                  setLabHistoryOpen(false)
                  setLabViewOrder(order)
                }}
                className="w-full rounded-xl border border-line bg-surface p-3 text-start transition hover:border-scarlet-300"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-bold text-ink">{order.order_number}</p>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-ink-muted">{order.ordered_at ? formatDateTime(order.ordered_at, locale) : '—'}</span>
                    <Badge tone={order.status === 'completed' ? 'success' : 'warning'}>{order.status}</Badge>
                  </div>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {(order.items ?? []).map((item) => (
                    <Badge key={item.id} tone="neutral">
                      {locale === 'ar' ? item.test?.name_ar : item.test?.name_en || item.test?.name_ar}
                      {item.result_value ? `: ${item.result_value}` : ''}
                    </Badge>
                  ))}
                </div>
              </button>
            ))}
          </div>
        ) : (
          <EmptyState icon={FlaskConical} title={t('encounters.noPreviousResults')} />
        )}
      </Modal>

      <Modal
        open={allergyEditor.open}
        onClose={() => setAllergyEditor({ open: false, editing: null })}
        title={allergyEditor.editing ? `${t('common.edit')} · ${t('patients.allergy')}` : t('patients.addAllergyTitle')}
        footer={
          <div className="flex items-center justify-between gap-2">
            {allergyEditor.editing ? (
              <Button
                variant="ghost"
                size="sm"
                className="text-danger-600 hover:bg-danger-50 hover:text-danger-700"
                loading={deleteAllergyMutation.isPending}
                onClick={() => allergyEditor.editing ? deleteAllergyMutation.mutate(allergyEditor.editing) : undefined}
              >
                <Trash2 className="h-4 w-4" />
                {t('common.delete')}
              </Button>
            ) : <span />}
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => setAllergyEditor({ open: false, editing: null })}>
                {t('common.cancel')}
              </Button>
              <Button
                size="sm"
                loading={allergyMutation.isPending}
                disabled={!allergyDraft.allergen.trim()}
                onClick={() => allergyMutation.mutate()}
              >
                <Save className="h-4 w-4" />
                {t('common.save')}
              </Button>
            </div>
          </div>
        }
      >
        <div className="space-y-3">
          <Field label={t('patients.allergy')} required>
            <Input
              value={allergyDraft.allergen}
              onChange={(event) => setAllergyDraft({ ...allergyDraft, allergen: event.target.value })}
              placeholder={t('patients.allergenPlaceholder')}
              autoFocus
            />
          </Field>
          <Field label={t('patients.reaction')}>
            <Input
              value={allergyDraft.reaction}
              onChange={(event) => setAllergyDraft({ ...allergyDraft, reaction: event.target.value })}
              placeholder={t('patients.reactionPlaceholder')}
            />
          </Field>
          <Field label={t('patients.severity')}>
            <Select
              value={allergyDraft.severity}
              onChange={(event) => setAllergyDraft({ ...allergyDraft, severity: event.target.value })}
            >
              <option value="mild">{t('patients.severityMild')}</option>
              <option value="moderate">{t('patients.severityModerate')}</option>
              <option value="severe">{t('patients.severitySevere')}</option>
              <option value="life_threatening">{t('patients.severityLifeThreatening')}</option>
            </Select>
          </Field>
        </div>
      </Modal>

      <Modal
        open={conditionEditor.open}
        onClose={() => setConditionEditor({ open: false, editing: null })}
        title={conditionEditor.editing ? `${t('common.edit')} · ${t('patients.condition')}` : t('patients.addConditionTitle')}
        footer={
          <div className="flex items-center justify-between gap-2">
            {conditionEditor.editing ? (
              <Button
                variant="ghost"
                size="sm"
                className="text-danger-600 hover:bg-danger-50 hover:text-danger-700"
                loading={deleteConditionMutation.isPending}
                onClick={() => conditionEditor.editing ? deleteConditionMutation.mutate(conditionEditor.editing) : undefined}
              >
                <Trash2 className="h-4 w-4" />
                {t('common.delete')}
              </Button>
            ) : <span />}
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => setConditionEditor({ open: false, editing: null })}>
                {t('common.cancel')}
              </Button>
              <Button
                size="sm"
                loading={conditionMutation.isPending}
                disabled={!conditionDraft.name_ar.trim()}
                onClick={() => conditionMutation.mutate()}
              >
                <Save className="h-4 w-4" />
                {t('common.save')}
              </Button>
            </div>
          </div>
        }
      >
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('patients.conditionNameAr')} required>
              <Input
                value={conditionDraft.name_ar}
                onChange={(event) => setConditionDraft({ ...conditionDraft, name_ar: event.target.value })}
                autoFocus
              />
            </Field>
            <Field label={t('patients.conditionNameEn')}>
              <Input
                value={conditionDraft.name_en}
                onChange={(event) => setConditionDraft({ ...conditionDraft, name_en: event.target.value })}
                dir="ltr"
              />
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('patients.conditionType')}>
              <Select
                value={conditionDraft.type}
                onChange={(event) => setConditionDraft({ ...conditionDraft, type: event.target.value })}
              >
                <option value="chronic">{t('patients.chronic')}</option>
                <option value="surgical">{t('patients.surgical')}</option>
                <option value="family">{t('patients.family')}</option>
                <option value="social">{t('patients.social')}</option>
              </Select>
            </Field>
            <Field label={t('patients.diagnosisCode')}>
              <Input
                value={conditionDraft.code}
                onChange={(event) => setConditionDraft({ ...conditionDraft, code: event.target.value })}
                dir="ltr"
              />
            </Field>
          </div>
          <Field label={t('patients.diagnosedOn')}>
            <Input
              type="date"
              value={conditionDraft.diagnosed_on}
              onChange={(event) => setConditionDraft({ ...conditionDraft, diagnosed_on: event.target.value })}
            />
          </Field>
          <Field label={t('patients.notes')}>
            <Textarea
              value={conditionDraft.notes}
              onChange={(event) => setConditionDraft({ ...conditionDraft, notes: event.target.value })}
            />
          </Field>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => { if (deleteTarget) deleteRequestMutation.mutate(deleteTarget) }}
        title={t('encounters.deleteRequestConfirmTitle')}
        description={t('encounters.deleteRequestConfirm')}
        confirmLabel={t('encounters.deleteRequest')}
        loading={deleteRequestMutation.isPending}
        tone="danger"
      />

      <ConfirmDialog
        open={signOpen}
        onClose={() => setSignOpen(false)}
        onConfirm={() => signMutation.mutate()}
        title={t('encounters.sign')}
        description={t('encounters.signConfirm')}
        confirmLabel={t('encounters.signButton')}
        loading={signMutation.isPending}
        tone="primary"
      />
    </div>
  )
}
