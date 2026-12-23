import type {ReactNode} from 'react';
import brandIcon from '../../../assets/brand/jiezhou/jiezhou-logo-256.png';
const paths:Record<string,ReactNode>={
 foldLayers:<path d="M3 5h9M3 12h9M3 19h9M15 4l3 3 3-3M15 20l3-3 3 3"/>,
 locateLayer:<><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/></>,
 home:<><path d="m3 10 9-7 9 7v10H3Z"/><path d="M9 20v-7h6v7"/></>,
 folder:<path d="M3 6h7l2 3h9v11H3Z"/>,file:<><path d="M5 3h9l5 5v13H5Z"/><path d="M14 3v6h5M8 13h8M8 17h6"/></>,
 users:<><circle cx="9" cy="8" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v2"/></>,
 search:<><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></>,plus:<path d="M12 4v16M4 12h16"/>,
 grid:<><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,
 list:<><path d="M9 5h12M9 12h12M9 19h12M3 5h1M3 12h1M3 19h1"/></>,
 trash:<><path d="M3 6h18M9 3h6M6 6l1 15h10l1-15M10 10v7M14 10v7"/></>,
 upload:<path d="M12 16V3m-5 5 5-5 5 5M4 15v6h16v-6"/>,download:<path d="M12 3v13m-5-5 5 5 5-5M4 16v5h16v-5"/>,
 chevron:<path d="m8 5 7 7-7 7"/>,down:<path d="m6 9 6 6 6-6"/>,back:<path d="m14 5-7 7 7 7"/>,close:<path d="m5 5 14 14M19 5 5 19"/>,
 more:<><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
 bell:<><path d="M5 10a7 7 0 0 1 14 0v5l2 3H3l2-3Z M9 21h6"/></>,
 code:<><path d="m7 7-5 5 5 5M17 7l5 5-5 5M14 3l-4 18"/></>,edit:<><path d="m4 15 12-12 5 5L9 20l-6 1Z M13 6l5 5"/></>,
 clock:<><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,layers:<><path d="m12 3 10 6-10 6L2 9ZM2 15l10 6 10-6"/></>,
 settings:<><circle cx="12" cy="12" r="3"/><path d="m9 3 6 0 1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1Z"/></>,
 frame:<path d="M7 3v18M17 3v18M3 7h18M3 17h18"/>,logout:<><path d="M9 3H3v18h6M8 12h13m-4-4 4 4-4 4"/></>
};
export function UiIcon({name,size=20}:{name:string;size?:number}){return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name]||paths.file}</svg>;}
export function WorkbenchMark({size=30}:{size?:number}){return <img aria-hidden="true" alt="" src={brandIcon} width={size} height={size} draggable={false} style={{display:'block',flexShrink:0,borderRadius:size/4}}/>;}
