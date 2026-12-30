import type { Project } from "./model.ts";
import type { Asset } from "./media.ts";

export type Snapshot = {
  title: string;
  project: Project;
  files: { id: string; name: string; file: Blob }[];
};
export function snapshot(data?: Snapshot) {
  return new Promise<Snapshot | undefined>((resolve, reject) => {
    const open = indexedDB.open("orbit-editor", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("snapshots");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction("snapshots", data ? "readwrite" : "readonly");
      const store = tx.objectStore("snapshots");
      const request = data ? store.put(data, "saved") : store.get("saved");
      tx.oncomplete = () => {
        db.close();
        resolve(data || request.result);
      };
      tx.onabort = () => {
        db.close();
        reject(
          new Error(
            "Could not access the saved project. Check available browser storage.",
          ),
        );
      };
    };
  });
}
export async function saveSnapshot(
  title: string,
  project: Project,
  assets: Asset[],
) {
  const files = await Promise.all(
    assets.map(async (a) => ({ name: a.name, id: a.id, file: a.file })),
  );
  return snapshot({ title, project, files });
}
