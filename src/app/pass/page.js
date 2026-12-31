import {Wallet} from '@/components/convenios/Pass'

const title='Tu Gift Card Bogati'
const description='¡Tienes un regalo! Ingresa tu PIN de 8 dígitos para descubrir tu beneficio.'
const url='https://giftcard.bogati.ec/'
const image='https://bogati-brain.vercel.app/gift-card-bogati.jpg'

export const metadata={
 title,description,
 robots:{index:false,follow:false},
 openGraph:{
  title,description,url,type:'website',locale:'es_EC',siteName:'Bogati Pass',
  images:[{url:image,width:960,height:640,type:'image/jpeg',alt:'Tu Gift Card Bogati con un cono de helado'}]
 },
 twitter:{card:'summary_large_image',title,description,images:[image]}
}
export default function PassPage(){return <Wallet/>}
