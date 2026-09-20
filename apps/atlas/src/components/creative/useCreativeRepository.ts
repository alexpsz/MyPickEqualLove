"use client";
import { useEffect, useRef, useState } from "react";
import {
  currentJourneyDocument,
  type JourneyDocument,
  type JourneyDocumentReadResult,
} from "../../contracts/journey-document";
import {
  createBrowserJourneyRepository,
  ATLAS_JOURNEY_STORAGE_KEY_V1,
} from "../../storage/journey-storage";
import { validateCompareAndWriteJourneyInput } from "../../ports/journey-repository";

export function useCreativeRepository() {
  const repository = useRef<ReturnType<
    typeof createBrowserJourneyRepository
  > | null>(null);
  const [read, setRead] = useState<JourneyDocumentReadResult | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [generation, setGeneration] = useState(0);
  const generationRef = useRef(0);
  const readRef = useRef(read);
  function accept(next: JourneyDocumentReadResult) {
    readRef.current = next;
    setRead(next);
    generationRef.current += 1;
    setGeneration(generationRef.current);
  }
  async function reload() {
    if (repository.current) accept(await repository.current.read());
  }
  useEffect(() => {
    const repo = createBrowserJourneyRepository();
    repository.current = repo;
    let active = true;
    void repo.read().then((value) => {
      if (active) accept(value);
    });
    function change(event: StorageEvent) {
      if (event.key === null || event.key === ATLAS_JOURNEY_STORAGE_KEY_V1)
        void repo.read().then((value) => {
          if (active) accept(value);
        });
    }
    window.addEventListener("storage", change);
    return () => {
      active = false;
      repository.current = null;
      window.removeEventListener("storage", change);
    };
  }, []);
  async function commit(
    expectedGeneration: number,
    update: (current: JourneyDocument | null) => JourneyDocument,
  ) {
    const repo = repository.current;
    const snapshot = readRef.current;
    if (
      !repo ||
      busyRef.current ||
      expectedGeneration !== generationRef.current ||
      !snapshot ||
      !["valid", "absent"].includes(snapshot.status)
    )
      return false;
    busyRef.current = true;
    setBusy(true);
    try {
      const current = snapshot.status === "valid" ? snapshot.value : null;
      const validated = validateCompareAndWriteJourneyInput({
        expectedRevision: current
          ? { state: "present", revision: current.revision }
          : { state: "absent" },
        next: update(current),
      });
      if (!validated.ok) return false;
      const result = await repo.compareAndWrite(validated.value);
      accept(
        result.status === "committed" ? result.readback : await repo.read(),
      );
      return result.status === "committed";
    } catch {
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }
  return {
    read,
    document:
      read?.status === "valid" ? currentJourneyDocument(read.value) : null,
    writable: read?.status === "valid" || read?.status === "absent",
    busy,
    generation,
    commit,
    reload,
  };
}
