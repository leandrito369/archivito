// CLOUD-04 / Fase 3 · PR 2: guía explícita de migración localhost -> HTTPS vía respaldo cifrado v4.
// No realiza llamadas de red, no transfiere contraseñas ni recuerdos por URL y conserva el modelo local-first.
(function initMigrationGuide(root) {
  "use strict";

  const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
  const LAST_EXPORT_STORAGE_KEY = "archivito-last-v4-export-at";

  function isLocalHostname(hostname) {
    const normalized = String(hostname || "").trim().toLowerCase();
    return LOCAL_HOSTS.has(normalized);
  }

  function extractLocationFields(locationLike) {
    if (typeof locationLike === "string") {
      try {
        const parsed = new URL(locationLike);
        return { protocol: parsed.protocol, hostname: parsed.hostname, origin: parsed.origin };
      } catch {
        return null;
      }
    }
    if (!locationLike || typeof locationLike !== "object") {
      return null;
    }
    const protocol = String(locationLike.protocol || "").toLowerCase();
    const hostname = String(locationLike.hostname || "").toLowerCase();
    const origin = String(locationLike.origin || "");
    if (!protocol) {
      return null;
    }
    return { protocol, hostname, origin };
  }

  function classifyOrigin(locationLike) {
    const fields = extractLocationFields(locationLike);
    if (!fields) {
      return { kind: "other", origin: "", hostname: "", isSecureForApp: false };
    }
    const { protocol, hostname, origin } = fields;
    const local = isLocalHostname(hostname);

    if (protocol === "http:" && local) {
      return { kind: "local", origin, hostname, isSecureForApp: true };
    }
    if (protocol === "https:" && local) {
      return { kind: "https-local", origin, hostname, isSecureForApp: true };
    }
    if (protocol === "https:" && hostname.length > 0) {
      return { kind: "https", origin, hostname, isSecureForApp: true };
    }
    if (protocol === "http:" && hostname.length > 0) {
      return { kind: "insecure-remote", origin, hostname, isSecureForApp: false };
    }
    return { kind: "other", origin, hostname, isSecureForApp: false };
  }

  function validateTargetHttpsOrigin(rawInput) {
    const trimmed = String(rawInput || "").trim();
    if (trimmed.length === 0) {
      return { ok: false, error: "Ingresá la URL HTTPS destino (por ejemplo https://tu-archivito.pages.dev)." };
    }
    let parsed;
    try {
      parsed = new URL(trimmed);
    } catch {
      return { ok: false, error: "La URL no es válida. Debe empezar con https:// y un dominio válido." };
    }
    if (parsed.protocol !== "https:") {
      return { ok: false, error: "Sólo se admite un destino HTTPS (no http://, file:// ni javascript:)." };
    }
    if (parsed.username || parsed.password) {
      return { ok: false, error: "La URL destino no puede incluir credenciales." };
    }
    if (!parsed.hostname || isLocalHostname(parsed.hostname)) {
      return { ok: false, error: "Indicá el dominio HTTPS publicado, no localhost ni 127.0.0.1." };
    }
    return {
      ok: true,
      origin: parsed.origin,
      respaldoUrl: `${parsed.origin}/app/respaldo-v4.html`,
      appUrl: `${parsed.origin}/app/index.html`,
    };
  }

  function buildLocalMigrationSteps(recordCount, hasRecentExport) {
    const exportDone = hasRecentExport && recordCount > 0;
    let exportDetail = "Tu biblioteca local está vacía en este origen. Si los recuerdos están en otro navegador o puerto, abrí esa instancia primero.";
    if (recordCount > 0) {
      exportDetail = hasRecentExport
        ? `Tenés ${recordCount} recuerdo(s) y un respaldo v4 registrado. Generá una copia nueva si agregaste cambios recientes.`
        : `Tenés ${recordCount} recuerdo(s) en este origen local. Exportá primero un archivo cifrado .archivito con una frase de al menos 12 caracteres.`;
    }
    return [
      {
        id: "export-local",
        title: "1. Exportar respaldo cifrado v4 en este origen local",
        detail: exportDetail,
        done: exportDone,
      },
      {
        id: "open-https",
        title: "2. Abrir la nueva URL HTTPS de Archivito",
        detail: "El navegador aísla IndexedDB por origen: http://localhost y https://tu-sitio.pages.dev no comparten recuerdos ni caché. Abrí /app/respaldo-v4.html en la URL HTTPS.",
        done: false,
      },
      {
        id: "preview-restore",
        title: "3. Analizar sin importar y restaurar en HTTPS",
        detail: "En el origen HTTPS elegí el archivo .archivito, pulsá «Analizar sin importar» con política «Cancelar si hay IDs repetidos» y luego restaurá atómicamente.",
        done: false,
      },
      {
        id: "verify-keep-backup",
        title: "4. Verificar SHA-256 y conservar copia offline",
        detail: "Comprobá en la biblioteca HTTPS el panel de integridad SHA-256 antes de cerrar localhost y guardá el archivo .archivito fuera del navegador (sirve también ante una pausa de Supabase Free).",
        done: false,
      },
    ];
  }

  function buildHttpsMigrationSteps(origin, recordCount) {
    const countNote = recordCount > 0
      ? `Este origen HTTPS ya tiene ${recordCount} recuerdo(s) en IndexedDB. Mantené la política «Cancelar si hay IDs repetidos» para evitar sobrescrituras.`
      : "Este origen HTTPS todavía no tiene recuerdos locales en IndexedDB: está listo para recibir la importación desde localhost.";
    return [
      {
        id: "confirm-origin",
        title: `1. Origen HTTPS confirmado (${origin})`,
        detail: `${countNote} Los recuerdos que hayas guardado antes en http://localhost viven en otra base IndexedDB separada.`,
        done: true,
      },
      {
        id: "select-v4",
        title: "2. Seleccionar el respaldo v4 exportado desde localhost",
        detail: "Usá la tarjeta «Restaurar copia v4» con tu archivo .archivito y su frase de contraseña; ejecutá primero «Analizar sin importar».",
        done: false,
      },
      {
        id: "verify-and-sync",
        title: "3. Verificar integridad SHA-256 y resguardar copia offline",
        detail: "Tras restaurar, verificá el panel de integridad SHA-256 en la biblioteca. Si usás nube compartida, iniciá sesión con Google y desbloqueá tu clave de 256 bits en RAM.",
        done: false,
      },
    ];
  }

  function buildMigrationPlan(params = {}) {
    const originInfo = params.originInfo || classifyOrigin(params.location);
    const recordCount = Number.isInteger(params.recordCount) && params.recordCount >= 0 ? params.recordCount : 0;
    const hasRecentExport = typeof params.lastExportIso === "string" && params.lastExportIso.trim().length > 0;

    if (originInfo.kind === "local" || originInfo.kind === "https-local") {
      return {
        mode: "export-from-local",
        badge: `Origen local (${originInfo.origin || originInfo.hostname})`,
        summary: "IndexedDB no se comparte entre localhost y una URL HTTPS. Migrá de forma explícita exportando un respaldo cifrado v4 aquí y restaurándolo en tu origen HTTPS.",
        showTargetHelper: true,
        primaryActionLabel: "Ir a exportar copia v4",
        primaryTargetSelector: "#export-password",
        steps: buildLocalMigrationSteps(recordCount, hasRecentExport),
      };
    }

    if (originInfo.kind === "https") {
      return {
        mode: "import-to-https",
        badge: `Origen HTTPS (${originInfo.origin})`,
        summary: "Estás en el origen HTTPS. Para traer recuerdos desde localhost, restaurá aquí el respaldo cifrado v4 que exportaste en tu equipo local.",
        showTargetHelper: false,
        primaryActionLabel: "Ir a restaurar copia v4",
        primaryTargetSelector: "#backup-file",
        steps: buildHttpsMigrationSteps(originInfo.origin, recordCount),
      };
    }

    return {
      mode: "unsafe-origin",
      badge: "Origen no recomendado",
      summary: "Abrí Archivito únicamente desde http://localhost (uso local) o mediante una URL HTTPS confiable. Evitá migrar recuerdos sobre HTTP remoto sin cifrar o file://.",
      showTargetHelper: false,
      primaryActionLabel: null,
      primaryTargetSelector: null,
      steps: [
        {
          id: "switch-secure-origin",
          title: "1. Cambiar a localhost o HTTPS",
          detail: "Web Crypto, IndexedDB aislado y el Service Worker PWA requieren un contexto seguro (https:// o http://localhost).",
          done: false,
        },
      ],
    };
  }

  function parseRecordCountFromText(text) {
    const tokens = String(text || "").trim().split(/\s+/);
    for (let i = 0; i < tokens.length - 1; i += 1) {
      if (/^\d+$/.test(tokens[i]) && tokens[i + 1].toLowerCase().startsWith("recuerdo")) {
        return Number.parseInt(tokens[i], 10);
      }
    }
    return 0;
  }

  function readLastExportIso(storage) {
    try {
      const value = storage?.getItem?.(LAST_EXPORT_STORAGE_KEY);
      return typeof value === "string" ? value : "";
    } catch {
      return "";
    }
  }

  function renderStepsList(doc, listEl, steps) {
    listEl.textContent = "";
    for (const step of steps) {
      const item = doc.createElement("li");
      item.dataset.stepId = step.id;
      const prefix = step.done ? "[Listo] " : "";
      const titleEl = doc.createElement("strong");
      titleEl.textContent = `${prefix}${step.title}: `;
      item.append(titleEl, doc.createTextNode(step.detail));
      listEl.append(item);
    }
  }

  function bindTargetUrlHelper(elements) {
    const { targetInput, targetCheckBtn, targetFeedback, targetLink } = elements;
    if (!targetInput || !targetCheckBtn || !targetFeedback || !targetLink) {
      return;
    }
    const handleValidate = () => {
      const check = validateTargetHttpsOrigin(targetInput.value);
      if (!check.ok) {
        targetFeedback.textContent = check.error;
        targetFeedback.classList.add("error");
        targetLink.hidden = true;
        targetLink.removeAttribute("href");
        return;
      }
      targetFeedback.textContent = `Destino HTTPS válido: ${check.origin}. El enlace abre la página de restauración sin enviar claves ni datos.`;
      targetFeedback.classList.remove("error");
      targetLink.href = check.respaldoUrl;
      targetLink.textContent = `Abrir restaurador en ${check.origin}`;
      targetLink.hidden = false;
    };
    targetCheckBtn.addEventListener("click", handleValidate);
    targetInput.addEventListener("keydown", event => {
      if (event.key === "Enter") {
        event.preventDefault();
        handleValidate();
      }
    });
  }

  function mountMigrationGuide(doc = root.document, options = {}) {
    if (!doc?.querySelector) {
      return null;
    }
    const container = doc.querySelector("#migration-guide");
    if (!container) {
      return null;
    }

    const badgeEl = doc.querySelector("#migration-origin-badge");
    const summaryEl = doc.querySelector("#migration-summary");
    const stepsEl = doc.querySelector("#migration-steps");
    const actionBtn = doc.querySelector("#migration-primary-action");
    const targetWrap = doc.querySelector("#migration-target-wrap");
    const targetInput = doc.querySelector("#migration-target-url");
    const targetCheckBtn = doc.querySelector("#migration-target-check");
    const targetFeedback = doc.querySelector("#migration-target-feedback");
    const targetLink = doc.querySelector("#migration-target-link");

    const getLocation = () => options.location || root.location;
    const getStorage = () => options.storage || root.localStorage;
    const getRecordCount = () => {
      if (typeof options.getRecordCount === "function") {
        return options.getRecordCount();
      }
      return parseRecordCountFromText(doc.querySelector("#diag-collection")?.textContent);
    };

    let currentPlan = null;

    function refresh() {
      const originInfo = classifyOrigin(getLocation());
      currentPlan = buildMigrationPlan({
        originInfo,
        recordCount: getRecordCount(),
        lastExportIso: readLastExportIso(getStorage()),
      });
      container.dataset.migrationMode = currentPlan.mode;
      if (badgeEl) {
        badgeEl.textContent = currentPlan.badge;
      }
      if (summaryEl) {
        summaryEl.textContent = currentPlan.summary;
      }
      if (stepsEl) {
        renderStepsList(doc, stepsEl, currentPlan.steps);
      }
      if (targetWrap) {
        targetWrap.hidden = !currentPlan.showTargetHelper;
      }
      if (actionBtn) {
        if (currentPlan.primaryActionLabel) {
          actionBtn.hidden = false;
          actionBtn.textContent = currentPlan.primaryActionLabel;
        } else {
          actionBtn.hidden = true;
        }
      }
      return currentPlan;
    }

    if (actionBtn) {
      actionBtn.addEventListener("click", () => {
        if (!currentPlan?.primaryTargetSelector) {
          return;
        }
        const targetEl = doc.querySelector(currentPlan.primaryTargetSelector);
        if (targetEl?.focus) {
          targetEl.focus();
        }
      });
    }

    bindTargetUrlHelper({ targetInput, targetCheckBtn, targetFeedback, targetLink });
    const ObserverCtor = options.Observer || root.MutationObserver;
    if (typeof ObserverCtor === "function") {
      const observer = new ObserverCtor(() => refresh());
      for (const selector of ["#diag-collection", "#diag-last-export"]) {
        const node = doc.querySelector(selector);
        if (node) {
          observer.observe(node, { childList: true, characterData: true, subtree: true });
        }
      }
    }
    refresh();
    return { refresh };
  }

  const api = Object.freeze({
    LAST_EXPORT_STORAGE_KEY,
    isLocalHostname,
    classifyOrigin,
    validateTargetHttpsOrigin,
    buildMigrationPlan,
    parseRecordCountFromText,
    mountMigrationGuide,
  });

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  root.ArchivitoMigrationGuide = api;

  if (root.document && typeof root.document.addEventListener === "function") {
    const start = () => mountMigrationGuide(root.document);
    if (root.document.readyState === "loading") {
      root.document.addEventListener("DOMContentLoaded", start, { once: true });
    } else {
      start();
    }
  }
})(globalThis);
