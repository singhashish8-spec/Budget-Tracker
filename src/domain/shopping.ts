import { checked } from './ledger.ts'

type Order = { id: string, merchant: string, alias: string, reference: string }
type Event = { id: string, order: string, at: number, source: 'invoice' | 'notification' | 'manual',
  status: 'ordered' | 'shipped' | 'delivered' | 'cancelled' | 'returned' }
type Payment = { id: string, kind: 'debit' | 'credit', amount: number }
type Link = { id: string, payment: string, order: string, amount: number, refund?: string }
type Claim = { id: string, order: string, amount: number, state: 'requested' | 'approved' | 'declined' | 'store-credit' }
type Evidence = { orders: Order[], events: Event[], payments: Payment[], links: Link[], claims: Claim[] }
function distinct<T extends {id:string}>(records: T[]) {
  const result = new Map<string,T>()
  for (const r of records) {
    const old = result.get(r.id)
    if (!r.id.trim() || (old && (Object.keys(old).length !== Object.keys(r).length ||
        Object.keys(r).some(k => old[k as keyof T] !== r[k as keyof T])))) throw Error('Conflicting evidence')
    result.set(r.id,r)
  }
  return result
}
function positive(n:number) {
  if (checked(n) <= 0) throw Error('Invalid amount')
  return n
}

// Pure projection of one consent-filtered snapshot. Payments must already be
// confirmed ledger movements. Never infer a link from an amount or a timestamp.
export function shoppingReview(selected: ReadonlySet<string>, data: Evidence) {
  const rows = new Map<string, {order:Order, events:Event[], links:Link[], paid:number,
    credited:number, pending:number, storeCredit:number}>()
  const references = new Set<string>()
  for (const order of distinct(data.orders).values()) {
    if (!selected.has(order.merchant)) continue
    const identity = JSON.stringify([order.merchant,order.alias,order.reference])
    if (!order.reference.trim() || !order.alias.trim() || references.has(identity)) throw Error('Check order identity')
    references.add(identity)
    rows.set(order.id,{order,events:[],links:[],paid:0,credited:0,pending:0,storeCredit:0})
  }
  for (const e of distinct(data.events).values()) {
    if (checked(e.at) < 0) throw Error('Invalid timestamp')
    rows.get(e.order)?.events.push(e)
  }
  const payments = distinct(data.payments)
  const claims = distinct(data.claims)
  for (const c of claims.values()) {
    const row = rows.get(c.order)
    if (!row) continue
    positive(c.amount)
    if (c.state === 'store-credit') row.storeCredit = checked(row.storeCredit + c.amount)
    else if (c.state === 'approved' || c.state === 'requested') row.pending = checked(row.pending + c.amount)
    else if (c.state !== 'declined') throw Error('Invalid claim')
  }
  const used = new Map<string,number>(), refunded = new Map<string,number>()
  for (const link of distinct(data.links).values()) {
    const row = rows.get(link.order)
    if (!row) continue
    const payment = payments.get(link.payment)
    const sum = checked((used.get(link.payment) ?? 0) + positive(link.amount))
    if (!payment || sum > positive(payment.amount)) throw Error('Check payment allocation')
    used.set(link.payment,sum)
    if (payment.kind === 'debit' && link.refund === undefined) row.paid = checked(row.paid + link.amount)
    else if (payment.kind === 'credit' && link.refund) {
      const claim = claims.get(link.refund)
      const total = checked((refunded.get(link.refund) ?? 0) + link.amount)
      if (!claim || claim.order !== link.order || !['approved','requested'].includes(claim.state) ||
          total > claim.amount) throw Error('Check refund allocation')
      refunded.set(link.refund,total)
      row.pending -= link.amount
      row.credited = checked(row.credited + link.amount)
    } else throw Error('Check payment direction')
    row.links.push(link)
  }
  return [...rows.values()].map(row => {
    row.events.sort((a,b) => b.at - a.at)
    const latest = row.events[0]
    const ambiguous = row.events.some(e => e.at === latest.at && e.status !== latest.status)
    const net = row.paid - row.credited
    return {...row, status: ambiguous ? 'review' : latest?.status ?? 'unknown',
      net: net < 0 ? null : net, needsReview: ambiguous || net < 0 || row.storeCredit > net || row.pending > net - row.storeCredit}
  })
}
