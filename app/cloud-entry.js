import { createClient } from "@supabase/supabase-js";
import { createCloudSessionController } from "./cloud-sync-ui.mjs";

const byId = id => document.getElementById(id);

const controller = createCloudSessionController({
  url: __ARCHIVITO_SUPABASE_URL__,
  key: __ARCHIVITO_SUPABASE_PUBLISHABLE_KEY__,
  createClient,
  elements: {
    triggerLabel: byId("cloud-trigger-label"),
    dot: byId("cloud-dot"),
    status: byId("cloud-status"),
    login: byId("cloud-login"),
    logout: byId("cloud-logout"),
    retry: byId("cloud-retry"),
    keyPanel: byId("cloud-key-panel"),
    keyStatus: byId("cloud-key-status"),
    keyCode: byId("cloud-key-code"),
    keyShow: byId("cloud-key-show"),
    keyGenerate: byId("cloud-key-generate"),
    keyUnlock: byId("cloud-key-unlock"),
    keyLock: byId("cloud-key-lock"),
    keyFingerprint: byId("cloud-key-fingerprint"),
  },
});

globalThis.ArchivitoCloudSession = Object.freeze({
  getState: controller.getState,
  subscribe: controller.subscribe,
  refresh: controller.refresh,
  lock: controller.lock,
  withUnlocked: controller.withUnlocked,
  getClient: controller.getClient,
});

void controller.init();

