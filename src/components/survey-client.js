export async function send(action,params={}){
 const external=['age','monitor','monitorLogin','login','logout','status','start','finish','cancel'].includes(action);
 const res=await fetch(external?'/api/encuestas':'/api/recipes/encuestas',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...(external?{uid:new URLSearchParams(location.search).get('campaña')||'testeo'}:{}),...params,action})});
 const data=await res.json();
 if(!res.ok)throw Object.assign(new Error(data.error),{status:res.status});
 return data;
}
