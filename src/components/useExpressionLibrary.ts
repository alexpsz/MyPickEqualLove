"use client";
import { useCallback, useEffect, useState } from "react";
import { PROJECT_ID, STORAGE_KEYS } from "../config/project";
import {
  loadBoardLibrary,
  mutateStoredExpressions,
  type BoardLibraryDocument,
  type BoardLibraryLoadResult,
} from "../utils/boardStorage";

export function useExpressionLibrary() {
  const [loaded, setLoaded] = useState<BoardLibraryLoadResult | null>(null);
  const [conflict, setConflict] = useState(false);
  const reload = useCallback(() => {
    try {
      setLoaded(
        loadBoardLibrary(localStorage, STORAGE_KEYS.boardLibrary, PROJECT_ID),
      );
      setConflict(false);
    } catch {
      setLoaded(null);
      setConflict(true);
    }
  }, []);
  useEffect(() => {
    reload();
    const changed = (event: StorageEvent) => {
      if (event.key === null || event.key === STORAGE_KEYS.boardLibrary)
        setConflict(true);
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, [reload]);
  const writable =
    !!loaded &&
    !conflict &&
    (loaded.status === "empty" || loaded.status === "loaded");
  const mutate = (
    update: (document: BoardLibraryDocument) => BoardLibraryDocument,
  ) => {
    if (!loaded || !writable) return false;
    try {
      const result = mutateStoredExpressions(
        localStorage,
        STORAGE_KEYS.boardLibrary,
        PROJECT_ID,
        loaded.raw,
        update,
      );
      if (!result.ok) {
        setConflict(true);
        return false;
      }
      setLoaded({
        document: result.document,
        raw: result.raw,
        status: "loaded",
      });
      return true;
    } catch {
      setConflict(true);
      return false;
    }
  };
  return { loaded, writable, conflict, reload, mutate };
}
