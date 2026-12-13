import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { generateRecoveryCode, unlockRecoveryCode } from "../app/shared-crypto.mjs";

const waitTick = () => new Promise(r => setTimeout(r, 25));

function makeDom() {
  const ids = [
    "status", "login", "logout", "retry",
    "key-panel", "key-status", "key-code", "key-show",
    "key-generate", "key-unlock", "key-lock", "key-fingerprint"
  ];
  const els = new Map(ids.map(id => [id, {
    id,
    textContent: "",
    value: "",
    type: id === "key-code" ? "password" : "text",
    hidden: false,
    disabled: false,
    checked: false,
    onclick: null,
    onchange: null
  }]));
  return {
    els,
    document: {
      querySelector: sel => els.get(sel.replace(/^#/, "")) || null,
      getElementById: id => els.get(id) || null
    }
  };
}

async function mountAuthEntry({
  url = "https://demo.supabase.co",
  key = "sb_publishable_demo_key_123",
  search = "",
  clientFactory
}) {
  const dom = makeDom();
  const listeners = new Map();
  let replacedUrl = null;
  let navigatedUrl = null;
  const saved = {
    document: globalThis.document,
    location: globalThis.location,
    history: globalThis.history,
    localStorage: globalThis.localStorage,
    sessionStorage: globalThis.sessionStorage,
    addEventListener: globalThis.addEventListener,
    __ARCHIVITO_SUPABASE_URL__: globalThis.__ARCHIVITO_SUPABASE_URL__,
    __ARCHIVITO_SUPABASE_PUBLISHABLE_KEY__: globalThis.__ARCHIVITO_SUPABASE_PUBLISHABLE_KEY__,
    __TEST_SUPABASE_FACTORY__: globalThis.__TEST_SUPABASE_FACTORY__
  };
  const fakeLocal = { kind: "localStorage" };
  globalThis.document = dom.document;
  globalThis.location = {
    href: `https://archivito.example/app/acceso.html${search}`,
    pathname: "/app/acceso.html",
    search,
    replace(next) { navigatedUrl = next; }
  };
  globalThis.history = { replaceState(_s, _t, next) { replacedUrl = next; } };
  globalThis.localStorage = fakeLocal;
  globalThis.sessionStorage = { kind: "sessionStorage" };
  globalThis.addEventListener = (ev, fn) => listeners.set(ev, fn);
  globalThis.__ARCHIVITO_SUPABASE_URL__ = url;
  globalThis.__ARCHIVITO_SUPABASE_PUBLISHABLE_KEY__ = key;
  globalThis.__TEST_SUPABASE_FACTORY__ = clientFactory;

  const hook = registerHooks({
    resolve(specifier, ctx, next) {
      if (specifier === "@supabase/supabase-js") {
        return { url: "test:fake-supabase", shortCircuit: true };
      }
      return next(specifier, ctx);
    },
    load(modUrl, ctx, next) {
      if (modUrl === "test:fake-supabase") {
        return {
          format: "module",
          source: "export function createClient(u, k, opts) { return globalThis.__TEST_SUPABASE_FACTORY__(u, k, opts); }",
          shortCircuit: true
        };
      }
      return next(modUrl, ctx);
    }
  });

  const restore = () => {
    hook.deregister();
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete globalThis[k];
      else globalThis[k] = v;
    }
  };

  try {
    await import("../app/auth-entry.js");
    await waitTick();
    return {
      els: dom.els,
      listeners,
      getReplacedUrl: () => replacedUrl,
      getNavigatedUrl: () => navigatedUrl,
      restore
    };
  } catch (err) {
    restore();
    throw err;
  }
}

function makeFakeSupabase(state) {
  let authListener = null;
  const client = {
    auth: {
      async getSession() {
        return { data: { session: state.session ? { user: { id: state.session.userId } } : null }, error: null };
      },
      async getUser() {
        if (state.throwRefresh) throw new Error("network down");
        return { data: { user: state.session ? { id: state.session.userId } : null }, error: null };
      },
      async signInWithOAuth() {
        return { error: state.oauthErr ? new Error("oauth fail") : null };
      },
      async signOut() {
        if (state.signOutErr) return { error: new Error("signout fail") };
        state.session = null;
        return { error: null };
      },
      async exchangeCodeForSession() {
        return { error: state.exchangeErr ? new Error("exchange fail") : null };
      },
      onAuthStateChange(fn) {
        authListener = fn;
        return { data: { subscription: { unsubscribe() {} } } };
      }
    },
    async rpc(name) {
      if (name === "archivito_fetch_managed_key") {
        return { data: state.managedKey ?? null, error: state.managedErr ? new Error("rpc fail") : null };
      }
      return { data: null, error: null };
    },
    from(table) {
      return {
        select() {
          return {
            eq() {
              if (table === "archive_members") {
                return Promise.resolve({ data: state.members ?? [], error: null });
              }
              return {
                maybeSingle: async () => ({
                  data: state.archive ? { id: state.archive.id, key_fingerprint: state.archive.fingerprint } : null,
                  error: null
                })
              };
            }
          };
        }
      };
    }
  };
  return { client, triggerAuthChange: event => authListener?.(event) };
}

test("QA-01.5B / CLOUD-05 (auth-entry): OAuth PKCE, auto-desbloqueo custodiado con redirección, fallback manual y logout", async () => {
  const realCode = await generateRecoveryCode();
  const realKey = await unlockRecoveryCode(realCode);
  const wrongCode = await generateRecoveryCode();
  const state = {
    session: { userId: "11111111-1111-4111-8111-111111111111" },
    members: [{ archive_id: "22222222-2222-4222-8222-222222222222", role: "owner" }],
    archive: { id: "22222222-2222-4222-8222-222222222222", fingerprint: realKey.keyId },
    managedKey: realCode,
    oauthErr: false,
    signOutErr: false,
    throwRefresh: false
  };
  let controls, clientOpts;
  const ctx = await mountAuthEntry({
    search: "?code=valid-pkce",
    clientFactory: (_u, _k, opts) => {
      clientOpts = opts;
      controls = makeFakeSupabase(state);
      return controls.client;
    }
  });
  try {
    assert.equal(clientOpts.auth.storageKey, "archivito-auth-v1");
    assert.equal(clientOpts.auth.storage.kind, "localStorage");
    assert.equal(ctx.getReplacedUrl(), "/app/acceso.html");
    // Clave custodiada válida tras OAuth PKCE -> desbloqueo silencioso y redirección directa a ./index.html.
    assert.equal(ctx.getNavigatedUrl(), "./index.html");
    assert.equal(ctx.els.get("key-panel").hidden, true);
    assert.match(ctx.els.get("status").textContent, /Redirigiendo a tu biblioteca/);

    // Si la clave custodiada no coincide con la huella -> degrada al panel manual.
    state.managedKey = wrongCode;
    await ctx.els.get("retry").onclick();
    assert.equal(ctx.els.get("key-panel").hidden, false);
    assert.match(ctx.els.get("key-status").textContent, /Clave registrada/);

    // Propietario sin clave registrada -> generar candidato, mostrar código y bloquear.
    state.managedKey = null;
    state.archive.fingerprint = null;
    await ctx.els.get("retry").onclick();
    assert.match(ctx.els.get("status").textContent, /Acceso autorizado \(propietario\)/);
    assert.equal(ctx.els.get("key-panel").hidden, false);
    assert.equal(ctx.els.get("key-generate").hidden, false);
    assert.match(ctx.els.get("key-status").textContent, /Generá un código de prueba/);

    await ctx.els.get("key-generate").onclick();
    assert.ok(ctx.els.get("key-code").value.length > 20);
    assert.match(ctx.els.get("key-fingerprint").textContent, /Huella candidata/);
    ctx.els.get("key-show").checked = true;
    ctx.els.get("key-show").onchange();
    assert.equal(ctx.els.get("key-code").type, "text");
    ctx.els.get("key-lock").onclick();
    assert.equal(ctx.els.get("key-code").value, "");
    assert.equal(ctx.els.get("key-code").type, "password");
    assert.match(ctx.els.get("key-status").textContent, /Clave bloqueada/);

    // Cambiar a editor sin clave registrada -> mensaje de propietario.
    state.members = [{ archive_id: state.archive.id, role: "editor" }];
    await ctx.els.get("retry").onclick();
    assert.match(ctx.els.get("status").textContent, /Acceso autorizado \(editor\)/);
    assert.match(ctx.els.get("key-status").textContent, /propietario debe completar/);

    // Registrar huella y probar unlock manual válido e inválido.
    state.archive.fingerprint = realKey.keyId;
    await ctx.els.get("retry").onclick();
    assert.match(ctx.els.get("key-status").textContent, /Clave registrada/);
    ctx.els.get("key-code").value = realCode;
    await ctx.els.get("key-unlock").onclick();
    assert.match(ctx.els.get("key-status").textContent, /Clave verificada y desbloqueada/);

    ctx.els.get("key-code").value = "codigo-invalido";
    await ctx.els.get("key-unlock").onclick();
    assert.match(ctx.els.get("key-status").textContent, /Operación rechazada/);

    // Denegado (sin membresía) y error de red.
    state.members = [];
    await ctx.els.get("retry").onclick();
    assert.match(ctx.els.get("status").textContent, /sin autorización/);

    state.throwRefresh = true;
    await ctx.els.get("retry").onclick();
    assert.match(ctx.els.get("status").textContent, /No se pudo verificar el acceso/);
    state.throwRefresh = false;

    // Logout con error y logout exitoso -> signed-out -> login OAuth éxito y error.
    state.signOutErr = true;
    await ctx.els.get("logout").onclick();
    assert.match(ctx.els.get("status").textContent, /No se pudo cerrar la sesión/);
    state.signOutErr = false;
    await ctx.els.get("logout").onclick();
    assert.match(ctx.els.get("status").textContent, /Iniciá sesión/);

    await ctx.els.get("login").onclick();
    state.oauthErr = true;
    await ctx.els.get("login").onclick();
    assert.match(ctx.els.get("status").textContent, /No se pudo iniciar Google OAuth/);

    // INITIAL_SESSION no relanza refresh; otros eventos y pagehide limpian el panel.
    controls.triggerAuthChange("INITIAL_SESSION");
    controls.triggerAuthChange("SIGNED_OUT");
    await waitTick();
    ctx.listeners.get("pagehide")?.();
    assert.equal(ctx.els.get("key-panel").hidden, true);
  } finally {
    ctx.restore();
  }
});
