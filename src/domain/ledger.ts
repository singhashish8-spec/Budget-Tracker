// All amounts are integer paise. A negative card balance represents debt.
type Account = { id: string, kind: 'cash' | 'card', opening: number }
type Entry = { id: string, account: string, amount: number } & (
  { kind: 'purchase' | 'income' } |
  { kind: 'transfer', to: string } |
  { kind: 'refund' | 'reversal', original: string }
)

export function checked(value: number) {
  if (!Number.isSafeInteger(value)) throw new RangeError('Expected safe integer paise')
  return value
}

export function reconcile(accounts: readonly Account[], posted: readonly Entry[]) {
  const balances = new Map<string, number>()
  for (const a of accounts) {
    if (!a.id.trim() || balances.has(a.id) || !['cash','card'].includes(a.kind)) throw Error('Invalid account')
    balances.set(a.id, checked(a.opening))
  }
  const move = (id: string, delta: number) => {
    if (!balances.has(id)) throw Error('Unknown account')
    balances.set(id, checked(balances.get(id)! + delta))
  }
  const entries = new Map<string, Entry>()
  for (const item of posted) {
    if (!item.id.trim() || checked(item.amount) <= 0) throw Error('Invalid posting')
    const old = entries.get(item.id)
    if (old && (old.kind !== item.kind || old.account !== item.account || old.amount !== item.amount ||
      ('to' in old && (!('to' in item) || old.to !== item.to)) ||
      ('original' in old && (!('original' in item) || old.original !== item.original)))) throw Error('Conflicting posting')
    entries.set(item.id, item)
  }
  let expense = 0, income = 0
  const returned = new Map<string, number>()
  for (const item of entries.values()) {
    const { account, amount } = item
    switch (item.kind) {
      case 'purchase':
        move(account, -amount)
        expense = checked(expense + amount)
        break
      case 'income':
        move(account, amount)
        income = checked(income + amount)
        break
      case 'transfer':
        if (item.to === account) throw Error('Self transfer')
        move(account, -amount)
        move(item.to, amount)
        break
      case 'refund':
      case 'reversal': {
        const original = entries.get(item.original)
        if (original?.kind !== 'purchase') throw Error('Missing purchase')
        const total = checked((returned.get(original.id) ?? 0) + amount)
        if (total > original.amount || (item.kind === 'reversal' &&
          (amount !== original.amount || original.account !== account))) throw Error('Invalid correction')
        returned.set(original.id, total)
        move(account, amount)
        expense = checked(expense - amount)
        break
      }
      default: throw Error('Unknown posting')
    }
  }
  let cash = 0, liability = 0
  for (const a of accounts) {
    const balance = balances.get(a.id)!
    if (a.kind === 'cash') cash = checked(cash + balance)
    else liability = checked(liability + Math.max(0, -balance))
  }
  return { balances, cash, liability, expense, income }
}
