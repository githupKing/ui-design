import type {PrototypeInteraction} from './types';

type Curve=NonNullable<PrototypeInteraction['bezier']>;
export function motionCurve(action:Partial<PrototypeInteraction>):Curve{
  switch(action.easing){
    case 'linear':return [0,0,1,1];
    case 'ease-in':return [.42,0,1,1];
    case 'ease-out':return [0,0,.58,1];
    case 'spring':return [.3,1.55,.5,1];
    case 'custom':return action.bezier??[.25,.1,.25,1];
    case 'ease-in-out':return [.42,0,.58,1];
    default:return action.transition==='smart'?[1/3,0,2/3,1]:[.25,.1,.25,1];
  }
}

/** Solve x(u) for elapsed time, then evaluate y(u), including overshooting curves. */
export function motionProgress([x1,y1,x2,y2]:Curve,time:number){
  if(time<=0||time>=1)return time<=0?0:1;
  const cubic=(u:number,a:number,b:number)=>3*u*(1-u)*((1-u)*a+u*b)+u*u*u;
  let low=0,high=1,u=time;
  for(let i=0;i<22;i++){
    const x=cubic(u,x1,x2);
    if(Math.abs(x-time)<1e-8)break;
    if(x<time)low=u;else high=u;
    u=(low+high)/2;
  }
  return cubic(u,y1,y2);
}
