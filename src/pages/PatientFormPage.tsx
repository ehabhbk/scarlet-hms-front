import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, ArrowLeft, ArrowRight, IdCard, Loader2, Save } from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/components/ui/PageHeader'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { Badge } from '@/components/ui/Badge'
import { api, getFieldError, parseApiError } from '@/lib/api'
import type { ParsedApiError } from '@/lib/api'
import type { ApiEnvelope, InsuranceProvider, Patient, PatientDetail } from '@/lib/types'
import { useLocale } from '@/hooks/useLocale'

const emptyValues = {
  name: '',
  phone: '',
  gender: '',
  age: '',
  address: '',
  insurance_provider_id: '',
}

type FormValues = typeof emptyValues

const splitName = (name: string): [string, string] => {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  const first = parts.shift() ?? ''
  return [first, parts.join(' ')]
}

function FormSection({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof IdCard
  title: string
  children: React.ReactNode
}) {
  return (
    <div className="card">
      <div className="flex items-center gap-2.5 border-b border-line px-5 py-3.5">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-scarlet-50 text-scarlet-700">
          <Icon className="h-4 w-4" />
        </span>
        <h2 className="text-sm font-bold text-ink">{title}</h2>
      </div>
      <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">{children}</div>
    </div>
  )
}

function reasonLabel(reason: string, t: (key: string) => string): string {
  switch (reason) {
    case 'phone':
      return t('patients.matchPhone')
    case 'national_id':
      return t('patients.matchNationalId')
    case 'arabic_name_and_dob':
    case 'english_name_and_dob':
      return t('patients.matchNameDob')
    case 'arabic_name':
    case 'english_name':
      return t('patients.matchName')
    default:
      return reason
  }
}

