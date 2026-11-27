"use client";
import { useEffect, useState } from "react";
import { ChevronRight, Folder, Loader2 } from "lucide-react";
import { api } from "./client";
import { Modal } from "./modal";

type FolderListing = {
  folders: { id: string; name: string }[];
  breadcrumbs: { id: string; name: string }[];
};
export function FolderMoveDialog({
  count,
  onClose,
  onMove,
}: {
  count: number;
  onClose: () => void;
  onMove: (folderId: string | null) => Promise<void>;
}) {
  const [retry, setRetry] = useState(0),
    [ready, setReady] = useState(false);
  const [parent, setParent] = useState<string | null>(null);
  const [listing, setListing] = useState<FolderListing>({
    folders: [],
    breadcrumbs: [],
  });
  const [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setLoading(true);
    setReady(false);
    setError("");
    api<FolderListing>(`v1/folders${parent ? `?parentId=${parent}` : ""}`)
      .then((result) => {
        if (active) {
          setListing(result);
          setReady(true);
        }
      })
      .catch((error) => {
        if (active) setError(error.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [parent, retry]);
  return (
    <Modal
      title={`Move ${count === 1 ? "file" : `${count} files`}`}
      description="Choose a destination. File links and visibility stay the same."
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <nav aria-label="Destination folder" className="folder-breadcrumbs">
        <button disabled={busy} onClick={() => setParent(null)}>
          All files
        </button>
        {listing.breadcrumbs.map((folder) => (
          <span key={folder.id}>
            <ChevronRight size={13} />
            <button disabled={busy} onClick={() => setParent(folder.id)}>
              {folder.name}
            </button>
          </span>
        ))}
      </nav>
      <div className="folder-picker-list" aria-busy={loading}>
        {loading ? (
          <p>
            <Loader2 size={16} className="spin" /> Loading folders…
          </p>
        ) : listing.folders.length ? (
          listing.folders.map((folder) => (
            <button
              disabled={busy}
              key={folder.id}
              onClick={() => setParent(folder.id)}
            >
              <Folder size={19} />
              {folder.name}
              <ChevronRight size={15} />
            </button>
          ))
        ) : (
          <p>No subfolders. You can move files into this folder.</p>
        )}
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
          {!ready && (
            <button
              className="text-button"
              onClick={() => setRetry((value) => value + 1)}
            >
              Retry loading folders
            </button>
          )}
        </p>
      )}
      <button
        className="button primary full"
        disabled={busy || loading || !ready}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            await onMove(parent);
            onClose();
          } catch (error) {
            setError((error as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? (
          <>
            <Loader2 size={16} className="spin" /> Moving…
          </>
        ) : (
          "Move here"
        )}
      </button>
    </Modal>
  );
}
