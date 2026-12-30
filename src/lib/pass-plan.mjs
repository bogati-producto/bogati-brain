export function passPlan({start,end,total,limit,expire}){
 const valid=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\d$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x
 if(!valid(start)||!valid(end))return {error:'Completa las fechas de inicio y fin.'}
 if(end<start)return {error:'La fecha final debe ser igual o posterior al inicio.'}
 const days=(Date.parse(end)-Date.parse(start))/86400000+1
 if(!Number.isSafeInteger(total)||total<1||total>10000)return {error:'Indica entre 1 y 10.000 consumos enteros por tarjeta.'}
 if(!Number.isSafeInteger(limit)||limit<1||limit>total)return {error:'El máximo diario debe ser un número entero entre 1 y '+total+'.'}
 const capacity=days*limit,needed=Math.ceil(total/limit)
 const target=new Date(Date.parse(start)+(needed-1)*86400000).toISOString().slice(0,10)
 const summary=days+' días de vigencia · '+total+' consumos · Máximo '+limit+' al día'
 const extra=days-needed
 if(total>capacity)return {summary,capacity,target,error:'En este período caben '+capacity+' consumos. Para entregar '+total+' necesitas al menos '+needed+' días.'}
 const message=expire?(extra?'Puedes dejar pasar '+extra+(extra===1?' día':' días')+' sin perder consumos. ':'')+'Cada noche vence el saldo que ya no puedas usar en los días restantes.':'El saldo se conserva hasta el vencimiento. El máximo diario no se acumula.'
 return {summary,capacity,target,message}
}
