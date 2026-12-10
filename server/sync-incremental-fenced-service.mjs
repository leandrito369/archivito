// Request-scoped bridge. All Storage I/O is bracketed by guarded SQL inspection.
import {createIncrementalService} from "./sync-incremental-service.mjs";
import {validateIncrementalWire,validateIncrementalHeads} from "../app/sync-incremental-wire.mjs";
const uuid=x=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const exact=(o,keys)=>Boolean(o)&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const fail=()=>{throw new Error("Certification denied");};
export const DEFAULT_ALLOWED_ORIGIN="http://localhost:8000";
const CORS_ALLOW_HEADERS="authorization,apikey,x-client-info,content-type,x-archivito-generation,x-archivito-fence";
const LOCAL_HTTP_HOSTS=new Set(["localhost","127.0.0.1"]);
function assertValidOrigin(entry){
 if(typeof entry!=="string"||!entry||entry.includes("*")){fail();}
 let parsed;
 try{parsed=new URL(entry);}catch{fail();}
 if(parsed.origin!==entry){fail();}
 const isHttps=parsed.protocol==="https:";
 const isLocalHttp=parsed.protocol==="http:"&&LOCAL_HTTP_HOSTS.has(parsed.hostname);
 if(!isHttps&&!isLocalHttp){fail();}
}
export function parseAllowedOrigins(raw){
 if(raw===undefined||raw===null){return [DEFAULT_ALLOWED_ORIGIN];}
 if(typeof raw!=="string"){fail();}
 const trimmed=raw.trim();
 if(!trimmed){return [DEFAULT_ALLOWED_ORIGIN];}
 const items=trimmed.split(",").map(part=>part.trim());
 if(items.length>16){fail();}
 const seen=new Set();
 for(const item of items){
  assertValidOrigin(item);
  if(seen.has(item)){fail();}
  seen.add(item);
 }
 return items;
}
export function resolveCorsHeaders(requestOrigin,allowedOrigins){
 if(!Array.isArray(allowedOrigins)||allowedOrigins.length===0){fail();}
 const allowed=typeof requestOrigin==="string"&&allowedOrigins.includes(requestOrigin);
 const allowOrigin=allowed?requestOrigin:allowedOrigins[0];
 return {
  allowed,
  headers:{
   "Access-Control-Allow-Origin":allowOrigin,
   "Access-Control-Allow-Headers":CORS_ALLOW_HEADERS,
   "Access-Control-Allow-Methods":"POST,OPTIONS",
   "Cache-Control":"no-store",
   Vary:"Origin",
  },
 };
}
async function handleHeadsAction({body,initial,dispatch,checkActor}){
 if(!exact(body,["archiveId"])||!uuid(body.archiveId)){fail();}
 const result=await dispatch(initial.id,{p_action:"heads",p_archive:body.archiveId});
 await checkActor();
 return validateIncrementalHeads(result,body.archiveId);
}
export function parseFence(g,t){
 if(g===null&&t===null)return null;
 if(typeof g!=="string"||!/^[1-9]\d*$/.test(g)||!Number.isSafeInteger(Number(g))||!uuid(t))fail();
 return {generation:Number(g),token:t};
}
export function verifiedSession(jwt,userId){
 if(!uuid(userId)||typeof jwt!=="string")fail();
 const parts=jwt.split(".");if(parts.length!==3)fail();
 // Call ONLY after server auth.getUser(jwt) succeeds. This does not verify JWT.
 const b=parts[1].replaceAll("-","+").replaceAll("_","/");
 const p=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b),c=>c.codePointAt(0))));
 if(p.sub!==userId||p.role!=="authenticated"||!uuid(p.session_id))fail();
 return p.session_id;
}
export async function handleFencedIncremental({action,body,block,fence,token,verifyUser,rpc,upload,download}){
 const writes=["block","attest","commit"];
 if(!["claim",...writes,"manifest","heads","catalog","download"].includes(action))fail();
 if(writes.includes(action)!==Boolean(fence))fail();
 const actor=async()=>{
  const u=await verifyUser(token);if(!u||!uuid(u.id))fail();
  return {id:u.id,session:verifiedSession(token,u.id)};
 };
 const initial=await actor();
 async function checkActor(){
  const a=await actor();
  if(a.id!==initial.id||a.session!==initial.session){fail();}
  return a;
 }
 async function dispatch(a,p){
  const u=await checkActor();
  if(a!==u.id)fail();
  return rpc({p_actor:u.id,p_session:u.session,...p});
 }
 const fenceArgs=fence?{p_generation:fence.generation,p_token:fence.token}:{};
 if(action==="claim"){
  const w=structuredClone(body),h=validateIncrementalWire(w);
  return dispatch(initial.id,{p_action:"claim",p_archive:h.archiveId,p_wire:w});
 }
 if(action==="heads"){
  return handleHeadsAction({body,initial,dispatch,checkActor});
 }
 let lastInspect=null;
 const service=createIncrementalService({
  enabled:true,
  verifyUser:async()=>({id:(await checkActor()).id}),
  step:async(a,phase,w,proof)=>{
   const h=validateIncrementalWire(w);
   return dispatch(a,{p_action:phase,p_archive:h.archiveId,p_wire:w,p_asset:proof?.assetId??null,p_hash:proof?.sha256??null,...fenceArgs});
  },
  inspect:async(a,archive,phase,memory,operation,asset)=>{
   const p={p_action:phase,p_archive:archive,p_memory:memory,p_operation:operation,p_asset:asset,...(phase==="intent"?fenceArgs:{})};
   const result=await dispatch(a,p);lastInspect={a,p};return result;
  },
  upload:async(path,bytes)=>{
   if(lastInspect?.p.p_action!=="intent"){fail();}
   await dispatch(lastInspect.a,lastInspect.p);
   const r=await upload(path,bytes);
   await dispatch(lastInspect.a,lastInspect.p);
   return r;
  },
  download:async(path,size)=>{
   if(!lastInspect||!["intent","catalog"].includes(lastInspect.p.p_action)){fail();}
   await dispatch(lastInspect.a,lastInspect.p);
   const r=await download(path,size);
   await dispatch(lastInspect.a,lastInspect.p);
   return r;
  }
 });
 if(action==="block")return service.putBlock(token,block);
 if(action==="attest")return service.attestAsset(token,body);
 if(action==="commit")return service.command(token,"commit",body);
 if(action==="manifest")return service.manifest(token,body);
 if(action==="catalog")return service.catalog(token,body);
 return service.getBlock(token,body);
}
export async function readBoundedBody(req,max){
 const reader=req.body?.getReader();
 if(!reader){throw new Error("body");}
 const parts=[];
 let length=0;
 try{
  for(;;){
   const {done,value}=await reader.read();
   if(done){break;}
   length+=value.length;
   if(length>max){throw new Error("size");}
   parts.push(value);
  }
 }finally{
  await reader.cancel().catch(()=>{});
 }
 const out=new Uint8Array(length);
 let offset=0;
 for(const part of parts){
  out.set(part,offset);
  offset+=part.length;
 }
 return out;
}
export async function readEdgePayload(req,action,params,corsHeaders){
 const reject415=()=>
  new Response(JSON.stringify({error:"rejected"}),{
   status:415,
   headers:{...corsHeaders,"Content-Type":"application/json"},
  });
 if(action==="block"){
  if(req.headers.get("content-type")!=="application/octet-stream"){return reject415();}
  return {
   body:null,
   block:{
    archiveId:params.get("archiveId"),
    operationId:params.get("operationId"),
    path:params.get("path"),
    bytes:await readBoundedBody(req,4194304),
   },
  };
 }
 if(req.headers.get("content-type")?.split(";")[0]!=="application/json"){return reject415();}
 const bytes=await readBoundedBody(req,600000);
 return {
  body:JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes)),
  block:undefined,
 };
}
export function buildEdgeResponse(action,result,corsHeaders){
 if(action==="download"){
  if(!(result instanceof Uint8Array)){throw new TypeError("download bytes");}
  // Own ArrayBuffer for BodyInit (Deno/TypeScript typed-array generics).
  return new Response(new Uint8Array(result).buffer,{
   status:200,
   headers:{...corsHeaders,"Content-Type":"application/octet-stream"},
  });
 }
 return new Response(JSON.stringify(result),{
  status:200,
  headers:{...corsHeaders,"Content-Type":"application/json"},
 });
}
