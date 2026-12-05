// Worklist-style radiology and ultrasound results workspace.
import { useSearchParams } from 'react-router-dom'
import { RadiologyResultsWorkspace } from '@/components/radiology/RadiologyResultsWorkspace'

export function RadiologyPage() {
  const [params] = useSearchParams()
  const section = params.get('section')
  const mode = section === 'ultrasound' ? 'ultrasound' : section === 'radiology' ? 'radiology' : 'all'
  return <RadiologyResultsWorkspace mode={mode} />
}
