import {useEffect, useRef, useState} from 'react';
import SearchResults from './SearchResults';
import {paired} from '../services/shell.js';
import {useApp} from '../state/useApp';
import * as haptics from '../services/haptics';
import {Icon} from './ui';

const groups = [
  ['Track', [
    ['inbox','Review inbox','check','correct refund transfer duplicate reversal'],
    ['upi','UPI activity','bank','bhim payments gpay phonepe paytm'],
    ['purchases','Purchases','box','shopping orders zepto amazon flipkart blinkit receipt'],
    ['subscriptions','Subscriptions','calendar','renewals netflix prime hotstar drama'],
    ['reminders','Bill reminders','receipt','due dates'],
    ['warranty','Warranties','shield','documents']
  ]],
  ['Plan', [
    ['budgets','Budgets','pie'], ['payday','Payday planner','cash','salary'],
    ['emi','Loans','coin','emi history'], ['goals','Savings goals','forecast'],
    ['calendar','Calendar','calendar'], ['envelopes','Envelopes','box'],
    ['eventBudgets','Festival & event budgets','people']
  ]],
  ['Understand', [
    ['stories','Monthly recap','doc'], ['patterns','Smart patterns','trendUp']
  ]],
  ['Import & connect', [
    ['connections','Connected apps','grid','notifications permissions capture'],
    ['sms','SMS auto-tracking','receipt','messages'], ['csvImport','Import CSV','clip','statements']
  ]],
  ['Preferences', [
    ['customise','Customise Home','home','shortcuts'],

  ]]
];

export default function HamburgerDrawer(){
  const {state, go, closeMenu}=useApp();
  if(!state.menuOpen)return null;
  return <Explore privateMode={state.privacy} zeroBased={state.zeroBased} go={go} closeMenu={closeMenu}/>;
}

function Explore({privateMode,zeroBased,go,closeMenu}){
  const [query,search]=useState('');
  const dialog=useRef(null);
  const list=useRef(null);
  useEffect(()=>{
    const node=dialog.current;
    node.showModal();
    return ()=>node.close();
  },[]);
  const settingsMatch=query.trim() && 'settings appearance theme updates privacy backup restore'.includes(query.trim().toLowerCase());
  const visible=groups.map(([label,tools])=>[label,tools.filter(([key,name,,aliases=''])=>
    (key!=='connections'||paired()) && (key!=='envelopes'||zeroBased) &&
    [label,key,name,aliases].join(' ').toLowerCase().includes(query.trim().toLowerCase())
  )]).filter(([,tools])=>tools.length);
  return <dialog ref={dialog} className="explore-sheet" aria-labelledby="explore-title"
    onCancel={e=>{e.preventDefault();closeMenu();}}
    onClick={e=>{if(e.target===dialog.current)closeMenu();}}>
    <div className="explore-body">
      <div className="explore-title">
        <h2 id="explore-title">Explore</h2>
        <button className="explore-settings" onClick={()=>{haptics.select();go('settings');}}>Settings</button>
        <button aria-label="Close" onClick={closeMenu}>×</button>
      </div>
      <input type="search" className="tool-search" placeholder={privateMode?'Find a tool or setting':'Search payments, items or tools'} aria-label="Search tools"
        value={query} onChange={e=>{search(e.target.value);list.current.scrollTop=0;}}/>
      <div ref={list} className="explore-scroll">
        {settingsMatch&&<button className="tool-entry" onClick={()=>go('settings')}><Icon name="wrench"/>Open settings</button>}
        {!privateMode&&query.trim()&&<SearchResults query={query}/>}{!visible.length&&!settingsMatch&&privateMode&&<p role="status">No matching tools. Try “shopping” or “UPI”.</p>}
        {visible.map(([label,tools])=><section key={label}>
          <h3>{label}</h3>
          <div className="explore-grid">{tools.map(([key,name,icon])=>
            <button key={key} className="tool-entry" onClick={()=>{haptics.select();go(key);}}>
              <Icon name={icon} size={20}/><span>{name}</span>
            </button>)}</div>
        </section>)}
      </div>
    </div>
  </dialog>;
}
