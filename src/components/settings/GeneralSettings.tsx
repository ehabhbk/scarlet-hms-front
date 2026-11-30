import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Save, Settings2 } from 'lucide-react'
import { toast } from 'sonner'
import { EmptyState, TableSkeleton } from '@/components/ui/PageHeader'
import { FinancialSettings } from '@/components/settings/FinancialSettings'
import { ImageSettingField } from '@/components/settings/ImageSettingField'
import { Button } from '@/components/ui/Button'
import { Field, Input, Textarea } from '@/components/ui/Field'
import { api, parseApiError } from '@/lib/api'
import type { ApiEnvelope, Setting } from '@/lib/types'
import { cn } from '@/lib/utils'

const groupLabels: Record<string, string> = {
  general: 'عام',
  hospital: 'معلومات المستشفى',
  branding: 'الهوية البصرية',
  clinics: 'العيادات',
  scheduling: 'المواعيد',
  queues: 'الطوابير وشاشة العرض',
  display: 'شاشة العرض',
  patients: 'المرضى',
  audit: 'السجلات والتدقيق',
  security: 'الأمان',
  services: 'الخدمات',
  whatsapp: 'واتساب',
  finance: 'المالية',
  laboratory: 'المختبر',
}

const tabLabels: Record<string, string> = {
  general: 'الإعدادات العامة',
  finance: 'المالية',
  laboratory: 'المختبر',
}

const keyLabels: Record<string, string> = {
  hospital_name_ar: 'اسم المستشفى (عربي)',
  hospital_name_en: 'اسم المستشفى (إنجليزي)',
  hospital_phone: 'رقم الهاتف',
  hospital_email: 'البريد الإلكتروني',
  hospital_address_ar: 'العنوان (عربي)',
  hospital_address_en: 'العنوان (إنجليزي)',
  hospital_logo_url: 'شعار المستشفى',
  brand_tagline_ar: 'الشعار التعريفي (عربي)',
  brand_tagline_en: 'الشعار التعريفي (إنجليزي)',
  queue_display_notice_ar: 'تنبيه شاشة الطابور (عربي)',
  queue_display_notice_en: 'تنبيه شاشة الطابور (إنجليزي)',
  appointment_slot_minutes: 'مدة الموعد (دقيقة)',
  allow_walk_ins: 'السماح بالزيارات دون موعد',
  queue_auto_call: 'استدعاء تلقائي للطابور',
  currency: 'العملة',
  reception_receipt_width: 'عرض إيصال الاستقبال (مم)',
  reception_auto_print_receipt: 'طباعة إيصال الاستقبال تلقائياً',
  reception_allow_edit_previous_shifts: 'السماح بتعديل مرضى وخدمات الورديات السابقة',
  timezone: 'المنطقة الزمنية',
  mrn_prefix: 'بادئة رقم الملف',
  duplicate_score_threshold: 'حد تطابق المرضى المكررين',
  audit_retention_days: 'مدة الاحتفاظ بسجل التدقيق (يوم)',
  session_timeout_minutes: 'مدة انتهاء الجلسة (دقيقة)',
  support_email: 'بريد الدعم الفني',
  service_default_price: 'السعر الافتراضي للخدمة',
  lab_auto_approve: 'اعتماد نتائج المختبر تلقائيًا',
  lab_report_header_image_url: 'ترويسة نتيجة المختبر',
  lab_report_header_display_mode: 'طريقة عرض الترويسة',
  lab_report_footer_image_url: 'تذييل نتيجة المختبر',
  lab_report_footer_display_mode: 'طريقة عرض التذييل',
  lab_report_watermark_image_url: 'العلامة المائية لنتيجة المختبر',
  lab_report_watermark_display_mode: 'طريقة عرض العلامة المائية',
  lab_device_sync_interval: 'فترة مزامنة أجهزة المختبر (ثانية)',
  lab_allow_empty_results: 'السماح باعتماد نتائج بحقول فارغة',
  lab_allow_unpaid_approval: 'السماح باعتماد نتائج فحوصات غير مدفوعة',
  whatsapp_enabled: 'تفعيل واتساب',
  whatsapp_api_url: 'رابط API واتساب',
  whatsapp_token: 'رمز واتساب',
  display_refresh_seconds: 'ثواني تحديث شاشة العرض',
  display_show_doctor: 'إظهار اسم الطبيب على الشاشة',
  clinic_default_duration: 'مدة الكشف الافتراضية (دقيقة)',
  clinic_allow_overbooking: 'السماح بحجوزات زائدة',
}

const imageSettingHints: Record<string, string> = {
  hospital_logo_url: 'يظهر الشعار في رأس تقارير المختبر.',
  lab_report_header_image_url: 'تظهر أعلى صفحة نتيجة المختبر.',
  lab_report_footer_image_url: 'تظهر أسفل صفحة نتيجة المختبر.',
  lab_report_watermark_image_url: 'تظهر بشكل خفيف في خلفية صفحة نتيجة المختبر.',
}

const imageDisplayModes = [
  { value: 'normal', label: 'عادي' },
  { value: 'wide', label: 'عريض' },
  { value: 'stretch', label: 'متسع' },
]

const tabOrder = ['general', 'finance', 'laboratory']

