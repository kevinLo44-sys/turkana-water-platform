let chain: Promise<void> = Promise.resolve();

/** Run device writes one at a time so the outbox cannot be updated twice at once. */
export function runSerial<T>(task: () => Promise<T>): Promise<T> {
  const run = chain.then(task, task);
  chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}
