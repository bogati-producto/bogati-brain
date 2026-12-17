export const title='Naranjilla y canguil';
export const quotas={Quito:[40,38,38,35,29],Guayaquil:[35,31,29,29,24],Cuenca:[11,10,10,9,8],Puyo:[6,5,5,4,4]};
export const ranges=['25–29','30–34','35–39','40–44','45–49'];
export const stores=[
 ['Guayaquil','centro-av-del-ejercito',12,'Lunes 17–18'],
 ['Quito','centro-historico',24,'Lunes 17–19'],
 ['Quito','sur-villaflora',24,'Martes 16–18'],
 ['Quito','norte-la-carolina',24,'Miércoles 16–18'],
 ['Quito','norte-la-colon',24,'Miércoles 16–18'],
 ['Guayaquil','sauces-6',24,'Jueves 17–18'],
 ['Quito','norte-u-central',12,'Jueves 14–15'],
 ['Guayaquil','17-y-portete',12,'Viernes 18–19'],
 ['Guayaquil','urdesa',24,'Viernes 20–21'],
 ['Guayaquil','garzo-centro',24,'Sábado 17–19'],
 ['Guayaquil','samanes-4',16,'Sábado 20–21'],
 ['Quito','la-kennedy',24,'Sábado 17–19'],
 ['Cuenca','uncovia',24,'Sábado 16–18'],
 ['Puyo','principal',12,'Sábado 17–18'],
 ['Guayaquil','las-penas',12,'Domingo 16–17'],
 ['Guayaquil','la-alborada-12',24,'Domingo 18–20'],
 ['Quito','centro-san-francisco',24,'Domingo 15–17'],
 ['Quito','sur-chillogallo',12,'Domingo 12–13'],
 ['Quito','sur-caupicho',12,'Domingo 15–16'],
 ['Cuenca','av-simon-bolivar',24,'Domingo 15–17'],
 ['Puyo','el-obrero',12,'Domingo 17–18'],
].map(([city,key,goal,time])=>({city,id:({Quito:'pich-quito-',Guayaquil:'guay-gye-',Cuenca:'azuy-cuenca-',Puyo:'past-puyo-'})[city]+key,goal,time:time+' h'}));
const buy=['¿Comprarías este helado si saliera a la venta?',['Sí, seguro','Tal vez, para variar','No, prefiero los sabores tradicionales']];
const scale=['1','2','3','4','5'];
export const questions={
 4:['Comparando ambas muestras, indica cuál prefieres y en qué medida.',['Prefiero mucho más la Muestra A','Prefiero ligeramente la Muestra A','Me gustan por igual / No noto diferencia','Prefiero ligeramente la Muestra B','Prefiero mucho más la Muestra B']],
 5:['Ya que te gustaron por igual o no notaste diferencia, ¿qué dirías sobre ambas muestras?',['Ambas tienen un sabor y textura muy agradables por igual.','Siento que el sabor y el dulce son prácticamente idénticos.','Ambas me parecieron regulares / les falta algo para destacar.','Me cuesta decidirme entre una y otra.']],
 6:['¿Por qué preferiste esa muestra? (Elige hasta 2 motivos)',['Tiene mejor sabor / sabor más natural','Tiene el punto exacto de dulce','Es más cremoso / tiene mejor textura','Se siente más ligero / menos pesado','Me pareció más innovador o diferente']],
 7:buy,8:['¿Cuánto te gustó esta muestra?',scale],
 9:['¿Qué tanto te gustó el helado sabor a canguil?',['Me disgusta mucho','Me disgusta ligeramente','Ni me gusta ni me disgusta','Me gusta ligeramente','Me gusta mucho']],
 10:buy,11:['¿Cuánto te gustó el helado de canguil?',scale],12:['Déjanos tu comentario (opcional)']
};
export const sequence=a=>[4,...(a[4]===2?[5]:[6,7,8]),9,10,11,12];
export function valid(q,value){
 if(q===12)return value==null||typeof value==='string'&&value.length<=600;
 const choices=q===6?value:[value];
 return Array.isArray(choices)&&choices.length>0&&choices.length<=2&&new Set(choices).size===choices.length&&choices.every(i=>Number.isInteger(i)&&i>=0&&i<questions[q][1].length);
}
