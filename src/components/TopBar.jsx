import {useApp} from '../state/useApp';
import * as haptics from '../services/haptics';

export default function TopBar(){
  const {state,openMenu}=useApp();
  if(state.processing)return null;
  return <button type="button" className="page-menu" aria-label="Open menu"
    aria-haspopup="dialog" aria-expanded={state.menuOpen}
    onClick={()=>{haptics.tap();openMenu();}}>
    <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
      <circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/>
    </svg>
  </button>;
}

export function PageHeader({title,back}){
  return <header className="page-title">
    {back&&<button type="button" aria-label="Back" onClick={back}>
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none">
        <path d="M15 5l-7 7 7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    </button>}
    <h2>{title}</h2>
    <TopBar/>
  </header>;
}
