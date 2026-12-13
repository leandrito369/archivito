import { createClient } from "@supabase/supabase-js";
import { inspectKeyAccess, fetchManagedKey, createSessionKeyGate } from "./session-key.mjs";
import { AUTH_STORAGE_KEY, resolveAuthStorage } from "./cloud-sync-ui.mjs";

const status = document.querySelector("#status");
const login = document.querySelector("#login");
const logout = document.querySelector("#logout");
const retry = document.querySelector("#retry");
const url = __ARCHIVITO_SUPABASE_URL__;
const key = __ARCHIVITO_SUPABASE_PUBLISHABLE_KEY__;
let client, seq = 0, gate, keyEpoch=0, fromOAuthCallback=false;
const $=id=>document.getElementById(id);
const keyStatus=$("key-status"), keyCode=$("key-code");
function clearKeyPanel(){
 keyEpoch++;gate?.clear();$("key-panel").hidden=true;keyCode.value="";keyCode.type="password";$("key-show").checked=false;$("key-fingerprint").textContent="";keyStatus.textContent="";
}
function keyStatusMessage(access){
 if(access.fingerprint!==null){return "Clave registrada. Introducí el código privado.";}
 const detail=access.role==="owner"
  ?"Generá un código de prueba para preparar su huella."
  :"El propietario debe completar la configuración.";
 return "Clave sin registrar. "+detail;
}
function showKeyPanel(access){
 $("key-panel").hidden=false;
 $("key-generate").hidden=access.role!=="owner"||access.fingerprint!==null;
 $("key-unlock").hidden=access.fingerprint===null;
 keyCode.disabled=access.fingerprint===null&&access.role!=="owner";
 keyStatus.textContent=keyStatusMessage(access);
 $("key-fingerprint").textContent=access.fingerprint?"Huella registrada: "+access.fingerprint:"";
}
async function tryManagedAutoUnlock(token,result){
 if(!result.fingerprint){return false;}
 const managedCode=await fetchManagedKey(client,result.archiveId);
 if(!managedCode||token!==seq){return false;}
 try{
  await gate.unlock(managedCode);
  return token===seq;
 }catch{
  return false;
 }
}
async function keyAction(action){
 const e=++keyEpoch;
 $("key-generate").disabled=true;$("key-unlock").disabled=true;
 try{
  if(action==="generate"){
   const value=await gate.candidate();
   if(e!==keyEpoch)return;
   keyCode.value=value.code;
   $("key-fingerprint").textContent="Huella candidata (64 caracteres): "+value.fingerprint;
   keyStatus.textContent="Guardá el código de prueba en privado. Sólo la huella puede registrarse administrativamente.";
  }else{
   const code=keyCode.value.trim();keyCode.value="";keyCode.type="password";$("key-show").checked=false;
   await gate.unlock(code);
   if(e===keyEpoch){keyStatus.textContent="Clave verificada y desbloqueada en memoria. Abrí la biblioteca compartida para sincronizar.";}
  }
 }catch{if(e===keyEpoch){keyCode.value="";keyStatus.textContent="Operación rechazada. Revisá la clave o volvé a comprobar el acceso.";}}
 finally{if(e===keyEpoch){$("key-generate").disabled=false;$("key-unlock").disabled=false;}}
}
$("key-show").onchange=()=>{keyCode.type=$("key-show").checked?"text":"password";};
$("key-generate").onclick=()=>keyAction("generate");
$("key-unlock").onclick=()=>keyAction("unlock");
$("key-lock").onclick=()=>{keyEpoch++;gate?.lock();keyCode.value="";keyCode.type="password";$("key-show").checked=false;$("key-generate").disabled=false;$("key-unlock").disabled=false;keyStatus.textContent="Clave bloqueada.";};
addEventListener("pagehide",()=>{++seq;clearKeyPanel();});
function show(message){status.textContent = message;}
function render(state){
  login.hidden = state !== "signed-out";
  login.disabled = state !== "signed-out";
  logout.hidden = state === "signed-out";
  logout.disabled = false;
  retry.hidden = state !== "error" && state !== "denied";
  retry.disabled = false;
}
async function handleAuthorizedAccess(token,result){
  const roleLabel=result.role==="owner"?"propietario":"editor";
  const autoUnlocked=await tryManagedAutoUnlock(token,result);
  if(token!==seq){return;}
  if(autoUnlocked){
    show("Acceso autorizado ("+roleLabel+"). Redirigiendo a tu biblioteca…");
    if(fromOAuthCallback&&typeof location?.replace==="function"){
      fromOAuthCallback=false;
      location.replace("./index.html");
    }
    return;
  }
  show("Acceso autorizado ("+roleLabel+"). Abrí la biblioteca compartida para operar con la nube.");
  showKeyPanel(result);
}
async function refresh(){
  const token=++seq;
  clearKeyPanel();
  $("key-generate").disabled=false;$("key-unlock").disabled=false;
  show("Verificando sesión y permisos…");
  try{
    const result=await gate.refresh();
    if(token!==seq)return;
    render(result.state);
    if(result.state==="signed-out")show("Iniciá sesión para solicitar acceso.");
    if(result.state==="denied")show("Cuenta autenticada, sin autorización para el archivo. El administrador debe habilitarla.");
    if(result.state==="authorized"){await handleAuthorizedAccess(token,result);}
  }catch{
    if(token!==seq)return;
    render("error");show("No se pudo verificar el acceso. Reintentá con conexión a Internet.");
  }
}
async function init(){
  if(!url||!key){show("Configuración de Supabase ausente. Compilá con la URL y la clave pública del proyecto.");return;}
  try{
    client=createClient(url,key,{auth:{flowType:"pkce",persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,storageKey:AUTH_STORAGE_KEY,storage:resolveAuthStorage(globalThis)}});
    gate=createSessionKeyGate(()=>inspectKeyAccess(client));
    login.onclick=async()=>{
      login.disabled=true;
      try{
        const redirectTo=new URL("./",location.href).href;
        const {error}=await client.auth.signInWithOAuth({provider:"google",options:{redirectTo,queryParams:{prompt:"select_account"}}});
        if(error)throw error;
      }catch{login.disabled=false;show("No se pudo iniciar Google OAuth. Revisá la configuración y la conexión.");}
    };
    logout.onclick=async()=>{
      ++seq;clearKeyPanel();logout.disabled=true;
      try{const {error}=await client.auth.signOut({scope:"local"});if(error){throw error;}
        await refresh();}
      catch{render("error");show("No se pudo cerrar la sesión. Reintentá.");}
    };
    retry.onclick=refresh;
    const query=new URLSearchParams(location.search);
    if(query.has("code")){
      fromOAuthCallback=true;
      const code=query.get("code");
      history.replaceState(null,"",location.pathname);
      const {error}=await client.auth.exchangeCodeForSession(code);
      if(error){fromOAuthCallback=false;render("signed-out");show("No se pudo completar Google OAuth. Volvé a iniciar sesión.");return;}
    } else if(query.has("error")||query.has("error_description")){
      history.replaceState(null,"",location.pathname);
      render("signed-out");show("Google no completó el inicio de sesión. Volvé a intentarlo.");return;
    }
    client.auth.onAuthStateChange(event=>{
      if(event==="INITIAL_SESSION"){return;}
      ++seq;clearKeyPanel();setTimeout(refresh,0);
    });
    await refresh();
  }catch{show("No se pudo iniciar el módulo de acceso. Revisá configuración y navegador.");}
}
void init();
