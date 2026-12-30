export function giftHost(host){
 const name=host?.split(':')[0].toLowerCase().replace(/\.$/,'')
 return name==='giftcard.bogati.ec'||name==='giftcard.localhost'
}
