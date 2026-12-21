import { enteredRupees } from '../domain/money.ts';
import { useState } from 'react';
import { colors, tint } from '../theme/tokens';
import { useApp } from '../state/useApp';
import Sheet from './Sheet';
import { globalBudgetWarning, largePurchaseWarning } from '../state/selectors';
import { fmt } from '../utils/currency';
import { payCycleWindow } from '../utils/date';
import * as haptics from '../services/haptics';
import { Icon } from './ui';

// Hand-entered transactions. Cash never generates an SMS, so without this
// there was no way to record it at all — money simply left the picture. Also
// covers anything SMS tracking can't see (RCS bank alerts, for instance).

const METHODS = [
  { key: 'cash', label: 'Cash' },
  { key: 'upi', label: 'UPI' },
  { key: 'card', label: 'Card' },
  { key: 'bank', label: 'Bank' },
];

function todayInputValue(d = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export default function AddTransactionSheet() {
  const { state, set, addManualTransaction } = useApp();
  const [type, setType] = useState(state.addKind||'expense');
  const [amount, setAmount] = useState('');
  const [name, setName] = useState('');
  const [method, setMethod] = useState('cash');
  const [when, setWhen] = useState(todayInputValue());
  const [cat, setCat] = useState(null);
  const [note, setNote] = useState('');
  const [warranty, setWarranty] = useState('');
  const [business, setBusiness] = useState(false);
  const [gst, setGst] = useState('');
  const [saving, setSaving] = useState(false);

  if (!state.addSheetOpen) return null;

  const close = () => set({ addSheetOpen: false });
  const amountNum = enteredRupees(amount);
  const valid = amountNum > 0;
  const income = type === 'income';

  const cycle = payCycleWindow(state.salaryDay);
  const budgetWarn = globalBudgetWarning(state.txns, state.budgets, cycle);
  // A single big spend triggers cooling-off even with no budgets set — this is
  // the impulse-buy moment for most people.
  const bigWarn = largePurchaseWarning(amountNum, state.impulseThreshold);

  const save = async () => {
    if (!valid || saving) return;
    setSaving(true);
    try {
      const picked = new Date(`${when}T12:00:00`);
      const isToday = when === todayInputValue();
      const occurredAt = isToday ? Date.now() : picked.getTime();
      await addManualTransaction({
        merchant: name.trim() || (income ? 'Cash received' : 'Cash payment'),
        amount: amountNum,
        type,
        method,
        cat,
        note: note.trim() || null,
        occurredAt,
        warranty_months: !income && warranty.trim() ? parseInt(warranty, 10) : null,
        business,
        gst_rate: business && gst.trim() ? parseInt(gst, 10) : null,
      });
      // No haptic here: addManualTransaction confirms with a toast, and the
      // toast now carries the success haptic. Firing one here too double-buzzed
      // the app's single most common commit.
      setAmount(''); setName(''); setNote(''); setCat(null); setWarranty(''); setBusiness(false); setGst('');
      setWhen(todayInputValue()); setType('expense'); setMethod('cash');
      close();
    } finally {
      setSaving(false);
    }
  };

  // Frozen header: the direction toggle + the amount — the primary input, kept
  // in view while the details below scroll.
  const header = (
    <>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        {[{ key: 'expense', label: 'I spent' }, { key: 'income', label: 'I received' }].map((o) => (
          <button
            key={o.key}
            onClick={() => { haptics.select(); setType(o.key); }}
            style={{ flex: 1, padding: '11px 8px', borderRadius: 14, fontSize: 14.5, fontWeight: 600, cursor: 'pointer', background: type === o.key ? colors.primary : colors.cardSurface, color: type === o.key ? colors.onPrimary : colors.textSecondary, border: `1px solid ${type === o.key ? 'transparent' : colors.cardBorder}` }}
          >
            {o.label}
          </button>
        ))}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: colors.cardSurface, border: `1px solid ${colors.cardBorder}`, borderRadius: 12, padding: '13px 16px' }}>
        <span style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 26, fontWeight: 700, color: income ? colors.primary : colors.ink }}>₹</span>
        <input
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))}
          inputMode="decimal"
          autoFocus
          placeholder="0"
          style={{ flex: 1, background: 'transparent', border: 'none', outline: 'none', fontFamily: "'Space Grotesk', sans-serif", fontSize: 30, fontWeight: 700, color: income ? colors.primary : colors.ink, minWidth: 0 }}
        />
      </div>
    </>
  );

  const footer = (
    <div style={{ display: 'flex', gap: 8 }}>
      <button onClick={close} style={{ flex: 1, background: colors.cardSurface, border: `1px solid ${colors.cardBorder}`, color: colors.textSecondary, borderRadius: 100, padding: 14, fontSize: 15, fontWeight: 600, cursor: 'pointer' }}>
        Cancel
      </button>
      <button
        onClick={save}
        disabled={!valid || saving}
        style={{ flex: 2, background: valid ? colors.primary : colors.track, color: colors.onPrimary, borderRadius: 100, padding: 14, fontSize: 15, fontWeight: 600, cursor: valid ? 'pointer' : 'default', opacity: saving ? 0.6 : 1 }}
      >
        {saving ? 'Saving…' : income ? 'Add money in' : 'Add spend'}
      </button>
    </div>
  );

  return (
    <Sheet onClose={close} header={header} footer={footer}>
      {!income && bigWarn && (
        <div style={{ background: colors.dangerTint, border: `1px solid ${colors.dangerBorder}`, borderRadius: 14, padding: '12px 14px', marginBottom: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Icon name="warning" size={17} style={{ color: colors.danger }} />
            <div style={{ fontSize: 13.5, fontWeight: 700, color: colors.dangerDark }}>Cooling Off Warning</div>
          </div>
          <div style={{ fontSize: 12.5, color: colors.dangerDark, lineHeight: 1.4 }}>
            This is a big one — <strong>{fmt(bigWarn.amount)}</strong> is over your <strong>{fmt(bigWarn.threshold)}</strong> think-twice limit. Sleep on it if you can; is this a need or a want?
          </div>
        </div>
      )}
      {!income && !bigWarn && budgetWarn && (
        <div style={{ background: colors.dangerTint, border: `1px solid ${colors.dangerBorder}`, borderRadius: 14, padding: '12px 14px', marginBottom: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Icon name="warning" size={17} style={{ color: colors.danger }} />
            <div style={{ fontSize: 13.5, fontWeight: 700, color: colors.dangerDark }}>Cooling Off Warning</div>
          </div>
          <div style={{ fontSize: 12.5, color: colors.dangerDark, lineHeight: 1.4 }}>
            You have used <strong>{budgetWarn.pct}%</strong> of your total budget for this cycle. Are you sure this is a necessary purchase?
          </div>
        </div>
      )}
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder={income ? 'Who from? (optional)' : 'What was it for? (optional)'}
        style={{ width: '100%', background: colors.cardSurface, border: `1px solid ${colors.cardBorder}`, borderRadius: 100, padding: '12px 16px', fontSize: 14.5, color: colors.ink, marginBottom: 14 }}
      />

      <div style={{ fontSize: 12, fontWeight: 600, letterSpacing: 1.2, textTransform: 'uppercase', color: colors.textSecondary, marginBottom: 8 }}>
        {income ? 'Received as' : 'Paid with'}
      </div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
        {METHODS.map((m) => (
          <button
            key={m.key}
            onClick={() => { haptics.select(); setMethod(m.key); }}
            style={{ flex: 1, padding: '10px 4px', borderRadius: 100, fontSize: 13, fontWeight: 600, cursor: 'pointer', background: method === m.key ? colors.primary : colors.cardSurface, color: method === m.key ? colors.onPrimary : colors.textSecondary, border: `1px solid ${method === m.key ? 'transparent' : colors.cardBorder}` }}
          >
            {m.label}
          </button>
        ))}
      </div>

      <div style={{ fontSize: 12, fontWeight: 600, letterSpacing: 1.2, textTransform: 'uppercase', color: colors.textSecondary, marginBottom: 8 }}>When</div>
      <input
        type="date"
        value={when}
        max={todayInputValue()}
        onChange={(e) => setWhen(e.target.value)}
        style={{ width: '100%', background: colors.cardSurface, border: `1px solid ${colors.cardBorder}`, borderRadius: 100, padding: '12px 16px', fontSize: 14.5, color: colors.ink, marginBottom: 14 }}
      />

      <div style={{ fontSize: 12, fontWeight: 600, letterSpacing: 1.2, textTransform: 'uppercase', color: colors.textSecondary, marginBottom: 8 }}>
        Category <span style={{ textTransform: 'none', letterSpacing: 0, fontWeight: 400 }}>— optional, you can set it later</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 14 }}>
        {state.categories
          .filter((c) => (income ? true : c.id !== 'income') && !state.disabledCats.includes(c.id))
          .map((c) => (
            <button
              key={c.id}
              onClick={() => { haptics.select(); setCat(cat === c.id ? null : c.id); }}
              style={{ display: 'flex', alignItems: 'center', gap: 9, background: colors.cardSurface, border: `1px solid ${cat === c.id ? colors.primary : colors.cardBorder}`, borderRadius: 14, padding: '10px 11px', cursor: 'pointer', textAlign: 'left' }}
            >
              <div style={{ width: 26, height: 26, borderRadius: 8, background: tint(c.color), color: c.color, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'Space Grotesk', sans-serif", fontWeight: 700, fontSize: 10.5, flexShrink: 0 }}>
                {c.mono}
              </div>
              <div style={{ fontSize: 13, fontWeight: 500 }}>{c.label}</div>
            </button>
          ))}
      </div>

      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Add a note (optional)"
        style={{ width: '100%', background: colors.cardSurface, border: `1px solid ${colors.cardBorder}`, borderRadius: 100, padding: '12px 16px', fontSize: 14.5, color: colors.ink, marginBottom: 14 }}
      />
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: business ? colors.primaryTint : colors.cardSurface, border: `1px solid ${business ? colors.primary : colors.cardBorder}`, borderRadius: 14, padding: '11px 14px', marginBottom: 14, cursor: 'pointer' }} onClick={() => setBusiness((b) => !b)}>
        <div style={{ width: 20, height: 20, borderRadius: 6, flexShrink: 0, background: business ? colors.primary : 'transparent', border: `1.5px solid ${business ? colors.primary : colors.cardBorder}`, color: colors.onPrimary, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700 }}>
          {business ? '✓' : ''}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 600 }}>Business / side hustle</div>
          <div style={{ fontSize: 11.5, color: colors.textTertiary }}>Keeps it out of household totals, and ready for tax time</div>
        </div>
      </div>
      {business && !income && (
        <input
          value={gst}
          onChange={(e) => setGst(e.target.value.replace(/[^\d]/g, ''))}
          inputMode="numeric"
          placeholder="GST % on this bill (optional, e.g. 18)"
          style={{ width: '100%', background: colors.cardSurface, border: `1px solid ${colors.cardBorder}`, borderRadius: 100, padding: '12px 16px', fontSize: 14.5, color: colors.ink, marginBottom: 14 }}
        />
      )}

      {!income && (
        <>
          <div style={{ fontSize: 12, fontWeight: 600, letterSpacing: 1.2, textTransform: 'uppercase', color: colors.textSecondary, marginBottom: 8 }}>
            Warranty <span style={{ textTransform: 'none', letterSpacing: 0, fontWeight: 400 }}>— optional</span>
          </div>
          <input
            value={warranty}
            onChange={(e) => setWarranty(e.target.value.replace(/[^\d]/g, ''))}
            inputMode="numeric"
            placeholder="Duration in months (e.g. 12)"
            style={{ width: '100%', background: colors.cardSurface, border: `1px solid ${colors.cardBorder}`, borderRadius: 100, padding: '12px 16px', fontSize: 14.5, color: colors.ink, marginBottom: 14 }}
          />
        </>
      )}
    </Sheet>
  );
}
