import { collection } from "./db";
import { folderPath, isReservedRootFolder } from "./folders";
import { ApiError } from "./security";

// Physical R2 keys mirror the logical folder tree: "<folder>/<sub>/<name>",
// or just "<name>" at the bucket root. No hidden ID directories are added.
const MAX_KEY_BYTES = 1024;
const MAX_ATTEMPTS = 1000;

type Owner = { workspaceId: string };
type Probe = { head(key: string): Promise<unknown> };

export async function folderPrefix(p: Owner, folderId: string | null) {
  const names = (await folderPath(folderId, p as any)).map(
    (f: any) => f.name as string,
  );
  if (names.length && isReservedRootFolder(names[0]))
    throw new ApiError(
      400,
      `The top-level folder name "${names[0]}" is reserved. Rename the folder and try again.`,
    );
  return names.length ? `${names.join("/")}/` : "";
}

export function numberedName(name: string, n: number) {
  if (!n) return name;
  const dot = name.lastIndexOf(".");
  return dot > 0
    ? `${name.slice(0, dot)} (${n})${name.slice(dot)}`
    : `${name} (${n})`;
}

async function objectExists(storage: Probe, key: string) {
  try {
    await storage.head(key);
    return true;
  } catch (e: any) {
    if (
      e?.$metadata?.httpStatusCode === 404 ||
      e?.name === "NotFound" ||
      e?.name === "NoSuchKey"
    )
      return false;
    throw new ApiError(502, "Storage could not be checked. Please retry.");
  }
}

const reservationId = (workspaceId: string, key: string) =>
  `${workspaceId}:${key}`;

// Claims "<folder path>/<name>" for one file. If the name is taken (by another
// file or by an object already in the bucket) it becomes "name (1).ext", etc.
// Reservations are keyed by file ID, so retries for the same file reuse them.
export async function reserveObjectKey(
  p: Owner,
  storage: Probe,
  folderId: string | null,
  name: string,
  fileId: string,
) {
  const prefix = await folderPrefix(p, folderId);
  const keys = await collection("objectKeys");
  for (let n = 0; n < MAX_ATTEMPTS; n++) {
    const fileName = numberedName(name, n);
    const key = prefix + fileName;
    if (Buffer.byteLength(key) > MAX_KEY_BYTES)
      throw new ApiError(400, "The folder path and file name are too long.");
    const _id = reservationId(p.workspaceId, key);
    const held = await keys.findOne({ _id });
    if (held) {
      if (held.fileId === fileId) return { key, name: fileName };
      continue;
    }
    if (await objectExists(storage, key)) continue;
    try {
      await keys.insertOne({
        _id,
        workspaceId: p.workspaceId,
        key,
        fileId,
        createdAt: new Date(),
      });
      return { key, name: fileName };
    } catch (e: any) {
      if (e.code !== 11000) throw e;
      n--; // Lost a race; re-check the same name (it may be our own retry).
    }
  }
  throw new ApiError(409, "Too many files with this name exist in the folder.");
}

export async function releaseObjectKey(
  workspaceId: string,
  key: string,
  fileId: string,
) {
  await (
    await collection("objectKeys")
  ).deleteOne({ _id: reservationId(workspaceId, key), fileId });
}
