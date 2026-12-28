// A short message at the bottom of the screen, with an optional Undo: shown by any part of the app,
// drawn once by <Toast /> in App.

export type ToastMessage = { id: number; text: string; undo?: () => void };

let listener: ((t: ToastMessage | null) => void) | null = null;
let next = 1;

export function showToast(text: string, undo?: () => void) {
  listener?.({ id: next++, text, undo });
}

export function onToast(fn: (t: ToastMessage | null) => void) {
  listener = fn;
  return () => {
    if (listener === fn) listener = null;
  };
}
