/* global self, clients */
self.addEventListener('push',event=>{
 const id=event.data?.json()?.id;
 event.waitUntil((async()=>{
  const tabs=await clients.matchAll({type:'window',includeUncontrolled:true});
  for(const tab of tabs)tab.postMessage({type:'brain-alert',id});
  const visible=tabs.some(tab=>tab.visibilityState==='visible'&&new URL(tab.url).pathname==='/');
  await self.registration.showNotification('Bogati Brain',{body:'Tienes un aviso de Convenios. Abre la campana para consultarlo.',tag:id,silent:visible,icon:'/bogati-logo-login.png',data:{id}});
 })());
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil(clients.openWindow('/?notice='+encodeURIComponent(event.notification.data.id)));
});
