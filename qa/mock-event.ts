const handlers = new Map<string, Set<(event: { payload: unknown }) => void>>();

export async function listen<T>(
  event: string,
  callback: (event: { payload: T }) => void,
): Promise<() => void> {
  if (!handlers.has(event)) handlers.set(event, new Set());
  const set = handlers.get(event)!;
  const wrapped = callback as (event: { payload: unknown }) => void;
  set.add(wrapped);
  return () => {
    set.delete(wrapped);
  };
}

export function emit(event: string, payload: unknown) {
  for (const callback of handlers.get(event) ?? []) callback({ payload });
}
