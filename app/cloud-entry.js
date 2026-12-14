import { createClient } from "@supabase/supabase-js";
import { createCloudSessionController } from "./cloud-sync-ui.mjs";
import { createCloudSyncRuntime } from "./cloud-sync-runtime.mjs";
import { createMemberProfilesController } from "./member-profiles.mjs";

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

const syncRuntime = createCloudSyncRuntime({
  session: controller,
  url: __ARCHIVITO_SUPABASE_URL__,
  key: __ARCHIVITO_SUPABASE_PUBLISHABLE_KEY__,
  elements: {
    triggerLabel: byId("cloud-trigger-label"),
    dot: byId("cloud-dot"),
    panel: byId("cloud-sync-panel"),
    status: byId("cloud-sync-status"),
    quota: byId("cloud-quota-summary"),
    counts: byId("cloud-sync-counts"),
    syncNow: byId("cloud-sync-now"),
    reviewConflicts: byId("cloud-review-conflicts"),
  },
  conflictDialogElements: {
    wrap: byId("conflict-wrap"),
    status: byId("conflict-status"),
    localSummary: byId("conflict-local-summary"),
    remoteSummary: byId("conflict-remote-summary"),
    keepBoth: byId("conflict-keep-both"),
    acceptRemote: byId("conflict-accept-remote"),
    keepLocal: byId("conflict-keep-local"),
    close: byId("conflict-close"),
    cancel: byId("conflict-cancel"),
  },
});

const profilesController = createMemberProfilesController({
  session: controller,
  elements: {
    trigger: byId("profiles-trigger"),
    cloudButton: byId("cloud-open-profiles"),
    banner: byId("partner-name-banner"),
    bannerCta: byId("partner-name-cta"),
    bannerDismiss: byId("partner-name-dismiss"),
    wrap: byId("profiles-wrap"),
    status: byId("profiles-status"),
    form: byId("profiles-form"),
    partnerInput: byId("profiles-partner-input"),
    partnerCurrent: byId("profiles-partner-current"),
    selfName: byId("profiles-self-name"),
    saveBtn: byId("profiles-save"),
    closeBtn: byId("profiles-close"),
    cancelBtn: byId("profiles-cancel"),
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

globalThis.ArchivitoSyncUi = Object.freeze({
  badgeFor: syncRuntime.badgeFor,
  getSnapshot: syncRuntime.getSnapshot,
  listConflicts: syncRuntime.listConflicts,
  syncNow: syncRuntime.syncNow,
  inspectConflict: syncRuntime.inspectConflict,
  resolveConflict: syncRuntime.resolveConflict,
  openConflict: syncRuntime.openConflict,
  closeConflict: syncRuntime.closeConflict,
});

globalThis.ArchivitoProfiles = Object.freeze({
  getState: profilesController.getState,
  subscribe: profilesController.subscribe,
  nameForRole: profilesController.nameForRole,
  refresh: profilesController.refresh,
  savePartnerName: profilesController.savePartnerName,
  open: profilesController.open,
  close: profilesController.close,
});

void controller.init();
