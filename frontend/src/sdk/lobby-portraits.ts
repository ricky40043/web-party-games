// Small LRU cache of the actual model renders, never generate all 148 portraits up front.
const portraits=new Map<string,string>()
export function getPortrait(id:string){const value=portraits.get(id);if(value){portraits.delete(id);portraits.set(id,value)}return value??''}
export function rememberPortrait(id:string,data:string){portraits.delete(id);portraits.set(id,data);while(portraits.size>8){const key=portraits.keys().next().value;if(key===undefined)break;portraits.delete(key)}}
