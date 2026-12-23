import {useState} from 'react';
import {webPlatform,validatedUnits,type CodePlatform,type UnitSettings} from '@design/inspector';
import styles from './viewer.module.css';

const key='jiezhou.inspect.units.v1';
export function useInspectUnits(){
 const [units,setUnits]=useState(()=>{
  try{return validatedUnits(JSON.parse(localStorage.getItem(key)||'{}'));}catch{return validatedUnits();}
 });
 function change(next:UnitSettings){
  setUnits(next);
  try{localStorage.setItem(key,JSON.stringify(next));}catch{/* private browsing */}
 }
 return {units,change};
}
export function UnitPicker({platform,units,change}:{platform:CodePlatform;units:UnitSettings;change:(u:UnitSettings)=>void}){
 const web=webPlatform(platform);
 if(!web&&platform!=='Android'&&platform!=='iOS')return null;
 const field=!web?'nativeDensity':units.web==='rem'?'remRoot':'rpxScale';
 const label=field==='nativeDensity'?'设计倍率':field==='remRoot'?'根字号':'每 px';
 const suffix=field==='nativeDensity'?'×':field==='remRoot'?'px':'rpx';
 return <div className={styles.unitPicker}>
  {web?<select aria-label="Web 单位" value={units.web} onChange={e=>change({...units,web:e.target.value as UnitSettings['web']})}>
    <option>px</option><option>rem</option><option>rpx</option>
  </select>:<span>{platform==='Android'?'dp / sp':'pt'}</span>}
  {web&&units.web==='px'?<span>设计原值</span>:<label>{label}
   <input type="number" key={field} aria-label={label} min=".01" max="10000" step="any" defaultValue={units[field]}
     onChange={e=>{if(e.target.value&&e.target.validity.valid)change({...units,[field]:Number(e.target.value)});}}
     onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}
     onBlur={e=>{e.currentTarget.value=String(units[field]);}}/>{suffix}
  </label>}
 </div>;
}
