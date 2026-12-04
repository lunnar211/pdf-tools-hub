// Homepage universal drop zone → tool page file handoff. The dropped file
// lives only in memory for this browser tab (a module singleton): it is
// never uploaded, never persisted, and is consumed once by the next tool
// page that mounts. A refresh loses it — the tool page then asks for the
// file again, which is the honest behaviour.
let dropped: File | null = null;

export function setDroppedFile(file: File): void {
  dropped = file;
}

export function takeDroppedFile(): File | null {
  const f = dropped;
  dropped = null;
  return f;
}

export function hasDroppedFile(): boolean {
  return dropped !== null;
}
