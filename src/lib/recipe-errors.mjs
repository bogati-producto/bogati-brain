
export class RecipeError extends Error {
 constructor(message,status=400,code=null){super(message);this.name='RecipeError';this.status=status;this.code=code;}
}

export const convenioCodeConflict=()=>new RecipeError('Ese código ya está asignado a una Gift Card o un Pick & Gift. Usa un código diferente.',409,'convenios_code_conflict');

export function recipeFailure(error,operation,upstreamRequestId){
 const requestId=crypto.randomUUID();
 const expected=error instanceof RecipeError;
 // Never log bodies, credentials, ingredient data or raw database errors.
 const status=expected?error.status:500;
 const code=expected?(error.code||(status===409?'revision_conflict':'request_rejected')):'unexpected';
 const upstreamId=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(upstreamRequestId||'')?upstreamRequestId:undefined;
 const event=JSON.stringify({scope:'recipes',operation,requestId,status,code,upstreamRequestId:upstreamId});
 if(!expected)console.error(event);
 else if(error.code||status>=500||status===409)console.warn(event);
 return Response.json({error:expected?error.message:'No se pudo completar la operación. Inténtalo de nuevo.',requestId},{status,headers:{'Cache-Control':'no-store','X-Request-Id':requestId}});
}

export async function recipeBody(req,limit=50000){
 const reader=req.body?.getReader();
 if(!reader)throw new RecipeError('Solicitud vacía.');
 const chunks=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();throw new RecipeError('Solicitud demasiado grande.',413);}chunks.push(value);}}
 finally{reader.releaseLock();}
 try{const data=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!data||typeof data!=='object'||Array.isArray(data))throw Error();return data;}
 catch{throw new RecipeError('La solicitud no tiene un formato válido.');}
}
