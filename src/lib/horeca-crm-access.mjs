export const crmRoles = ['none','seller','manager'];

export function crmRole(user) {
  if (!user || user.convenios==='pdv' || !['basic','edit'].includes(user.horeca)) return 'none';
  return crmRoles.includes(user.crmRole)?user.crmRole:(user.email==='producto@bogati.ec' && user.role==='admin'?'manager':'none');
}

export const crmCampaigns = user => crmRole(user)!=='none' && (user.crmCampaigns ?? (user.email==='producto@bogati.ec' && user.role==='admin'))===true;
