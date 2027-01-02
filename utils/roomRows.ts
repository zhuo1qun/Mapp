type Row={id:string;name:string;owner:boolean;createdAt?:number;notesCount?:number};
const key='mapp.roomRows.v1';
let rows:Row[]=[];
try {
  const value=JSON.parse(localStorage.getItem(key)||'[]');
  if(Array.isArray(value)) rows=value.filter(v=>typeof v?.id==='string'&&typeof v.name==='string');
} catch {}
const listeners=new Set<()=>void>();
export function subscribeRooms(fn:()=>void){listeners.add(fn);return ()=>{listeners.delete(fn)}}
export const readRooms=()=>rows;
export function updateRoomRow(id:string,room?:Row & {points:readonly unknown[]}){
  const createdAt=rows.find(r=>r.id===id)?.createdAt ?? Date.now();
  rows=rows.filter(r=>r.id!==id);
  if(room)rows.unshift({id,createdAt,name:room.name,owner:room.owner,notesCount:room.points.length});
  try{localStorage.setItem(key,JSON.stringify(rows))}catch{}
  listeners.forEach(fn=>fn());
}
