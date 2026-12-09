const ownerEmail='producto@bogati.ec';

export const managesRecipeExports=session=>session?.role==='admin'&&session.email===ownerEmail;

export function canExportRecipes(session,access){
 return managesRecipeExports(session)||Boolean(session?.userId&&access.users?.some(user=>user.id===session.userId&&user.canExportRecipes===true));
}
