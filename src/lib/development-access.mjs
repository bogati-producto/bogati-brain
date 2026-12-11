export const developmentOwnerEmail = 'producto@bogati.ec';

export function canUseDevelopment(user) {
  return Boolean(user && user.convenios !== 'pdv' && (user.email === developmentOwnerEmail || user.development === true));
}
