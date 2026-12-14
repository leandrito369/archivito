import { test } from "node:test";
import assert from "node:assert/strict";
import { generateRecoveryCode, unlockRecoveryCode } from "../app/shared-crypto.mjs";
import {
  DEFAULT_PROFILE_NAMES,
  PROFILES_CACHE_PREFIX,
  partnerRoleOf,
  sanitizeDisplayName,
  resolveAuthorName,
  sealProfileRow,
  openProfileRow,
  createMemberProfilesController,
} from "../app/member-profiles.mjs";

const waitTick = () => new Promise(resolve => setTimeout(resolve, 30));

function makeClassList(initial = []) {
  const set = new Set(initial);
  return {
    set,
    toggle(name, force) {
      if (force) set.add(name);
      else set.delete(name);
    },
  };
}

function makeProfileElements() {
  const makeEl = (hidden = false) => ({
    hidden,
    disabled: false,
    textContent: "",
    value: "",
    classList: makeClassList(hidden ? ["hidden"] : []),
    attrs: new Map(),
    listeners: new Map(),
    onclick: null,
    focus() {},
    setAttribute(k, v) { this.attrs.set(k, v); },
    removeAttribute(k) { this.attrs.delete(k); },
    addEventListener(ev, fn) { this.listeners.set(ev, fn); },
  });
  return {
    trigger: makeEl(true),
    cloudButton: makeEl(true),
    banner: makeEl(true),
    bannerCta: makeEl(false),
    bannerDismiss: makeEl(false),
    wrap: makeEl(true),
    status: makeEl(false),
    form: makeEl(false),
    partnerInput: makeEl(false),
    partnerCurrent: makeEl(false),
    selfName: makeEl(false),
    saveBtn: makeEl(false),
    closeBtn: makeEl(false),
    cancelBtn: makeEl(false),
  };
}

function makeMemoryStorage() {
  const map = new Map();
  return {
    map,
    getItem: k => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: k => map.delete(k),
  };
}

function makeFakeSupabaseProfilesHub() {
  const rows = new Map();
  const realtimeCallbacks = new Set();
  const state = { selectError: null, upsertError: null };
  const makeClient = () => ({
    from(table) {
      assert.equal(table, "archive_member_profiles");
      return {
        select() {
          return {
            async eq(_col, archiveId) {
              if (state.selectError) return { data: null, error: state.selectError };
              const list = [...rows.values()].filter(r => r.archive_id === archiveId);
              return { data: structuredClone(list), error: null };
            },
          };
        },
        async upsert(row) {
          if (state.upsertError) return { error: state.upsertError };
          rows.set(`${row.archive_id}:${row.target_role}`, structuredClone(row));
          for (const cb of realtimeCallbacks) cb();
          return { error: null };
        },
      };
    },
    channel() {
      let cb = null;
      const ch = {
        on(_ev, _filter, handler) {
          cb = handler;
          realtimeCallbacks.add(handler);
          return ch;
        },
        subscribe() { return ch; },
        _cb: () => cb,
      };
      return ch;
    },
    async removeChannel(ch) {
      const fn = ch?._cb?.();
      if (fn) realtimeCallbacks.delete(fn);
    },
  });
  return { rows, state, makeClient };
}

function makeFakeSession(unlockedKey, client, initial) {
  let current = { ...initial };
  const listeners = new Set();
  return {
    getState: () => ({ ...current }),
    getClient: () => client,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    async withUnlocked(work) {
      if (!current.unlocked) throw new Error("Clave bloqueada.");
      const scope = {
        userId: current.userId,
        archiveId: current.archiveId,
        keyId: unlockedKey.keyId,
        role: current.role,
        unlocked: true,
      };
      return work(unlockedKey, scope, async () => scope, () => scope);
    },
    emit(patch) {
      current = { ...current, ...patch };
      for (const fn of listeners) fn({ ...current });
    },
  };
}

