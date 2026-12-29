import {Wallet} from '@/components/convenios/Pass'
export default async function Page({params}){return <Wallet link={(await params).link}/>}
