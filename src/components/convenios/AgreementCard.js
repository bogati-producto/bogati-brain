"use client";

import {useState} from 'react';
import Image from 'next/image';
import {ArrowRight,Building2} from 'lucide-react';
import {offerMediaUrl,searchable} from '../../lib/convenio-display.mjs';

const colors=['violeta','naranja','verde','frambuesa','azul'];

function InstitutionLogo({url}){
 const [failed,setFailed]=useState(false);
 return <span className="cv-institution-logo" aria-hidden="true">
  {url&&!failed?<Image src={url} alt="" width={82} height={43} unoptimized referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>:<Building2 size={24}/>}
 </span>;
}

export default function AgreementCard({details,onOpen}){
 const {partner,title,partnerLogoUrl,artwork}=details;
 const name=partner||title||'Nombre del convenio';
 const index=Array.from(searchable(name)).reduce((hash,letter)=>(hash*31+letter.codePointAt(0))%colors.length,0);
 const logo=offerMediaUrl(partnerLogoUrl);
 const Component=onOpen?'button':'div';
 return <Component className={'cv-active-agreement'+(artwork?' cv-agreement-with-art':'')} data-color={colors[index]} {...(onOpen?{type:'button',onClick:onOpen}:{})}>
  {artwork?<Image className="cv-agreement-cover" src={artwork} alt="" width={720} height={480} unoptimized/>:<InstitutionLogo key={logo} url={logo}/>}
  <span className="cv-agreement-name">
   <strong>{name}</strong>
   {partner&&title&&searchable(partner)!==searchable(title)&&<span>{title}</span>}
  </span>
  {onOpen&&<ArrowRight size={17} className="cv-agreement-arrow" aria-hidden="true"/>}
 </Component>;
}
