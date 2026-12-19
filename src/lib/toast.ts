import { useSyncExternalStore } from "react";

export type ToastKind = "info" | "success" | "error" | "warning";

export interface ToastItem {
  id: number;
  kind: ToastKind;
  title: string;
  description?: string;
  duration: number;
}

let toasts: ToastItem[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export const toastStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  getSnapshot(): ToastItem[] {
    return toasts;
  },
  push(kind: ToastKind, title: string, description?: string, duration = 3600): number {
    const item: ToastItem = { id: nextId++, kind, title, description, duration };
    toasts = [...toasts.slice(-2), item];
    emit();
    return item.id;
  },
  dismiss(id: number) {
    toasts = toasts.filter((t) => t.id !== id);
    emit();
  },
};

export function toast(kind: ToastKind, title: string, description?: string, duration = 3600): number {
  return toastStore.push(kind, title, description, duration);
}

export function useToasts(): ToastItem[] {
  return useSyncExternalStore(toastStore.subscribe, toastStore.getSnapshot, toastStore.getSnapshot);
}
