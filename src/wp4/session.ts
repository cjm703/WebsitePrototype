export const SESSION_KEY="wonderland-project-4:login:v1";
export type LocalSession={version:1;profileId:string};
export function readSession(storage:Pick<Storage,"getItem">):LocalSession|null {
  try { const value=JSON.parse(storage.getItem(SESSION_KEY)||"null");return value?.version===1&&typeof value.profileId==="string"&&value.profileId.trim()?{version:1,profileId:value.profileId}:null; }
  catch{return null;}
}
export function startSession(storage:Pick<Storage,"setItem">,profileId:string):LocalSession {
  if(!profileId.trim())throw new Error("Choose a profile.");
  const session:LocalSession={version:1,profileId};storage.setItem(SESSION_KEY,JSON.stringify(session));return session;
}
export function endSession(storage:Pick<Storage,"removeItem">) { try{storage.removeItem(SESSION_KEY);}catch{} }
export function sessionIsValid(session:LocalSession|null,characterIds:string[]) { return !!session&&(session.profileId==="dm"||characterIds.includes(session.profileId)); }
