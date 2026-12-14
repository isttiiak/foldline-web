"use client";

import { useSyncExternalStore } from "react";

export type ShelfView = "grid" | "list";

export const SHELF_VIEW_STORAGE_KEY = "foldline:library-view";
const VIEW_CHANGE_EVENT = "foldline:library-view-change";

function readStoredView(): ShelfView {
  try {
    return window.localStorage.getItem(SHELF_VIEW_STORAGE_KEY) === "list"
      ? "list"
      : "grid";
  } catch {
    return "grid";
  }
}

function subscribe(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === SHELF_VIEW_STORAGE_KEY) {
      onChange();
    }
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(VIEW_CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(VIEW_CHANGE_EVENT, onChange);
  };
}

/** Persist the reader's preferred shelf layout in browser storage. */
export function setShelfView(view: ShelfView) {
  try {
    window.localStorage.setItem(SHELF_VIEW_STORAGE_KEY, view);
  } catch {
    // Ignore storage errors in restricted contexts.
  }
  window.dispatchEvent(new Event(VIEW_CHANGE_EVENT));
}

/** Current shelf layout ("grid" or "list"), synced with localStorage without hydration mismatch. */
export function useShelfView(): [ShelfView, (view: ShelfView) => void] {
  const view = useSyncExternalStore<ShelfView>(
    subscribe,
    readStoredView,
    () => "grid",
  );
  return [view, setShelfView];
}
