import {test} from "node:test";
import assert from "node:assert/strict";
import {webcrypto} from "node:crypto";
if(!globalThis.crypto?.subtle)Object.defineProperty(globalThis,"crypto",{value:webcrypto,configurable:true});
import {createSessionKeyGate,inspectKeyAccess,fetchManagedKey} from "../app/session-key.mjs";
import {generateRecoveryCode,unlockRecoveryCode} from "../app/shared-crypto.mjs";
const base={state:"authorized",userId:"u",role:"owner",archiveId:"a",fingerprint:null};
test("sólo propietario con archivo no configurado genera candidato",async()=>{
 let access={...base};
 const gate=createSessionKeyGate(async()=>access);await gate.refresh();
 const candidate=await gate.candidate();
 assert.equal((await unlockRecoveryCode(candidate.code)).keyId,candidate.fingerprint);
 access={...base,role:"editor"};await gate.refresh();await assert.rejects(gate.candidate());
});
test("ambos miembros requieren exactamente la huella registrada",async()=>{
 const code=await generateRecoveryCode(),other=await generateRecoveryCode();
 const fingerprint=(await unlockRecoveryCode(code)).keyId;
 for(const role of ["owner","editor"]){
  const gate=createSessionKeyGate(async()=>({...base,role,fingerprint}));await gate.refresh();
  await assert.rejects(gate.unlock(other));assert.equal(gate.isUnlocked(),false);
  assert.equal(await gate.unlock(code),true);assert.equal(gate.isUnlocked(),true);
  gate.lock();assert.equal(gate.isUnlocked(),false);
  await assert.rejects(gate.candidate());
 }
});
test("sin configuración, sin membresía o con revocación no desbloquea",async()=>{
 const code=await generateRecoveryCode();let access={...base};const gate=createSessionKeyGate(async()=>access);
 await gate.refresh();await assert.rejects(gate.unlock(code));
 access={...base,fingerprint:(await unlockRecoveryCode(code)).keyId};await gate.refresh();
 access={state:"denied"};await assert.rejects(gate.unlock(code));assert.equal(gate.isUnlocked(),false);
});
test("logout durante verificación invalida el resultado",async()=>{
 const code=await generateRecoveryCode();const a={...base,fingerprint:(await unlockRecoveryCode(code)).keyId};
 let release;let delayed=false;
 const gate=createSessionKeyGate(()=>delayed?new Promise(r=>{release=r;}):Promise.resolve(a));
 await gate.refresh();delayed=true;const pending=gate.unlock(code);gate.clear();release(a);
 await assert.rejects(pending);assert.equal(gate.isUnlocked(),false);
});

test("local epoch guard uses no network and fails immediately after lock",async()=>{
 const code=await generateRecoveryCode(),fingerprint=(await unlockRecoveryCode(code)).keyId;
 let reads=0;const gate=createSessionKeyGate(async()=>{reads++;return {...base,fingerprint};});
 await gate.refresh();await gate.unlock(code);
 await assert.rejects(gate.withUnlocked(async(key,scope,authorize,localGuard)=>{
  const before=reads;assert.deepEqual(localGuard(),scope);assert.deepEqual(localGuard(),scope);assert.equal(reads,before);
  await authorize();assert.equal(reads,before+1);gate.lock();assert.throws(localGuard);
 }));
});
test("QA-01.5A: inspectKeyAccess valida huella y rechaza error de tabla archives",async()=>{
 const makeClient=(archiveRes)=>({
  auth:{
   getSession:async()=>({data:{session:{access_token:"tok"}},error:null}),
   getUser:async()=>({data:{user:{id:"u-1"}},error:null}),
  },
  from:(table)=>{
   if(table==="archive_members"){
    return {select:()=>({eq:async()=>({data:[{archive_id:"a-1",role:"owner"}],error:null})})};
   }
   return {select:()=>({eq:()=>({maybeSingle:async()=>archiveRes})})};
  },
 });
 const ok=await inspectKeyAccess(makeClient({data:{id:"a-1",key_fingerprint:null},error:null}));
 assert.equal(ok.state,"authorized");assert.equal(ok.fingerprint,null);
 await assert.rejects(inspectKeyAccess(makeClient({data:null,error:new Error("db")})),/configuración de clave/);
 const signedOut=await inspectKeyAccess({auth:{getSession:async()=>({data:{session:null},error:null})}});
 assert.equal(signedOut.state,"signed-out");
});
test("CLOUD-05: fetchManagedKey devuelve código válido de 63 caracteres o null seguro ante errores",async()=>{
 const code=await generateRecoveryCode();
 assert.equal(code.length,63);
 assert.equal(await fetchManagedKey(null,"a-1"),null);
 assert.equal(await fetchManagedKey({}, "a-1"),null);
 assert.equal(await fetchManagedKey({rpc:async()=>({data:code,error:null})},""),null);
 let calledWith=null;
 const ok=await fetchManagedKey({
  rpc:async(name,params)=>{calledWith={name,params};return {data:code,error:null};},
 },"a-1");
 assert.equal(ok,code);
 assert.deepEqual(calledWith,{name:"archivito_fetch_managed_key",params:{p_archive:"a-1"}});
 assert.equal(await fetchManagedKey({rpc:async()=>({data:null,error:null})},"a-1"),null);
 assert.equal(await fetchManagedKey({rpc:async()=>({data:"short",error:null})},"a-1"),null);
 assert.equal(await fetchManagedKey({rpc:async()=>({data:code,error:new Error("rpc fail")})},"a-1"),null);
 assert.equal(await fetchManagedKey({rpc:async()=>{throw new Error("network");}},"a-1"),null);
});
