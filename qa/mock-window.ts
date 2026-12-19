let maximized = false;
const resizeHandlers = new Set<() => void>();

export function getCurrentWindow() {
  return {
    isMaximized: async () => maximized,
    onResized: async (callback: () => void) => {
      resizeHandlers.add(callback);
      return () => resizeHandlers.delete(callback);
    },
    minimize: async () => {},
    unminimize: async () => {},
    toggleMaximize: async () => {
      maximized = !maximized;
      for (const callback of resizeHandlers) callback();
    },
    close: async () => {},
  };
}
