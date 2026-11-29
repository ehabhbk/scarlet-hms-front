import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ImagePlus, Trash2, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/Button'
import { Field } from '@/components/ui/Field'
import { api, parseApiError } from '@/lib/api'
import type { ApiEnvelope, Setting } from '@/lib/types'

type Props = {
  settingKey: string
  label: string
  group: string
  hint?: string
}

export function ImageSettingField({ settingKey, label, group, hint }: Props) {
  const queryClient = useQueryClient()
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)

  const settingsQuery = useQuery({
    queryKey: ['settings'],
    queryFn: async () => {
      const { data } = await api.get<ApiEnvelope<{ settings: Setting[] }>>('/settings')
      return data.data.settings
    },
  })

  const setting = settingsQuery.data?.find((item) => item.key === settingKey)
  const url = typeof setting?.value === 'string' && setting.value.trim() ? setting.value : ''

  const persist = async (value: string | null) => {
    await api.put('/settings', {
      settings: {
        [settingKey]: {
          value,
          group: setting?.group ?? group,
          is_public: setting?.is_public ?? true,
        },
      },
    })
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['settings'] }),
      queryClient.invalidateQueries({ queryKey: ['meta'] }),
    ])
  }

  const upload = async () => {
    if (!file) return
    setBusy(true)
    try {
      const form = new FormData()
      form.append('key', settingKey)
      form.append('file', file)

      const { data } = await api.post<ApiEnvelope<{ url: string }>>('/settings/assets', form)
      await persist(data.data.url)
      setFile(null)
      toast.success('تم رفع الصورة وحفظها')
    } catch (error) {
      toast.error(parseApiError(error).message || 'تعذر رفع الصورة')
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!url) return
    setBusy(true)
    try {
      await persist(null)
      toast.success('تمت إزالة الصورة')
    } catch (error) {
      toast.error(parseApiError(error).message || 'تعذر إزالة الصورة')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Field label={label} hint={hint}>
      <div className="space-y-2">
        <div className="flex min-h-28 items-center justify-center overflow-hidden rounded-xl border border-line bg-surface-sunken/60 p-2">
          {url ? (
            <img
              src={url}
              alt={label}
              className="max-h-28 max-w-full object-contain"
            />
          ) : (
            <div className="flex flex-col items-center gap-1 text-ink-subtle">
              <ImagePlus className="h-6 w-6" />
              <span className="text-[11px]">لا توجد صورة مرفوعة</span>
            </div>
          )}
        </div>
        <input
          id={`image-setting-${settingKey}`}
          type="file"
          accept="image/*"
          className="field h-auto py-1.5 text-xs"
          disabled={busy}
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="secondary"
            loading={busy}
            disabled={!file}
            onClick={() => void upload()}
          >
            <Upload className="h-4 w-4" /> رفع الصورة
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={busy || !url}
            onClick={() => void remove()}
          >
            <Trash2 className="h-4 w-4" /> إزالة
          </Button>
        </div>
      </div>
    </Field>
  )
}
