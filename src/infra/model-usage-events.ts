import {
  areDiagnosticsEnabledForProcess,
  emitTrustedDiagnosticEvent,
  getInternalDiagnosticEventSequence,
  type DiagnosticEventPayload,
} from "./diagnostic-events.js";

type DiagnosticUsageEvent = Extract<DiagnosticEventPayload, { type: "model.usage" }>;
type CoreModelUsageEventInput = Omit<DiagnosticUsageEvent, "seq" | "ts" | "type">;
type CoreModelUsageEventListener = (event: DiagnosticUsageEvent) => void;

const listeners = new Set<CoreModelUsageEventListener>();

function cloneModelUsageEvent(event: DiagnosticUsageEvent): DiagnosticUsageEvent {
  return Object.freeze(structuredClone(event)) as DiagnosticUsageEvent;
}

export function emitTrustedModelUsageDiagnosticEvent(event: CoreModelUsageEventInput): void {
  if (!areDiagnosticsEnabledForProcess()) {
    return;
  }
  emitTrustedDiagnosticEvent({
    type: "model.usage",
    ...event,
  });
  const enriched: DiagnosticUsageEvent = {
    type: "model.usage",
    ts: Date.now(),
    seq: getInternalDiagnosticEventSequence(),
    ...event,
  };
  for (const listener of listeners) {
    try {
      listener(cloneModelUsageEvent(enriched));
    } catch (err) {
      const errorMessage =
        err instanceof Error
          ? (err.stack ?? err.message)
          : typeof err === "string"
            ? err
            : String(err);
      console.error(`[model-usage-events] listener error seq=${enriched.seq}: ${errorMessage}`);
    }
  }
}

export function onCoreModelUsageEvent(listener: CoreModelUsageEventListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function resetCoreModelUsageEventsForTest(): void {
  listeners.clear();
}
