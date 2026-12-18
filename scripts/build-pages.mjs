// Archivito — compilación acotada para Cloudflare Pages.
// No copia imágenes privadas, backups, claves ni node_modules.
// Uso: npm install && npm run build:pages
import { copyFile, mkdir, readFile, rm, stat, writeFile, readdir } from "node:fs/promises";
import { resolve, dirname, join, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(repo, "app"), destination = join(repo, "dist");
const appOut = join(destination, "app");

// Lista explícita: ningún archivo inesperado ni herramienta de laboratorio dentro de app/ se publica.
const allowedPngIcons = new Set([
  "icon-192.png", "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png"
]);
const publicFiles = new Set([
  "index.html", "digitalizar.html", "visor-3d.html",
  "archive-v3.js", "organization.js", "envelope-reveal.js", "edge-detect.js", "batch-capture.js", "local-generation.js", "backup-plan.js", "image-mobile.js", "preservation.js", "capture-existing.js", "paper-math.js",
  "perspective.js", "visor-3d-data.js", "acceso.html", "auth-return.js",
  "respaldo-v4.html", "crypto-v4.js", "backup-v4.js", "migration-guide.js",
  "manifest.webmanifest", "sw-policy.js", "sw.js", "pwa-register.js",
  "icon.svg", ...allowedPngIcons
]);
const mandatory = new Set([
  "index.html", "digitalizar.html", "visor-3d.html", "acceso.html", "auth-return.js",
  "organization.js", "envelope-reveal.js", "edge-detect.js", "batch-capture.js", "local-generation.js", "backup-plan.js", "image-mobile.js", "preservation.js", "respaldo-v4.html", "crypto-v4.js", "backup-v4.js", "migration-guide.js",
  "manifest.webmanifest", "sw-policy.js", "sw.js", "pwa-register.js",
  "icon.svg", ...allowedPngIcons
]);
const allowedExtensions = new Set([".html", ".js", ".webmanifest", ".svg", ".png"]);
async function exists(path) { try { return (await stat(path)).isFile(); } catch { return false; } }

async function copyPublicFile(name) {
  const input = join(src, name);
  if (!(await exists(input))) {
    if (mandatory.has(name)) { throw new Error("Archivo obligatorio faltante: " + name); }
    return;
  }
  const ext = extname(name);
  if (!allowedExtensions.has(ext) || (ext === ".png" && !allowedPngIcons.has(name))) {
    throw new Error("Archivo o extensión no permitida: " + name);
  }
  await copyFile(input, join(appOut, name));
}

async function main() {
  await rm(destination, { recursive: true, force: true });
  await mkdir(appOut, { recursive: true });
  await Promise.all([...publicFiles].map(copyPublicFile));

  // Única entrada ESM que importa paquetes. Se crea un bundle autónomo.
  await build({
    entryPoints: [join(src, "visor-three.js")],
    outfile: join(appOut, "visor-three.js"),
    bundle: true,
    platform: "browser",
    format: "esm",
    target: "es2022",
    minify: true,
    sourcemap: false,
    legalComments: "none",
    logLevel: "warning"
  });

  // Public configuration only. Never allow service-role or secret API keys.
  const supabaseUrl = process.env.ARCHIVITO_SUPABASE_URL || "";
  const supabaseKey = process.env.ARCHIVITO_SUPABASE_PUBLISHABLE_KEY || "";
  if (Boolean(supabaseUrl) !== Boolean(supabaseKey))
    throw new Error("Configurá ambas variables públicas de Supabase o ninguna.");
  if (supabaseUrl && (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(supabaseUrl) ||
      !/^sb_publishable_[a-zA-Z0-9_-]+$/.test(supabaseKey)))
    throw new Error("Sólo se admite URL HTTPS de Supabase y publishable key.");
  const supabaseDefine={
    __ARCHIVITO_SUPABASE_URL__:JSON.stringify(supabaseUrl),
    __ARCHIVITO_SUPABASE_PUBLISHABLE_KEY__:JSON.stringify(supabaseKey)
  };
  await Promise.all([
    build({
      entryPoints:[join(src,"auth-entry.js")],
      outfile:join(appOut,"auth-entry.js"),
      bundle:true,platform:"browser",format:"esm",target:"es2022",minify:true,
      sourcemap:false,legalComments:"eof",define:supabaseDefine
    }),
    build({
      entryPoints:[join(src,"cloud-entry.js")],
      outfile:join(appOut,"cloud-entry.js"),
      bundle:true,platform:"browser",format:"esm",target:"es2022",minify:true,
      sourcemap:false,legalComments:"eof",define:supabaseDefine
    })
  ]);
  const libraryPath=join(appOut,"index.html");
  const library=await readFile(libraryPath,"utf8");
  if(!library.includes("<head>")||!library.includes("</body>"))throw new Error("HTML de biblioteca inesperado.");
  await writeFile(libraryPath,library.replace("<head>",'<head><meta name="referrer" content="no-referrer"><script src="./auth-return.js"></script>')
    .replace("</body>",'<script type="module" src="./cloud-entry.js"></script></body>'),"utf8");

  const visorFile = join(appOut, "visor-3d.html");
  const html = await readFile(visorFile, "utf8");
  const pattern = /<script type="importmap">[\s\S]*?<\/script>/;
  if (!pattern.test(html)) throw new Error("Falta el importmap a reemplazar.");
  await writeFile(visorFile, html.replace(pattern,
    "<!-- Three.js está integrado en visor-three.js. -->"), "utf8");

  const landing = [
    '<!doctype html><html lang="es"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<meta http-equiv="refresh" content="0;url=/app/index.html">',
    '<title>Archivito</title></head><body>',
    '<p><a href="/app/index.html">Abrir Archivito</a></p></body></html>'
  ].join("\n");
  await writeFile(join(destination, "index.html"), landing, "utf8");

  const headers = [
    "/*",
    "  X-Content-Type-Options: nosniff",
    "  X-Frame-Options: DENY",
    "  Referrer-Policy: strict-origin-when-cross-origin",
    "  Permissions-Policy: geolocation=(), microphone=()",
    "",
    "/app/sw.js",
    "  Cache-Control: no-cache",
    "",
    "/app/sw-policy.js",
    "  Cache-Control: no-cache",
    "",
    "/app/manifest.webmanifest",
    "  Cache-Control: no-cache",
    "  Content-Type: application/manifest+json; charset=utf-8"
  ].join("\n");
  await writeFile(join(destination, "_headers"), headers, "utf8");

  const files = await readdir(appOut);
  if (files.some(name => !publicFiles.has(name) && !["visor-three.js","auth-entry.js","cloud-entry.js"].includes(name)))
    throw new Error("Archivo no permitido en dist/app.");
  console.log("Archivito Pages: build estático en dist/ (" + files.length + " archivos).");
}

await main();
