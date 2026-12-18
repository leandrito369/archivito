import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve, join } from "node:path";

const require=createRequire(import.meta.url);
const dist=resolve("dist");
const app=join(dist,"app");
const byName=(a,b)=>a.localeCompare(b);

test("compilación Pages expone páginas de producto y apunta a la biblioteca local",async()=>{
  const pages=["index.html","digitalizar.html","visor-3d.html","acceso.html","respaldo-v4.html"];
  for(const file of pages){
    const html=await readFile(join(app,file),"utf8");
    assert.match(html,/<html/);
    assert.ok(html.length>100);
  }
  const landing=await readFile(join(dist,"index.html"),"utf8");
  assert.match(landing,/\/app\/index\.html/);
  assert.doesNotMatch(landing,/\/app\/acceso\.html/);
});

test("Three.js queda integrado sin importmap ni acceso a node_modules",async()=>{
  const html=await readFile(join(app,"visor-3d.html"),"utf8");
  assert.doesNotMatch(html,/<script type="importmap">/);
  assert.doesNotMatch(html,/node_modules\//);
  const bundled=await readFile(join(app,"visor-three.js"),"utf8");
  assert.ok(bundled.length>35000,"El bundle debe contener Three.js y OrbitControls.");
  assert.doesNotMatch(bundled,/from\s*["']three["']/);
  assert.doesNotMatch(bundled,/import\s*["']three["']/);
});

test("no incluye laboratorios, dependencias completas, datos privados ni respaldos",async()=>{
  const output=await readdir(dist,{withFileTypes:true});
  assert.deepEqual(output.map(x=>x.name).toSorted(byName),["_headers","app","index.html"].toSorted(byName));
  const allowedPngIcons=new Set(["icon-192.png","icon-512.png","icon-maskable-512.png","apple-touch-icon.png"]);
  const expected=[
    "index.html","digitalizar.html","visor-3d.html","archive-v3.js","organization.js","envelope-reveal.js","edge-detect.js","batch-capture.js","local-generation.js",
    "backup-plan.js","image-mobile.js","preservation.js","capture-existing.js","paper-math.js","perspective.js",
    "visor-3d-data.js","visor-three.js","respaldo-v4.html",
    "crypto-v4.js","backup-v4.js","migration-guide.js","acceso.html","auth-return.js","auth-entry.js","cloud-entry.js",
    "manifest.webmanifest","sw-policy.js","sw.js","pwa-register.js","icon.svg",
    ...allowedPngIcons
  ];
  const files=await readdir(app);
  assert.deepEqual(files.toSorted(byName),expected.toSorted(byName));
  for(const name of files){
    assert.ok((await stat(join(app,name))).isFile());
    assert.doesNotMatch(name,/\.(json|jpe?g|webp|gif|archivito|env)$/i);
    if(name.endsWith(".png")){
      assert.ok(allowedPngIcons.has(name),`PNG no autorizado en dist/app: ${name}`);
    }
    assert.doesNotMatch(name,/(crypto-lab|sync-fixture|sync-v3|sync-incremental)/i);
  }
  // Confirm every local HTML/JS asset referenced by <script src="./..."> exists in dist/app.
  const present=new Set(files);
  const htmlPages=await Promise.all(
    ["index.html","digitalizar.html","visor-3d.html","acceso.html","respaldo-v4.html"]
      .map(async page=>[page,await readFile(join(app,page),"utf8")])
  );
  for(const [page,html] of htmlPages){
    for(const match of html.matchAll(/<script[^>]+src="\.\/([^"]+)"/g)){
      assert.ok(present.has(match[1]),`Asset faltante en dist/app para ${page}: ${match[1]}`);
    }
  }
});

test("acceso de Google libre de paneles de laboratorio y retorno OAuth PKCE operativo",async()=>{
  const html=await readFile(join(app,"acceso.html"),"utf8");
  const index=await readFile(join(app,"index.html"),"utf8");
  const bundle=await readFile(join(app,"auth-entry.js"),"utf8");
  const cloudBundle=await readFile(join(app,"cloud-entry.js"),"utf8");
  assert.match(html,/auth-entry\.js/);
  assert.doesNotMatch(html,/fixture-panel|v3-lab-panel|inc-lab-panel/);
  assert.doesNotMatch(bundle,/fixture-publish|v3-lab-create|inc-lab-create/);
  assert.doesNotMatch(bundle,/from\s*["']@supabase\/supabase-js["']/);
  assert.ok(bundle.length>10000);
  assert.doesNotMatch(cloudBundle,/fixture-publish|v3-lab-create|inc-lab-create/);
  assert.doesNotMatch(cloudBundle,/from\s*["']@supabase\/supabase-js["']/);
  assert.ok(cloudBundle.length>10000);
  assert.match(index,/auth-return\.js/);
  assert.match(index,/cloud-entry\.js/);
  assert.doesNotMatch(index,/Acceso compartido \(Google\)/);

  // Verificar retorno OAuth PKCE en /app/?code=... -> ./acceso.html?code=...
  const {resolveAuthReturn}=require(join(app,"auth-return.js"));
  assert.equal(resolveAuthReturn("?code=pkce-demo"),"./acceso.html?code=pkce-demo");
  assert.equal(resolveAuthReturn("?error=access_denied&ignored=1"),"./acceso.html?error=access_denied");
  assert.equal(resolveAuthReturn(""),null);
});

test("PWA (Fase 3 · PR 1): manifest.webmanifest, íconos, meta tags iOS, sw.js y cabeceras no-cache",async()=>{
  const manifestRaw=await readFile(join(app,"manifest.webmanifest"),"utf8");
  const manifest=JSON.parse(manifestRaw);
  assert.equal(manifest.start_url,"./index.html");
  assert.equal(manifest.display,"standalone");
  assert.equal(manifest.lang,"es");
  assert.ok(Array.isArray(manifest.icons)&&manifest.icons.length>=4);
  const files=new Set(await readdir(app));
  for(const icon of manifest.icons){
    assert.match(icon.src,/^\.\//);
    assert.ok(files.has(icon.src.slice(2)),`Ícono faltante en dist/app: ${icon.src}`);
  }
  const index=await readFile(join(app,"index.html"),"utf8");
  assert.match(index,/<link rel="manifest" href="\.\/manifest\.webmanifest">/);
  assert.match(index,/<meta name="apple-mobile-web-app-capable" content="yes">/);
  assert.match(index,/<link rel="apple-touch-icon" href="\.\/apple-touch-icon\.png">/);
  assert.match(index,/pwa-register\.js/);

  const headers=await readFile(join(dist,"_headers"),"utf8");
  assert.match(headers,/\/app\/sw\.js[\s\S]*Cache-Control: no-cache/);
  assert.match(headers,/\/app\/sw-policy\.js[\s\S]*Cache-Control: no-cache/);
  assert.match(headers,/\/app\/manifest\.webmanifest[\s\S]*application\/manifest\+json/);

  const respaldo=await readFile(join(app,"respaldo-v4.html"),"utf8");
  assert.match(respaldo,/id="migration-guide"/);
  assert.match(respaldo,/src="\.\/migration-guide\.js"/);
});
