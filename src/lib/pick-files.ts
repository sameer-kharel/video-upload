// Turns what the user picked or dropped (files, a folder, folders inside folders)
// into one list of files to upload. Runs in the browser.
import { validateFile } from "@/lib/file-types";

export type PickedFile = {
  file: File;
  /** Where it was inside the picked folder, e.g. "Day 1/IMG_0012.jpg" (just the name for loose files). */
  path: string;
};

export type Picked = {
  files: PickedFile[];
  /** The folder's name when one folder was picked or dropped. */
  folderName: string | null;
};

export type SkippedFile = { path: string; reason: string };

/** At most this many files in one go, so a wrong folder (a whole drive) can't flood the workspace. */
export const MAX_FILES_AT_ONCE = 500;

// System and hidden files nobody means to share: .DS_Store, .git/…, Thumbs.db, __MACOSX/…
const IGNORED = /(^|\/)(\.[^/]*|__MACOSX|Thumbs\.db|desktop\.ini)(\/|$)/i;

/** Files from an <input type="file"> (with or without `webkitdirectory`). */
export function fromFileList(list: FileList | File[]): Picked {
  const files = Array.from(list).map((file) => ({ file, path: file.webkitRelativePath || file.name }));
  const top = files[0]?.path.includes("/") ? files[0].path.split("/")[0] : null;
  return {
    folderName: top,
    files: files.map(({ file, path }) => ({ file, path: top ? path.slice(top.length + 1) : path })),
  };
}

/** Files from a drop, opening any dropped folders (and the folders inside them). */
export async function fromDrop(data: DataTransfer): Promise<Picked> {
  // Entries must be taken during the drop event, before anything is awaited.
  const entries = Array.from(data.items)
    .filter((item) => item.kind === "file")
    .map((item) => item.webkitGetAsEntry?.())
    .filter((entry): entry is FileSystemEntry => Boolean(entry));
  if (entries.length === 0) return fromFileList(data.files);

  const singleFolder = entries.length === 1 && entries[0].isDirectory ? entries[0] : null;
  const files: PickedFile[] = [];
  const walk = async (entry: FileSystemEntry, prefix: string): Promise<void> => {
    if (files.length > MAX_FILES_AT_ONCE * 2) return; // far too many; stop reading
    if (entry.isFile) {
      const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));
      files.push({ file, path: prefix + entry.name });
      return;
    }
    if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      const inside = entry === singleFolder ? "" : `${prefix}${entry.name}/`;
      // readEntries returns the folder in batches; keep asking until it returns none.
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
        if (batch.length === 0) break;
        for (const child of batch) await walk(child, inside);
      }
    }
  };
  for (const entry of entries) await walk(entry, "");
  return { files, folderName: singleFolder?.name ?? null };
}

/**
 * Splits picked files into those to upload and those that can't be (empty or too
 * large). System and hidden files are left out without mention.
 */
export function sortPicked(picked: Picked, maxBytes: number) {
  const ready: PickedFile[] = [];
  const skipped: SkippedFile[] = [];
  for (const item of picked.files) {
    if (IGNORED.test(item.path) || IGNORED.test(item.file.name)) continue;
    const problem = validateFile(item.file, maxBytes);
    if (problem) skipped.push({ path: item.path, reason: problem.replace(/^That file is /, "").replace(/\.$/, "") });
    else ready.push(item);
  }
  ready.sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
  return { ready, skipped };
}
