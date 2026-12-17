export function questionStats(q,entries){
 const rows=entries.filter(e=>!e.cancelled);
 const reached=rows.filter(e=>Object.hasOwn(e.answers,q.id));
 const values=reached.map(e=>e.answers[q.id]).filter(v=>v!=null&&v!==''&&(!Array.isArray(v)||v.length));
 const total=values.length;
 const base={total,skipped:rows.length-reached.length,blank:reached.length-total};
 if(q.type==='text')return {...base,comments:values};
 if(q.type==='number'){
  const numbers=values.map(Number);
  return {...base,average:total?numbers.reduce((a,b)=>a+b,0)/total:null,
   bars:[...new Set(numbers)].sort((a,b)=>a-b).map(n=>({label:String(n),count:numbers.filter(x=>x===n).length}))};
 }
 const counts=q.options.map(()=>0);
 for(const value of values)for(const i of new Set([value].flat()))counts[i]++;
 const scale=q.type==='single'&&q.options.length>1&&q.options.every((x,i)=>String(i+1)===x);
 return {...base,scale,average:scale&&total?counts.reduce((sum,n,i)=>sum+n*(i+1),0)/total:null,
  bars:q.options.map((label,i)=>({label,count:counts[i]}))};
}
