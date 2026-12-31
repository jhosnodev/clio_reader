interface SaveBeforeCloseOptions {
  /** Pide al lector su estado final; termina cuando ha llegado. */
  readonly flush: () => Promise<unknown>;
  readonly save: () => Promise<void>;
  readonly timeoutMs: number;
}

/** Guarda la posición final del lector, o la última conocida si no responde a tiempo. */
export async function saveBeforeClose({
  flush,
  save,
  timeoutMs,
}: SaveBeforeCloseOptions): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, timeoutMs);
  });
  try {
    await Promise.race([flush(), timeout]);
  } catch {
    /* sin respuesta del lector: se guarda la última posición conocida */
  } finally {
    clearTimeout(timer);
  }
  await save();
}
