// CLOUD-03 (Fase 1 · PR 2): suscriptor mínimo de señales opacas Realtime (sin DOM ni texto claro).
// Solo procesa identificadores opacos (archive_id, memory_id, operation_id, revision)
// y dispara un aviso coalescido para que el orquestador ejecute un pull autenticado.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const uuid = value => typeof value === "string" && UUID.test(value);
const fail = () => { throw new Error("Suscripción Realtime inválida."); };

export function validateSyncSignalPayload(payload, expectedArchiveId) {
  if (!uuid(expectedArchiveId) || !payload || typeof payload !== "object") {
    return null;
  }
  const row = payload.new;
  if (!row || typeof row !== "object" || Array.isArray(row)) {
    return null;
  }
  const revision = Number(row.revision);
  if (
    row.archive_id !== expectedArchiveId ||
    !uuid(row.memory_id) ||
    !uuid(row.operation_id) ||
    !Number.isSafeInteger(revision) ||
    revision < 1
  ) {
    return null;
  }
  const updatedAt = typeof row.updated_at === "string" ? row.updated_at : null;
  return {
    archiveId: row.archive_id,
    memoryId: row.memory_id,
    operationId: row.operation_id,
    revision,
    updatedAt,
  };
}

function mapChannelState(channelStatus) {
  if (channelStatus === "SUBSCRIBED") {
    return "subscribed";
  }
  if (channelStatus === "CLOSED") {
    return "stopped";
  }
  if (channelStatus === "CHANNEL_ERROR" || channelStatus === "TIMED_OUT") {
    return "degraded";
  }
  return null;
}

export function createRealtimeSignalSubscriber({
  client,
  archiveId,
  onSignal,
  onStatusChange,
  isAuthorized = () => true,
  coalesceMs = 350,
} = {}) {
  if (
    !client ||
    typeof client.channel !== "function" ||
    typeof client.removeChannel !== "function" ||
    !uuid(archiveId) ||
    typeof onSignal !== "function" ||
    typeof isAuthorized !== "function" ||
    !Number.isSafeInteger(coalesceMs) ||
    coalesceMs < 0 ||
    coalesceMs > 10000
  ) {
    fail();
  }

  let state = "idle";
  let channel = null;
  let timer = null;
  let pending = new Map();

  function setState(next) {
    if (state === next) {
      return;
    }
    state = next;
    try {
      onStatusChange?.(state);
    } catch {
      // Un fallo en el observador de UI nunca debe romper el ciclo de la suscripción.
    }
  }

  function flushPending() {
    timer = null;
    if (state === "stopped" || pending.size === 0) {
      pending.clear();
      return;
    }
    if (!isAuthorized()) {
      pending.clear();
      return;
    }
    const batch = [...pending.values()];
    pending = new Map();
    try {
      onSignal(batch);
    } catch {
      setState("degraded");
    }
  }

  function enqueueSignal(signal) {
    const previous = pending.get(signal.memoryId);
    if (!previous || signal.revision >= previous.revision) {
      pending.set(signal.memoryId, signal);
    }
    if (coalesceMs === 0) {
      flushPending();
      return;
    }
    if (timer === null) {
      timer = setTimeout(flushPending, coalesceMs);
    }
  }

  function handlePayload(payload) {
    if (state === "stopped" || !isAuthorized()) {
      return;
    }
    const signal = validateSyncSignalPayload(payload, archiveId);
    if (!signal) {
      return;
    }
    enqueueSignal(signal);
  }

  function syncRealtimeAuth() {
    if (typeof client.auth?.getSession !== "function" || typeof client.realtime?.setAuth !== "function") {
      return;
    }
    void Promise.resolve(client.auth.getSession())
      .then(res => {
        const token = res?.data?.session?.access_token;
        if (typeof token === "string" && token) {
          return client.realtime.setAuth(token);
        }
        return undefined;
      })
      .catch(() => {
        // Realtime reintentará autenticación ante el siguiente evento de sesión.
      });
  }

  return {
    status: () => state,
    start() {
      if (channel !== null) {
        return;
      }
      setState("subscribing");
      syncRealtimeAuth();
      const name = `archivito-signals:${archiveId}`;
      const nextChannel = client.channel(name);
      nextChannel.on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "archive_sync_signals",
          filter: `archive_id=eq.${archiveId}`,
        },
        handlePayload,
      );
      channel = nextChannel;
      nextChannel.subscribe(channelStatus => {
        if (channel !== nextChannel) {
          return;
        }
        const mapped = mapChannelState(channelStatus);
        if (mapped) {
          setState(mapped);
        }
      });
    },
    async stop() {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      pending.clear();
      const active = channel;
      channel = null;
      setState("stopped");
      if (active !== null) {
        try {
          await client.removeChannel(active);
        } catch {
          // Limpieza tolerante a fallos de red o socket ya cerrado.
        }
      }
    },
  };
}