test("CLOUD-07 (PR 1): utilidades de rol, validación de nombre y cifrado/descifrado AES-256-GCM con AAD estricto", async () => {
  assert.equal(partnerRoleOf("owner"), "editor");
  assert.equal(partnerRoleOf("editor"), "owner");
  assert.equal(partnerRoleOf("other"), null);

  assert.equal(sanitizeDisplayName("  Mi   amor  "), "Mi amor");
  assert.throws(() => sanitizeDisplayName(123));
  assert.throws(() => sanitizeDisplayName("   "));
  assert.throws(() => sanitizeDisplayName("A".repeat(41)));

  assert.equal(resolveAuthorName({ names: { owner: "Lean", editor: null } }, "owner"), "Lean");
  assert.equal(resolveAuthorName({ names: { owner: null, editor: null } }, "editor"), DEFAULT_PROFILE_NAMES.editor);
  assert.equal(resolveAuthorName(null, null), "Sin autoría");
  assert.equal(resolveAuthorName(null, "unknown", "Anónimo"), "Anónimo");

  const key = await unlockRecoveryCode(await generateRecoveryCode());
  const wrongKey = await unlockRecoveryCode(await generateRecoveryCode());
  const archiveId = crypto.randomUUID();

  // Auto-nombrado y revisión inválida rechazados fail-closed.
  await assert.rejects(() =>
    sealProfileRow(key, { archiveId, targetRole: "owner", updatedByRole: "owner", revision: 1, displayName: "Yo" }),
  );
  await assert.rejects(() =>
    sealProfileRow(key, { archiveId, targetRole: "editor", updatedByRole: "owner", revision: 0, displayName: "Sofi" }),
  );

  const sealed = await sealProfileRow(key, {
    archiveId,
    targetRole: "editor",
    updatedByRole: "owner",
    revision: 1,
    displayName: "Mi amor",
    updatedAt: "2026-12-14T18:00:00.000Z",
  });
  // Cero texto claro en la fila cifrada.
  assert.equal(JSON.stringify(sealed).includes("Mi amor"), false);

  const opened = await openProfileRow(key, archiveId, sealed);
  assert.equal(opened.displayName, "Mi amor");
  assert.equal(opened.targetRole, "editor");
  assert.equal(opened.updatedByRole, "owner");
  assert.equal(opened.revision, 1);

  // Intercambio de rol, archivo, revisión o clave incorrecta fallan la autenticación AAD.
  await assert.rejects(() => openProfileRow(key, archiveId, null));
  await assert.rejects(() => openProfileRow(key, crypto.randomUUID(), sealed));
  await assert.rejects(() => openProfileRow(wrongKey, archiveId, sealed));
  await assert.rejects(() => openProfileRow(key, archiveId, { ...sealed, target_role: "owner", updated_by_role: "editor" }));
  await assert.rejects(() => openProfileRow(key, archiveId, { ...sealed, revision: 2 }));
});

