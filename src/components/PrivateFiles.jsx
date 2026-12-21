import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {setSecureScreen} from '../services/appIntegration';
import {useApp} from '../state/useApp';
import {fileToStoredDocument,formatBytes} from '../utils/image';
import {receiptLimit} from '../db/attachments';
import {listReceiptFiles,saveReceiptFile,readReceiptFile,removeReceiptFile} from '../db/repo';
import DocumentViewer from './DocumentViewer';

function Preview({doc,close}){
  const ref=useRef(null);
  useEffect(()=>{
    const dialog=ref.current;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  return createPortal(<dialog ref={ref} aria-label="Private receipt" onCancel={close}>
    <DocumentViewer doc={doc} localOnly onClose={close}/>
  </dialog>,document.body);
}
export default function PrivateFiles({id}){
  const {state,set}=useApp();
  const [open,toggle]=useState(false);
  const [files,update]=useState(null);
  const [busy,block]=useState(false);
  const [message,say]=useState('');
  const [doc,preview]=useState(null);
  const picker=useRef(null);
  useEffect(()=>{
    if(!open||state.appLock||state.privacy)return;
    setSecureScreen(true);
    return ()=>{setSecureScreen(false);};
  },[open,state.appLock,state.privacy]);
  useEffect(()=>{
    if(!open)return;
    let active=true;
    listReceiptFiles(id).then(rows=>{if(active)update(rows);}).catch(()=>{if(active)say('Cannot load receipts. Close and retry.');});
    return ()=>{active=false;};
  },[id,open]);
  async function run(fn){
    if(busy)return;
    block(true);say('');
    try{await fn();update(await listReceiptFiles(id));}
    catch{say('Could not access this file. Check storage and retry.');}
    finally{block(false);}
  }
  function attach(e){
    const file=e.target.files?.[0];
    e.target.value='';
    if(!file)return;
    const pdf=file.type==='application/pdf';
    if(!['image/jpeg','image/png','image/webp','application/pdf'].includes(file.type)||file.size>(pdf?3:12)*1024*1024||!file.size){
      say('Choose a JPEG, PNG or WebP up to 12 MB or PDF up to 3 MB.');return;
    }
    run(async()=>{
      if(pdf&&(await file.slice(0,5).text())!=='%PDF-'){say('Invalid PDF header.');return;}
      const stored=await fileToStoredDocument(new File([file],pdf?'Receipt.pdf':'Photo.jpg',{type:file.type}));
      await saveReceiptFile(id,{...stored,name:file.name});
      say('Saved on this device.');
    });
  }
  return <details onToggle={e=>toggle(e.currentTarget.open)}>
    <summary style={{paddingBlock:14}}>Private attachments{files?' · '+files.length:''}</summary>
    {open&&<>
      <p>Device only. Excluded from Budget Tracker backups. Deleting this payment or resetting the app removes these copies. Photos are compressed.</p>
      <input hidden type="file" aria-label="Receipt file" accept="image/jpeg,image/png,image/webp,application/pdf" ref={picker} onChange={attach}/>
      {files?.map(info=><div key={info.key} className="au-actions">
        <button disabled={busy} onClick={()=>run(async()=>{
          const file=await readReceiptFile(id,info);
          preview(file);set({receiptPreview:info.key});
        })}>{info.name} · {formatBytes(Math.round(info.length*0.75))}</button>
        <button disabled={busy} aria-label={'Remove '+info.name} onClick={()=>{
          if(window.confirm('Remove this device copy? The original payment stays.'))run(async()=>{await removeReceiptFile(id,info.key);say('Attachment removed.');});
        }}>Remove</button>
      </div>)}
      <button className="au-btn" disabled={busy||!files||files.length>=receiptLimit} onClick={()=>picker.current.click()}>Attach photo or PDF</button>
      <p role="status">{busy?'Working…':message}</p>
      {files?.length===receiptLimit&&<small>Four attachments saved. Remove one to add another.</small>}
    </>}
    {doc&&doc.key===state.receiptPreview&&<Preview doc={doc} close={()=>{preview(null);set({receiptPreview:null});}}/>}
  </details>;
}
