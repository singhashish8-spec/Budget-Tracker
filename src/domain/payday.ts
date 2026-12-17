import { checked } from './ledger.ts'

type Hold = { id: string, kind: 'commitment' | 'savings' | 'buffer', outstanding: number, due?: string }
type Inputs = {
  today: string, payday: string | null, reconciled: string | null,
  cash: number | null, review: number | null, holds: readonly Hold[] | null
}

function day(date: string) {
  const time = Date.parse(date + 'T00:00:00Z')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(time) ||
      new Date(time).toISOString().slice(0,10) !== date) throw Error('Invalid calendar day')
  return time / 86400000
}

// Require same-day confirmation until an account-specific freshness policy exists.
// Each hold has one stable obligation ID, even when shown in several envelopes.
export function paydayPlan({ today, payday, reconciled, cash, review, holds }: Inputs) {
  const now = day(today)
  const pending = (reason: string) => ({ reason, reconciled, review, available: null })
  if (payday === null || cash === null || review === null || holds === null) return pending('missing')
  if (checked(review) < 0) throw Error('Invalid review amount')
  const days = day(payday) - now
  if (days <= 0) return pending('confirm next payday')
  if (reconciled !== today || review > 0) return pending('reconcile')
  const unique = new Map<string, Hold>()
  for (const h of holds) {
    if (!h.id.trim() || checked(h.outstanding) < 0 || !['commitment','savings','buffer'].includes(h.kind)) throw Error('Invalid hold')
    if (h.kind === 'commitment' && !h.due) return pending('missing due date')
    if (h.kind !== 'commitment' && h.due !== undefined) throw Error('Unexpected due date')
    const old = unique.get(h.id)
    if (old && (h.outstanding !== old.outstanding || h.kind !== old.kind || h.due !== old.due)) return pending('conflicting hold')
    unique.set(h.id, h)
  }
  const deductions = [...unique.values()].filter(h => (!h.due || day(h.due) < now + days) && h.outstanding > 0)
  const available = deductions.reduce((sum, h) => checked(sum - h.outstanding), checked(cash))
  return { available, days, deductions, cash, reconciled, review, shortfall: Math.max(0, -available) }
}