export function PatientFormPage() {
  const { t } = useTranslation()
  const locale = useLocale()
  const navigate = useNavigate()
  const params = useParams()
  const patientId = params.id ? Number(params.id) : null
  const isEdit = Boolean(patientId)
  const [duplicates, setDuplicates] = useState<ParsedApiError['duplicates']>([])
  const [duplicateOpen, setDuplicateOpen] = useState(false)

  const schema = useMemo(
    () =>
      z.object({
        name: z.string().trim().min(1, { message: t('validation.required') }),
        phone: z.string().trim().min(1, { message: t('validation.required') }),
        gender: z.string().min(1, { message: t('validation.required') }),
        age: z.string().min(1, { message: t('validation.required') }).refine(
          (value) => Number(value) >= 0 && Number(value) <= 120,
          { message: t('validation.required') },
        ),
        address: z.string().trim().min(1, { message: t('validation.required') }),
        insurance_provider_id: z.string(),
      }),
    [t],
  )

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: emptyValues,
  })

  const { data: patientData, isLoading } = useQuery({
    queryKey: ['patient', patientId],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<PatientDetail>>(`/patients/${patientId}`)
      return data.data
    },
    enabled: isEdit,
  })

  const providersQuery = useQuery({
    queryKey: ['insurance-providers', 'patient-form'],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<InsuranceProvider[]>>('/insurance-providers?per_page=100')
      return data.data
    },
  })

  useEffect(() => {
    const patient = patientData?.patient
    if (! patient) return

    const activeInsurance = patientData?.insurances?.find((item) => item.status === 'active')
    reset({
      name: patient.full_name_ar || `${patient.first_name_ar} ${patient.last_name_ar}`.trim(),
      phone: patient.phone ?? '',
      gender: patient.gender ?? '',
      age: patient.age !== null && patient.age !== undefined ? String(patient.age) : '',
      address: patient.address ?? '',
      insurance_provider_id: activeInsurance ? String(activeInsurance.insurance_provider_id) : '',
    })
  }, [patientData, reset])

  const mutation = useMutation({
    mutationFn: async ({ values, ignoreDuplicates }: { values: FormValues; ignoreDuplicates: boolean }) => {
      const [firstName, lastName] = splitName(values.name)
      const payload = {
        first_name_ar: firstName,
        last_name_ar: lastName,
        gender: values.gender,
        age: Number(values.age),
        phone: values.phone,
        address: values.address,
        insurance_provider_id: values.insurance_provider_id ? Number(values.insurance_provider_id) : null,
        ...(ignoreDuplicates ? { ignore_duplicates: true } : {}),
      }

      if (isEdit && patientId) {
        const { data } = await api.patch<ApiEnvelope<Patient>>(`/patients/${patientId}`, payload)
        return data.data
      }

      const { data } = await api.post<ApiEnvelope<Patient>>('/patients', payload)
      return data.data
    },
    onSuccess: (patient) => {
      toast.success(isEdit ? t('patients.patientUpdated') : t('patients.patientCreated'))
      navigate(`/patients/${patient.id}`)
    },
    onError: (error) => {
      const parsed = parseApiError(error)

      if (parsed.status === 409 && parsed.duplicates?.length) {
        setDuplicates(parsed.duplicates)
        setDuplicateOpen(true)
        return
      }

      if (parsed.errors) {
        let fieldMapped = false
        const fieldMap: Record<string, keyof FormValues> = {
          first_name_ar: 'name',
          last_name_ar: 'name',
          date_of_birth: 'age',
        }
        ;(Object.keys(parsed.errors) as string[]).forEach((field) => {
          const target = fieldMap[field] ?? (field in emptyValues ? (field as keyof FormValues) : null)
          const message = target ? getFieldError(parsed, target) : null
          if (target && message) {
            fieldMapped = true
            setError(target, { type: 'server', message })
          }
        })
        if (fieldMapped) {
          toast.error(t('errors.validation'))
          return
        }
      }

      toast.error(parsed.message || t('errors.generic'))
    },
  })

  const submitPatient = (values: FormValues, ignoreDuplicates = false) =>
    mutation.mutate({ values, ignoreDuplicates })

  const onSubmit = handleSubmit((values) => submitPatient(values, false))

  if (isEdit && isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-2 text-sm text-ink-muted">
        <Loader2 className="h-5 w-5 animate-spin text-scarlet-700" />
        {t('common.loading')}
      </div>
    )
  }

  const ArrowBack = locale === 'ar' ? ArrowRight : ArrowLeft

  return (
    <div>
      <PageHeader
        eyebrow={t('nav.patients')}
        title={isEdit ? t('patients.editTitle') : t('patients.createTitle')}
        subtitle={isEdit ? t('patients.editSubtitle') : t('patients.createSubtitle')}
        actions={
          <Button variant="outline" onClick={() => navigate(isEdit && patientId ? `/patients/${patientId}` : '/patients')}>
            <ArrowBack className="h-4 w-4" />
            {t('common.back')}
          </Button>
        }
      />

      <form onSubmit={onSubmit} className="space-y-4">
        {isEdit && patientData?.patient?.has_allergy_alert ? (
          <div className="flex items-center gap-2.5 rounded-xl border border-danger-100 bg-danger-50 px-4 py-3 text-sm font-semibold text-danger-700">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {t('patients.allergiesAlert')}
          </div>
        ) : null}

        <FormSection icon={IdCard} title={locale === 'ar' ? 'بيانات المريض' : 'Patient details'}>
          <div className="sm:col-span-2">
            <Field label={locale === 'ar' ? 'اسم المريض' : 'Patient name'} htmlFor="name" required error={errors.name?.message}>
              <Input id="name" {...register('name')} placeholder={locale === 'ar' ? 'الاسم الكامل' : 'Full name'} />
            </Field>
          </div>
          <Field label={t('patients.phone')} htmlFor="phone" required error={errors.phone?.message}>
            <Input id="phone" dir="ltr" inputMode="tel" {...register('phone')} placeholder="0912345678" />
          </Field>
          <Field label={t('patients.gender')} htmlFor="gender" required error={errors.gender?.message}>
            <Select id="gender" {...register('gender')}>
              <option value="">{t('patients.selectGender')}</option>
              <option value="male">{t('patients.male')}</option>
              <option value="female">{t('patients.female')}</option>
              <option value="other">{t('patients.other')}</option>
            </Select>
          </Field>
          <Field label={t('patients.age')} htmlFor="age" required error={errors.age?.message}>
            <Input id="age" type="number" min={0} max={120} {...register('age')} />
          </Field>
          <Field label={t('patients.address')} htmlFor="address" required error={errors.address?.message}>
            <Input id="address" {...register('address')} />
          </Field>
          <Field
            label={locale === 'ar' ? 'شركة التأمين (اختياري)' : 'Insurance company (optional)'}
            htmlFor="insurance_provider_id"
            error={errors.insurance_provider_id?.message}
          >
            <Select id="insurance_provider_id" {...register('insurance_provider_id')}>
              <option value="">{locale === 'ar' ? 'بدون تأمين' : 'No insurance'}</option>
              {(providersQuery.data ?? []).filter((provider) => provider.is_active).map((provider) => (
                <option key={provider.id} value={provider.id}>{provider.name}</option>
              ))}
            </Select>
          </Field>
        </FormSection>

        <div className="flex flex-col-reverse items-stretch justify-between gap-3 rounded-2xl border border-line bg-surface px-5 py-4 sm:flex-row sm:items-center">
          <p className="text-[11px] leading-relaxed text-ink-subtle">{t('patients.securityNote')}</p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => navigate(isEdit && patientId ? `/patients/${patientId}` : '/patients')}
            >
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={isSubmitting || mutation.isPending}>
              <Save className="h-4 w-4" />
              {isEdit ? t('common.save') : t('patients.register')}
            </Button>
          </div>
        </div>
      </form>

      <Modal
        open={duplicateOpen}
        onClose={() => setDuplicateOpen(false)}
        title={t('patients.duplicateTitle')}
        description={t('patients.duplicateDescription')}
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setDuplicateOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button variant="danger" loading={mutation.isPending} onClick={() => void handleSubmit((values) => submitPatient(values, true))()}>
              {t('patients.registerAnyway')}
            </Button>
          </>
        }
      >
        <div className="space-y-2.5">
          {duplicates?.map((candidate) => (
            <div key={candidate.id} className="rounded-xl border border-warning-100 bg-warning-50/50 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-ink">{locale === 'ar' ? candidate.name_ar ?? candidate.name : candidate.name_en ?? candidate.name}</p>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    {candidate.mrn}
                    {candidate.phone ? ` · ${candidate.phone}` : ''}
                    {candidate.date_of_birth ? ` · ${candidate.date_of_birth}` : ''}
                  </p>
                </div>
                <Badge tone="warning">{candidate.score}%</Badge>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {candidate.reasons.map((reason) => (
                  <span key={reason} className="rounded-md bg-surface px-2 py-0.5 text-[10px] font-semibold text-warning-700 ring-1 ring-warning-100">
                    {reasonLabel(reason, t)}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Modal>
    </div>
  )
}
