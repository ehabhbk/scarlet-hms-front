import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select, Textarea } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { parseApiError } from '@/lib/api'
import { pharmacyApi } from '@/lib/pharmacyApi'
import { itemLabel, usePharmacy } from './shared'

export function SaleReturnModal({
  saleId,
  onClose,
}: {
  saleId: number | null
  onClose: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const { locale } = usePharmacy()
  const [reason, setReason] = useState('')
  const [quantities, setQuantities] = useState<Record<number, string>>({})
  const [conditions, setConditions] = useState<Record<number, 'good' | 'damaged' | 'expired'>>({})

  const saleQuery = useQuery({
    queryKey: ['pharmacy', 'sale', saleId],
    queryFn: () => pharmacyApi.sale(saleId!),
    enabled: Boolean(saleId),
  })

  const sale = saleQuery.data ?? null

  const mutation = useMutation({
    mutationFn: () => pharmacyApi.createSaleReturn({
      pharmacy_sale_id: saleId!,
      reason,
      items: (sale?.items ?? [])
        .filter((item) => Number(quantities[item.id] ?? 0) > 0)
        .map((item) => ({
          pharmacy_sale_item_id: item.id,
          quantity: Number(quantities[item.id]),
          condition: conditions[item.id] ?? 'good',
        })),
    }),
    onSuccess: () => {
      toast.success(t('pharmacy.pos.createReturn'))
      queryClient.invalidateQueries({ queryKey: ['pharmacy'] })
      queryClient.invalidateQueries({ queryKey: ['medications'] })
      onClose()
    },
    onError: (error) => toast.error(parseApiError(error).message),
  })

  if (saleId && !sale) {
    return null
  }

  return (
    <Modal
      open={Boolean(saleId)}
      onClose={onClose}
      title={`${t('pharmacy.pos.return')} · ${sale?.sale_number ?? ''}`}
      size="xl"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
          <Button
            loading={mutation.isPending}
            disabled={!reason.trim() || !(sale?.items ?? []).some((item) => Number(quantities[item.id] ?? 0) > 0)}
            onClick={() => mutation.mutate()}
          >
            {t('pharmacy.pos.createReturn')}
          </Button>
        </div>
      }
    >
      {saleQuery.isLoading ? (
        <p className="p-4 text-sm text-ink-muted">{t('common.loading')}</p>
      ) : (
        <div className="space-y-4">
          <div className="table-shell border-0 shadow-none">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t('pharmacy.pos.medication')}</th>
                  <th>{t('pharmacy.pos.returnedQty')}</th>
                  <th>{t('pharmacy.pos.qty')}</th>
                  <th>{t('pharmacy.pos.condition')}</th>
                </tr>
              </thead>
              <tbody>
                {(sale?.items ?? []).map((item) => {
                  const max = Math.max(0, item.quantity - item.returned_quantity)
                  return (
                    <tr key={item.id}>
                      <td className="font-semibold">{itemLabel(item.medication, locale)}</td>
                      <td className="text-xs text-ink-subtle">{max}</td>
                      <td>
                        <Input
                          className="w-24"
                          type="number"
                          step="0.001"
                          min="0"
                          max={max}
                          value={quantities[item.id] ?? '0'}
                          onChange={(e) => setQuantities((prev) => ({ ...prev, [item.id]: e.target.value }))}
                        />
                      </td>
                      <td>
                        <Select
                          className="w-32"
                          value={conditions[item.id] ?? 'good'}
                          onChange={(e) => setConditions((prev) => ({ ...prev, [item.id]: e.target.value as 'good' | 'damaged' | 'expired' }))}
                        >
                          <option value="good">{t('pharmacy.pos.good')}</option>
                          <option value="damaged">{t('pharmacy.pos.damaged')}</option>
                          <option value="expired">{t('pharmacy.pos.expired')}</option>
                        </Select>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <Field label={t('pharmacy.pos.reason')} required>
            <Textarea required value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        </div>
      )}
    </Modal>
  )
}
