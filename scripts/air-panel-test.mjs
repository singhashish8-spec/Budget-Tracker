// Test-only bundle. Keep simulated Android calls outside the production build.
import {build} from 'vite';
import {resolve} from 'node:path';
const entry=resolve('scripts/air-test-entry.jsx');
const fake=resolve('scripts/air-test-adapter.js');
await build({
  publicDir:false,
  define:{"process.env.NODE_ENV":JSON.stringify("production")},
  plugins:[{
    name:'air-test-only',enforce:'pre',
    resolveId(id,importer){
      if(id===entry)return entry;
      if(id==='../services/air.js' && importer?.endsWith('AirPanel.jsx'))return fake;
    },
    load(id){
      if(id===entry)return `
        import {createRoot} from 'react-dom/client';
        import Panel from '../src/screens/AirPanel.jsx';
        import '../src/index.css';
        import '../src/theme/aurora.css';
        createRoot(document.querySelector('main')).render(<Panel/>);
      `;
      if(id===fake || id.endsWith('/src/services/air.js'))return `
        const sample={version:'1.15.0',changes:['Easier receipt search'],size:1572864};
        const state={version:'1.14.0',embedded:'1.14.0',freeMB:100,restartSupported:!location.search};
        export const air={status:async()=>({...state}),restart:async({version})=>{window.restart=version}};
        export async function previewAir(){return sample}
        export async function downloadAir(selection){window.download=selection.version;state.next=selection.version}
      `;
    }
  }],
  build:{outDir:process.argv[2],lib:{entry,formats:['es'],fileName:'panel',cssFileName:'panel'}}
});
