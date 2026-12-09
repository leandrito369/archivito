// Closed by database hard gate; deploy only after unit tests and review.
import {createClient} from "npm:@supabase/supabase-js@2.119.2";
import {handleFencedIncremental,parseFence,readEdgePayload,buildEdgeResponse} from "../../../server/sync-incremental-fenced-service.mjs";
const origin="http://localhost:8000";
const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization,apikey,x-client-info,content-type,x-archivito-generation,x-archivito-fence","Access-Control-Allow-Methods":"POST,OPTIONS","Cache-Control":"no-store","Vary":"Origin"};
const json=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{...headers,"Content-Type":"application/json"}});
Deno.serve(async req=>{
 if(req.headers.get("origin")!==origin)return json(403,{error:"rejected"});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return json(405,{error:"rejected"});
 try{
  const token=req.headers.get("authorization")?.match(/^Bearer ([^\s]+)$/i)?.[1];if(!token)return json(401,{error:"rejected"});
  const url=Deno.env.get("SUPABASE_URL"),secret=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");if(!url||!secret)throw new Error("config");
  const admin=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}});
  const bucket=admin.storage.from("archivito-inc-private");
  const p=new URL(req.url).searchParams,action=p.get("action");
  const fence=parseFence(req.headers.get("x-archivito-generation"),req.headers.get("x-archivito-fence"));
  if(!action||!["claim","block","attest","commit","manifest","catalog","download"].includes(action))return json(403,{error:"rejected"});
  // Authenticate before reading a bounded request body; actor is never taken from body.
  const verifyUser=async(t:string)=>{const {data,error}=await admin.auth.getUser(t);return error?null:data.user;};
  if(!await verifyUser(token))return json(401,{error:"rejected"});
  const payload=await readEdgePayload(req,action,p,headers);
  if(payload instanceof Response){return payload;}
  const result=await handleFencedIncremental({action,body:payload.body,block:payload.block,fence,token,verifyUser,
   rpc:async(args:Record<string,unknown>)=>{const {data,error}=await admin.rpc("sync_inc_cert_http",args);if(error){throw new Error("rpc");}
    return data;},
   upload:async(path:string,bytes:Uint8Array)=>{const {error}=await bucket.upload(path,bytes,{upsert:false,contentType:"application/octet-stream"});if(error){throw new Error("upload");}},
   download:async(path:string,size:number)=>{const {data,error}=await bucket.download(path);if(error||!data){return null;}
    if(data.size!==size){throw new Error("size");}
    return new Uint8Array(await data.arrayBuffer());}
  });
  return buildEdgeResponse(action,result,headers);
 }catch{return json(403,{error:"rejected"});}
});
