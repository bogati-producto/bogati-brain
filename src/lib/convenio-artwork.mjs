import {createHash} from 'node:crypto';

export const isArtworkId=value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value);
export const artworkId=value=>isArtworkId(value)?value:createHash('sha256').update(value).digest('hex');
export const isInlineArtwork=value=>typeof value==='string'&&value.startsWith('data:image/jpeg;base64,');

export function separateArtwork(record){
 const images=new Map();
 for(const {details} of record.versions){
  if(!isInlineArtwork(details.artwork))continue;
  const id=artworkId(details.artwork);
  images.set(id,details.artwork);
  details.artwork=id;
 }
 return images;
}

export function linkArtwork(details,id){
 const artwork=details.artwork;
 if(!isInlineArtwork(artwork)&&!isArtworkId(artwork))return details;
 return {...details,artwork:'/api/recipes/convenios?offer='+encodeURIComponent(id)+'&artwork='+artworkId(artwork)};
}
