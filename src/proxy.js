import {NextResponse} from 'next/server'
import {giftHost} from './lib/pass-host.mjs'

export function proxy(req){
 if(!giftHost(req.headers.get('host')))return NextResponse.next()
 const path=req.nextUrl.pathname
 if(path==='/api/recipes/pass'&&req.method==='POST')return NextResponse.next()
 if(['GET','HEAD'].includes(req.method)){
  if(path==='/'){
   const target=req.nextUrl.clone()
   target.pathname='/pass'
   return NextResponse.rewrite(target)
  }
  if(path.startsWith('/_next/static/')||['/gift-card-bogati.jpg','/bogati-pass-cone.webp','/bogati-brain.png','/favicon.ico'].includes(path))return NextResponse.next()
 }
 return new NextResponse(null,{status:404})
}