test("CLOUD-07 (PR 1): controlador de perfiles sincroniza nombrado cruzado owner ↔ editor, Realtime, caché cifrada offline y errores", async () => {
  assert.throws(() => createMemberProfilesController({}));

  const key = await unlockRecoveryCode(await generateRecoveryCode());
  const archiveId = crypto.randomUUID();
  const hub = makeFakeSupabaseProfilesHub();
  const storageOwner = makeMemoryStorage();
  const storageEditor = makeMemoryStorage();
  const elOwner = makeProfileElements();
  const elEditor = makeProfileElements();
  let rerenders = 0;
  const fakeLib = { rerender: () => { rerenders += 1; } };

  const sessionOwner = makeFakeSession(key, hub.makeClient(), {
    userId: crypto.randomUUID(),
    archiveId,
    role: "owner",
    unlocked: false,
  });
  const sessionEditor = makeFakeSession(key, hub.makeClient(), {
    userId: crypto.randomUUID(),
    archiveId,
    role: "editor",
    unlocked: false,
  });

  const ctrlOwner = createMemberProfilesController({
    session: sessionOwner,
    elements: elOwner,
    getLibrary: () => fakeLib,
    storage: storageOwner,
  });
  const ctrlEditor = createMemberProfilesController({
    session: sessionEditor,
    elements: elEditor,
    getLibrary: () => fakeLib,
    storage: storageEditor,
  });

  assert.throws(() => ctrlOwner.subscribe("bad"), TypeError);
  const unsubBad = ctrlOwner.subscribe(() => { throw new Error("observer error"); });
  await assert.rejects(() => ctrlOwner.savePartnerName("Sofi"));
  ctrlOwner.open(); // bloqueado -> no abre
  assert.equal(elOwner.wrap.classList.set.has("hidden"), true);

  // Desbloquear ambas sesiones -> sin nombres todavía -> muestra banner discreto.
  sessionOwner.emit({ unlocked: true });
  sessionEditor.emit({ unlocked: true });
  await waitTick();

  assert.equal(ctrlOwner.getState().needsPartnerName, true);
  assert.equal(elOwner.trigger.hidden, false);
  assert.equal(elOwner.banner.hidden, false);

  // Descartar banner temporalmente y abrir diálogo desde botón Perfiles.
  elOwner.bannerDismiss.onclick();
  assert.equal(elOwner.banner.hidden, true);
  elOwner.trigger.onclick();
  assert.equal(elOwner.wrap.classList.set.has("hidden"), false);

  // Owner guarda nombre de editor ("Mi amor") mediante submit del formulario.
  elOwner.partnerInput.value = "Mi amor";
  let prevented = false;
  elOwner.form.listeners.get("submit")({ preventDefault: () => { prevented = true; } });
  await waitTick();
  assert.equal(prevented, true);
  assert.equal(ctrlOwner.nameForRole("editor"), "Mi amor");
  assert.equal(ctrlOwner.getState().needsPartnerName, false);
  // Cero texto claro en Supabase ni en localStorage cache.
  assert.equal(JSON.stringify([...hub.rows.values()]).includes("Mi amor"), false);
  assert.equal((storageOwner.getItem(`${PROFILES_CACHE_PREFIX}${archiveId}`) || "").includes("Mi amor"), false);

  // Editor recibe actualización vía Realtime automáticamente y ve su propio nombre asignado!
  assert.equal(ctrlEditor.nameForRole("editor"), "Mi amor");
  assert.equal(elEditor.selfName.textContent, "Mi amor");

  // Editor nombra a owner ("Lean") -> ambos ven ambos nombres compartidos.
  await ctrlEditor.savePartnerName("Lean");
  await waitTick();
  assert.equal(ctrlOwner.nameForRole("owner"), "Lean");
  assert.equal(elOwner.selfName.textContent, "Lean");
  assert.equal(ctrlEditor.nameForRole("owner"), "Lean");
  assert.ok(rerenders > 0);

  // Cerrar haciendo clic en backdrop y refresh manual.
  elOwner.wrap.listeners.get("click")({ target: elOwner.wrap });
  assert.equal(elOwner.wrap.classList.set.has("hidden"), true);
  await ctrlOwner.refresh();

  // Error al guardar en remoto informa sin romper estado.
  hub.state.upsertError = { message: "RLS fail" };
  await assert.rejects(() => ctrlOwner.savePartnerName("Otro"));
  assert.match(elOwner.status.textContent, /No se pudo guardar en Supabase/);
  hub.state.upsertError = null;

  // Modo offline con tabla remota no disponible hidrata desde la caché cifrada en localStorage!
  hub.state.selectError = { message: "relation does not exist" };
  const offlineCtrl = createMemberProfilesController({
    session: makeFakeSession(key, hub.makeClient(), {
      userId: crypto.randomUUID(),
      archiveId,
      role: "owner",
      unlocked: true,
    }),
    elements: makeProfileElements(),
    storage: storageOwner,
  });
  await waitTick();
  assert.equal(offlineCtrl.nameForRole("owner"), "Lean");
  assert.equal(offlineCtrl.nameForRole("editor"), "Mi amor");
  assert.equal(offlineCtrl.getState().remoteAvailable, false);
  offlineCtrl.dispose();
  hub.state.selectError = null;

  // Bloquear sesión limpia nombres de RAM y oculta controles.
  sessionOwner.emit({ unlocked: false });
  await waitTick();
  assert.equal(ctrlOwner.getState().unlocked, false);
  assert.equal(ctrlOwner.nameForRole("editor"), DEFAULT_PROFILE_NAMES.editor);
  assert.equal(elOwner.trigger.hidden, true);

  unsubBad();
  ctrlOwner.dispose();
  ctrlEditor.dispose();
});

