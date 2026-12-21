import { useState } from 'react';
import { paired } from '../services/shell.js';
import { colors, fonts } from '../theme/tokens';
import { useApp } from '../state/useApp';
import * as haptics from '../services/haptics';

const ITEMS = [
  ...[['customise','Customise Home'],['calendar','Calendar'],['stories','Monthly recap'],['payday','Payday planner'],['emi','Loans']].map(([key,label])=>({key,label,mono:label.slice(0,2).toUpperCase(),color:colors.primary,tintBg:colors.primaryTint})),
  {key:'inbox',label:'Review inbox',mono:'RI',color:colors.primary,tintBg:colors.primaryTint},
  { key: 'budgets', label: 'Budgets', mono: 'BG', color: colors.primary, tintBg: colors.primaryTint },
  { key: 'csvImport', label: 'Import CSV', mono: 'IN', color: colors.primary, tintBg: colors.primaryTint },
  { key: 'sms', label: 'SMS auto-tracking', mono: 'SM', color: colors.primary, tintBg: colors.primaryTint },
  ...(paired()?[{key:'connections',label:'Connected apps',mono:'CA',color:colors.primary,tintBg:colors.primaryTint}]:[]),
  { key: 'upi', label: 'UPI activity', mono: 'UP', color: colors.primary, tintBg: colors.primaryTint },
  {key:'purchases',label:'Purchases',mono:'PU',color:colors.primary,tintBg:colors.primaryTint},
  {key:'subscriptions',label:'Subscriptions',mono:'SU',color:colors.primary,tintBg:colors.primaryTint},
  { key: 'settings', label: 'Settings', mono: 'ST', color: colors.primary, tintBg: colors.primaryTint },
  { key: 'goals', label: 'Savings goals', mono: 'SG', color: colors.primary, tintBg: colors.primaryTint },
  { key: 'reminders', label: 'Bill reminders', mono: 'BR', color: colors.warning, tintBg: colors.warningTint },
  { key: 'warranty', label: 'Warranties', mono: 'WR', color: '#1E8F72', tintBg: '#1E8F721F' },
  { key: 'envelopes', label: 'Envelopes', mono: 'EV', color: '#5B6B8F', tintBg: '#5B6B8F1F', needsZeroBased: true },
  { key: 'eventBudgets', label: 'Festival & event budgets', mono: 'FB', color: '#8F4D9E', tintBg: '#8F4D9E1F' },
  { key: 'patterns', label: 'Smart patterns', mono: 'SP', color: colors.warning, tintBg: colors.warningTint },
];

const groups={
  'Activity & shopping':['inbox','upi','purchases','stories','patterns'],
  Planning:['budgets','payday','calendar','emi','subscriptions','reminders','goals','eventBudgets','envelopes'],
  'Imports & documents':['connections','sms','csvImport','warranty'],
  Preferences:['customise','settings']
};
export default function HamburgerDrawer() {
  const { state, go, closeMenu } = useApp();
  if (!state.menuOpen) return null;
  return <Explore state={state} go={go} closeMenu={closeMenu} />;
}

function Explore({state, go, closeMenu}) {
  const [query, search] = useState('');
  const items = ITEMS.filter(i => (!i.needsZeroBased || state.zeroBased) &&
    (i.label + ' ' + i.key + ' ' + ({inbox:'correct refund transfer duplicate reversal',purchases:'shopping zepto orders receipt',settings:'appearance theme updates privacy backup',subscriptions:'renewals netflix',upi:'bhim payments',connections:'notifications'}[i.key] || '')).toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 55 }}>
      <div onClick={closeMenu} style={{ position: 'absolute', inset: 0, background: 'rgba(27,31,35,0.4)' }} />
      <div
        style={{
          position: 'absolute',
          top: 0,
          right: 0,
          bottom: 0,
          width: 'min(100%, 440px)',
          overflowY: "auto",
          background: colors.bgApp,
          padding: 'calc(env(safe-area-inset-top, 0px) + 18px) 16px calc(30px + env(safe-area-inset-bottom, 0px))',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          animation: 'slidein 0.22s ease-out',
          boxShadow: '-12px 0 32px rgba(27,31,35,0.18)',
        }}
      >
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}>
          <div style={{ fontFamily: fonts.heading, fontSize: 20, fontWeight: 700 }}>Explore</div>
          <button style={{padding:12,color:colors.primary}} onClick={closeMenu}>Close</button>
        </div>
        <input type="search" className="tool-search" placeholder="Search tools and settings" aria-label="Search tools" value={query} onChange={e=>search(e.target.value)} />
        {!items.length && <p>No matching tools. Try “shopping” or “UPI”.</p>}
        {Object.entries(groups).map(([title,keys])=>{
          const section=keys.map(k=>items.find(i=>i.key===k)).filter(Boolean);
          return section.length?<div key={title} style={{display:'grid',gap:8}}>
          <b style={{marginTop:12}}>{title}</b>
          {section.map((item) => (
          <button
            key={item.key} className="tool-entry"
            onClick={() => { haptics.select(); go(item.key); }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              background: colors.cardSurface,
              border: `1px solid ${colors.cardBorder}`,
              borderRadius: 12,
              padding: '13px 14px',
              cursor: 'pointer',
              textAlign: 'left',
            }}
          >
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: 10,
                background: item.tintBg,
                color: item.color,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontFamily: "'Space Grotesk', sans-serif",
                fontWeight: 700,
                fontSize: 12,
                flexShrink: 0,
              }}
            >
              {item.mono}
            </div>
            <div style={{ flex: 1, fontSize: 14.5, fontWeight: 600 }}>{item.label}</div>
            <div style={{ color: colors.textTertiary, fontWeight: 600 }}>›</div>
          </button>
        ))}</div>:null;})}
        <div style={{ marginTop: 'auto', fontSize: 11.5, color: colors.textTertiary, padding: '0 6px' }}>Budget Tracker · your data stays on this device</div>
      </div>
    </div>
  );
}
