import type {Point} from '@design/editor-core';

/** Constrain before snapping so candidates use the locked position, and preserve that axis afterwards. */
export function dragDelta(delta:Point,constrain:boolean,snap?:(delta:Point,locked?:'x'|'y')=>Point):Point{
  const locked=constrain?(Math.abs(delta.x)>Math.abs(delta.y)?'y':'x'):undefined;
  const value=locked?{...delta,[locked]:0}:{...delta};
  const result=snap?snap(value,locked):value;
  return locked?{...result,[locked]:0}:result;
}