export function GeneralSettings() {
  const queryClient = useQueryClient()
  const [values, setValues] = useState<Record<string, unknown>>({})
  const [activeGroup, setActiveGroup] = useState<string | null>(null)

  const settingsQuery = useQuery({
    queryKey: ['settings'],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<{ settings: Setting[]; groups: string[] }>>('/settings')
      return data.data.settings
    },
  })

  useEffect(() => {
    if (settingsQuery.data) {
      setValues(Object.fromEntries(settingsQuery.data.map((s) => [s.key, s.value])))
    }
  }, [settingsQuery.data])

  const saveMutation = useMutation({
    mutationFn: async () => {
      const settings = Object.fromEntries(
        (settingsQuery.data ?? []).map((setting) => [
          setting.key,
          {
            value: values[setting.key] ?? null,
            group: setting.group,
            is_public: setting.is_public,
          },
        ]),
      )
      await api.put('/settings', { settings })
    },
    onSuccess: () => {
      toast.success('تم حفظ الإعدادات بنجاح')
      void queryClient.invalidateQueries({ queryKey: ['settings'] })
      void queryClient.invalidateQueries({ queryKey: ['meta'] })
    },
    onError: (error) => toast.error(parseApiError(error).message || 'تعذر حفظ الإعدادات'),
  })

  const grouped = useMemo(() => {
    const map = new Map<string, Setting[]>()
    for (const setting of settingsQuery.data ?? []) {
      const list = map.get(setting.group) ?? []
      list.push(setting)
      map.set(setting.group, list)
    }

    const preferred = [
      'general', 'hospital', 'branding', 'clinics', 'scheduling', 'queues',
      'display', 'patients', 'audit', 'security', 'services', 'whatsapp',
      'finance', 'laboratory',
    ]

    return Array.from(map.entries()).sort(([a], [b]) => {
      const ai = preferred.indexOf(a)
      const bi = preferred.indexOf(b)
      return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi)
    })
  }, [settingsQuery.data])

  if (settingsQuery.isLoading) return <TableSkeleton rows={8} />

  if (!grouped.length) {
    return <div className="card"><EmptyState icon={Settings2} title="لا توجد إعدادات" /></div>
  }

  const availableTabs = tabOrder.filter((tab) => grouped.some(([group]) => group === tab))
  const currentGroup = activeGroup && availableTabs.includes(activeGroup)
    ? activeGroup
    : availableTabs[0] ?? 'general'

  const renderSetting = (setting: Setting) => {
    const label = keyLabels[setting.key] ?? setting.key
    const current = values[setting.key]

    if (setting.key.startsWith('lab_report_') && setting.key.endsWith('_display_mode')) {
      return (
        <Field key={setting.key} label={label}>
          <select
            className="field"
            value={current == null ? 'normal' : String(current)}
            onChange={(event) => setValues((prev) => ({
              ...prev,
              [setting.key]: event.target.value,
            }))}
          >
            {imageDisplayModes.map((mode) => (
              <option key={mode.value} value={mode.value}>{mode.label}</option>
            ))}
          </select>
        </Field>
      )
    }

    if (setting.key === 'hospital_logo_url' || setting.key.endsWith('_image_url')) {
      return (
        <ImageSettingField
          key={setting.key}
          settingKey={setting.key}
          label={label}
          group={setting.group}
          hint={imageSettingHints[setting.key]}
        />
      )
    }

    if (setting.type === 'boolean') {
      return (
        <label key={setting.key} className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-line bg-surface-muted/40 px-3 py-2.5">
          <span className="text-sm font-semibold text-ink">{label}</span>
          <input
            type="checkbox"
            checked={Boolean(current)}
            onChange={(event) => setValues((prev) => ({ ...prev, [setting.key]: event.target.checked }))}
            className="h-4 w-4 accent-scarlet-700"
          />
        </label>
      )
    }

    const isLong = String(setting.key).includes('address') || String(setting.key).includes('notice') || String(setting.key).includes('api_url')
    return (
      <Field key={setting.key} label={label}>
        {isLong ? (
          <Textarea
            value={current == null ? '' : String(current)}
            onChange={(event) => setValues((prev) => ({ ...prev, [setting.key]: event.target.value }))}
          />
        ) : (
          <Input
            type={setting.type === 'integer' || setting.type === 'double' ? 'number' : 'text'}
            value={current == null ? '' : String(current)}
            onChange={(event) => setValues((prev) => ({
              ...prev,
              [setting.key]: setting.type === 'integer' || setting.type === 'double'
                ? Number(event.target.value)
                : event.target.value,
            }))}
          />
        )}
      </Field>
    )
  }

  const mergedGroups = grouped.filter(([group]) => group !== 'finance' && group !== 'laboratory')
  const sectionGroups = currentGroup === 'general' ? mergedGroups : grouped.filter(([group]) => group === currentGroup)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 rounded-2xl border border-line bg-surface p-1.5">
          {availableTabs.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveGroup(tab)}
              className={cn(
                'rounded-xl px-4 py-2 text-xs font-bold transition',
                tab === currentGroup
                  ? 'bg-scarlet-800 text-white shadow-sm'
                  : 'text-ink hover:bg-surface-muted',
              )}
            >
              {tabLabels[tab] ?? tab}
            </button>
          ))}
        </div>

        <Button onClick={() => saveMutation.mutate()} loading={saveMutation.isPending}>
          <Save className="h-4 w-4" /> حفظ الإعدادات
        </Button>
      </div>

      {sectionGroups.map(([group, settings]) => (
        <section key={group} className="card p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-base font-bold text-ink">{groupLabels[group] ?? group}</h2>
            <span className="rounded-md bg-surface-muted px-2 py-0.5 text-[10px] font-black text-ink-subtle">
              {settings.length}
            </span>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {settings.map(renderSetting)}
          </div>
        </section>
      ))}

      {currentGroup === 'finance' ? <FinancialSettings /> : null}
    </div>
  )
}
