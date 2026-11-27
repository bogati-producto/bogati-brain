import {RecipeError} from './recipe-errors.mjs';

export const PHOTO_MAX_BYTES=48*1024;
const prefix='data:image/jpeg;base64,';
const maxEncodedLength=4*Math.ceil(PHOTO_MAX_BYTES/3);

export function validateRecipePhoto(url){
 const encoded=url.slice(prefix.length);
 const padding=encoded.endsWith('==')?2:encoded.endsWith('=')?1:0;
 if(!url.startsWith(prefix)||!encoded.startsWith('/9j/')||encoded.length>maxEncodedLength||encoded.length%4||
    encoded.length/4*3-padding>PHOTO_MAX_BYTES||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)){
  throw new RecipeError('La foto debe estar comprimida a JPEG y pesar como máximo 48 KB.');
 }
 return url;
}
