"use client";
import { safeImage } from "../lib/preview-policy";
import {
  useEffect,
  useRef,
  useState,
  type Ref,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import {
  ChevronDown,
  ChevronRight,
  Copy,
  Eye,
  File,
  FileAudio,
  FileText,
  FileVideo,
  Folder,
  FolderInput,
  Globe2,
  Grid2X2,
  Image as ImageIcon,
  Keyboard,
  List,
  Loader2,
  LockKeyhole,
  Plus,
  Scissors,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { api } from "./client";
import { FilePreview } from "./file-preview";
import { FolderMoveDialog } from "./folder-move-dialog";
import { fileSize, selectFile, type LibraryFile } from "./file-selection";

const dragType = "application/x-yourcdn-files";
type FolderEntry = { id: string; name: string };
type Props = {
  searchRef?: Ref<HTMLInputElement>;
  files: LibraryFile[];
  folders: FolderEntry[];
  breadcrumbs: FolderEntry[];
  folderId: string | null;
  loading: boolean;
  cursor: string | null;
  canEdit: boolean;
  search: string;
  type: string;
  onSearch: (value: string) => void;
  onType: (value: string) => void;
  onNavigate: (folderId: string | null) => void;
  onUpload: (files?: globalThis.File[]) => void;
  onNewFolder: () => void;
  onReload: () => Promise<void>;
  onLoadMore: () => void;
  onDelete: (ids: string[]) => Promise<void>;
  onVisibility: (file: LibraryFile) => void;
  onNotify: (message: string) => void;
  onRenameFolder: (folder: FolderEntry) => void;
  onDeleteFolder: (folder: FolderEntry) => void;
};
function TypeIcon({ type, size = 20 }: { type: string; size?: number }) {
  const Icon = type.startsWith("image/")
    ? ImageIcon
    : type.startsWith("video/")
      ? FileVideo
      : type.startsWith("audio/")
        ? FileAudio
        : type.startsWith("text/") || type.includes("pdf")
          ? FileText
          : File;
  return <Icon size={size} strokeWidth={1.65} />;
}
function Thumbnail({ file }: { file: LibraryFile }) {
  const [failed, setFailed] = useState(false);
  return safeImage(file.contentType) && !failed ? (
    <img
      loading="lazy"
      draggable={false}
      src={`/api/v1/content/${file.id}?preview=1`}
      alt=""
      onError={() => setFailed(true)}
    />
  ) : (
    <TypeIcon type={file.contentType} size={42} />
  );
}
export function FileLibrary(props: Props) {
  const {
    files,
    folders,
    breadcrumbs,
    folderId,
    canEdit,
    loading,
    search,
    type,
  } = props;
  const [grid, setGrid] = useState(true),
    [sort, setSort] = useState("name");
  const [selected, setSelected] = useState<string[]>([]),
    [cut, setCut] = useState<LibraryFile[]>([]);
  const [preview, setPreview] = useState<string | null>(null),
    [moving, setMoving] = useState<LibraryFile[] | null>(null);
  const [busy, setBusy] = useState(false),
    [dropTarget, setDropTarget] = useState<string | null>(null),
    [externalDrag, setExternalDrag] = useState(false);
  const [help, setHelp] = useState(false),
    [moveProgress, setMoveProgress] = useState("");
  const root = useRef<HTMLDivElement>(null),
    anchor = useRef<string | null>(null),
    dragging = useRef<string[]>([]);
  const operations = useRef(false),
    context = useRef(folderId);
  context.current = folderId;
  const ordered = [...files].sort((a, b) =>
    sort === "name"
      ? a.name.localeCompare(b.name, undefined, { numeric: true })
      : sort === "size"
        ? b.size - a.size
        : +new Date(b.createdAt) - +new Date(a.createdAt),
  );
  const ids = ordered.map((file) => file.id);
  const chosen = ordered.filter((file) => selected.includes(file.id));
  const previewIndex = ordered.findIndex((file) => file.id === preview);
  const previewFile = ordered[previewIndex];
  useEffect(() => {
    setSelected([]);
    anchor.current = null;
    setPreview(null);
  }, [folderId, search, type]);
  useEffect(() => {
    setSelected((previous) =>
      previous.filter((id) => files.some((file) => file.id === id)),
    );
  }, [files]);

  function select(
    id: string,
    event: Pick<MouseEvent, "metaKey" | "ctrlKey" | "shiftKey">,
    toggle = false,
  ) {
    setSelected((previous) =>
      selectFile(ids, previous, id, anchor.current, {
        toggle: toggle || event.metaKey || event.ctrlKey,
        range: event.shiftKey,
      }),
    );
    if (!event.shiftKey) anchor.current = id;
  }
  function stageCut() {
    if (!canEdit || !chosen.length || busy) return;
    setCut(chosen);
    props.onNotify(
      `${chosen.length} file${chosen.length === 1 ? "" : "s"} cut. Open a folder and paste to move.`,
    );
  }
  async function move(targets: LibraryFile[], destination: string | null) {
    if (!canEdit || operations.current || !targets.length) return;
    operations.current = true;
    setBusy(true);
    const source = context.current;
    const results: { id: string; error?: string }[] = [];
    // A small bounded queue reuses the existing, authorized R2 move operation.
    const work = [...new Map(targets.map((file) => [file.id, file])).values()];
    let position = 0;
    await Promise.all(
      Array.from({ length: Math.min(3, work.length) }, async () => {
        while (position < work.length) {
          const file = work[position++];
          try {
            await api(`v1/files/${file.id}`, {
              method: "PATCH",
              body: JSON.stringify({ folderId: destination }),
            });
            results.push({ id: file.id });
          } catch (error) {
            results.push({ id: file.id, error: (error as Error).message });
          }
          setMoveProgress(
            `Moved ${results.filter((result) => !result.error).length} of ${work.length} files`,
          );
        }
      }),
    );
    const succeeded = results
      .filter((result) => !result.error)
      .map((result) => result.id);
    const failed = results.filter((result) => result.error);
    setCut((previous) =>
      previous.filter((file) => !succeeded.includes(file.id)),
    );
    setSelected((previous) => previous.filter((id) => !succeeded.includes(id)));
    // Do not overwrite a different folder if someone navigated while the transfer ran.
    try {
      if (source === context.current) await props.onReload();
    } finally {
      operations.current = false;
      setBusy(false);
      setMoveProgress("");
    }
    if (failed.length)
      throw new Error(
        `${succeeded.length} moved; ${failed.length} could not be moved. ${failed[0].error} You can retry the remaining files.`,
      );
    props.onNotify(
      `${succeeded.length} file${succeeded.length === 1 ? "" : "s"} moved.`,
    );
  }
  async function paste() {
    if (!cut.length || busy || !canEdit) return;
    try {
      await move(cut, folderId);
    } catch (error) {
      props.onNotify((error as Error).message);
    }
  }
  function keyboard(event: KeyboardEvent) {
    const target = event.target as HTMLElement;
    if (
      target.closest(
        "input,textarea,select,[contenteditable=true],[role=dialog]",
      ) ||
      preview ||
      moving
    )
      return;
    const modifier = event.metaKey || event.ctrlKey;
    if (modifier && event.key.toLowerCase() === "a") {
      event.preventDefault();
      setSelected(ids);
      return;
    }
    if (modifier && event.key.toLowerCase() === "x" && canEdit) {
      event.preventDefault();
      stageCut();
      return;
    }
    if (modifier && event.key.toLowerCase() === "v" && canEdit && cut.length) {
      event.preventDefault();
      void paste();
      return;
    }
    if (event.key === "Escape") {
      setSelected([]);
      setCut([]);
      return;
    }
    if (
      (event.key === " " || event.key === "Enter") &&
      selected.length === 1 &&
      !target.closest("button,a")
    ) {
      event.preventDefault();
      setPreview(selected[0]);
      return;
    }
    if (
      (event.key === "Delete" || event.key === "Backspace") &&
      canEdit &&
      selected.length &&
      !busy
    ) {
      event.preventDefault();
      void props.onDelete(selected);
      return;
    }
    if (
      (event.key === "ArrowDown" || event.key === "ArrowUp") &&
      ids.length &&
      !target.closest("button,a")
    ) {
      event.preventDefault();
      const focused =
        target.closest<HTMLElement>("[data-file-id]")?.dataset.fileId;
      const current = ids.indexOf(focused || selected.at(-1) || "");
      const index = Math.max(
        0,
        Math.min(
          ids.length - 1,
          current + (event.key === "ArrowDown" ? 1 : -1),
        ),
      );
      select(ids[index], event);
      root.current
        ?.querySelector<HTMLElement>(`[data-file-id="${ids[index]}"]`)
        ?.focus();
    }
  }
  function startDrag(event: DragEvent, file: LibraryFile) {
    if (!canEdit || busy) {
      event.preventDefault();
      return;
    }
    const targets = selected.includes(file.id) ? selected : [file.id];
    setSelected(targets);
    dragging.current = targets;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData(dragType, JSON.stringify(targets));
    event.dataTransfer.setData(
      "text/plain",
      `${targets.length} YourCDN file(s)`,
    );
  }
  function destinationEvents(id: string | null) {
    const marker = id ?? "root";
    return {
      onDragOver: (event: DragEvent) => {
        if (
          canEdit &&
          !busy &&
          event.dataTransfer.types.includes(dragType) &&
          dragging.current.length
        ) {
          event.preventDefault();
          event.stopPropagation();
          event.dataTransfer.dropEffect = "move";
          setDropTarget(marker);
        }
      },
      onDragLeave: (event: DragEvent) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node))
          setDropTarget(null);
      },
      onDrop: (event: DragEvent) => {
        if (
          !event.dataTransfer.types.includes(dragType) ||
          !canEdit ||
          !dragging.current.length ||
          busy
        )
          return;
        event.preventDefault();
        event.stopPropagation();
        setDropTarget(null);
        const targets = files.filter((file) =>
          dragging.current.includes(file.id),
        );
        dragging.current = [];
        if (id === folderId) return;
        void move(targets, id).catch((error) => props.onNotify(error.message));
      },
    };
  }
  function fileEvents(file: LibraryFile) {
    return {
      tabIndex: 0,
      draggable: canEdit && !busy,
      "data-file-id": file.id,
      onClick: (event: MouseEvent<HTMLElement>) => {
        if ((event.target as HTMLElement).closest("button,input,a,select"))
          return;
        event.currentTarget.focus();
        select(file.id, event);
      },
      onDoubleClick: (event: MouseEvent) => {
        if (!(event.target as HTMLElement).closest("button,input,a,select"))
          setPreview(file.id);
      },
      onDragStart: (event: DragEvent) => startDrag(event, file),
      onDragEnd: () => {
        dragging.current = [];
        setDropTarget(null);
      },
    };
  }
  async function copy(file: LibraryFile) {
    try {
      await navigator.clipboard.writeText(file.url);
      props.onNotify("File URL copied.");
    } catch {
      props.onNotify(
        "Clipboard unavailable. Open preview to download the file.",
      );
    }
  }
  function actions(file: LibraryFile) {
    return (
      <div className="drive-item-actions">
        <button
          className="icon-button"
          title="Preview"
          aria-label={`Preview ${file.name}`}
          onClick={() => setPreview(file.id)}
        >
          <Eye size={16} />
        </button>
        <button
          className="icon-button"
          title="Copy URL"
          aria-label={`Copy URL for ${file.name}`}
          onClick={() => void copy(file)}
        >
          <Copy size={15} />
        </button>
        {canEdit && (
          <button
            className="icon-button"
            title="Move to folder"
            aria-label={`Move ${file.name}`}
            disabled={busy}
            onClick={() =>
              setMoving(selected.includes(file.id) ? chosen : [file])
            }
          >
            <FolderInput size={16} />
          </button>
        )}
      </div>
    );
  }
  return (
    <div
      className={`drive-library ${externalDrag ? "external-drag" : ""}`}
      ref={root}
      tabIndex={-1}
      onKeyDown={keyboard}
      aria-label="File library"
      onDragOver={(event) => {
        if (canEdit && event.dataTransfer.types.includes("Files")) {
          event.preventDefault();
          event.dataTransfer.dropEffect = "copy";
          setExternalDrag(true);
        }
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node))
          setExternalDrag(false);
      }}
      onDrop={(event) => {
        if (canEdit && event.dataTransfer.types.includes("Files")) {
          event.preventDefault();
          setExternalDrag(false);
          props.onUpload(Array.from(event.dataTransfer.files));
        }
      }}
    >
      <div className="drive-heading">
        <nav aria-label="Folder path" className="drive-breadcrumbs">
          <button
            className={dropTarget === "root" ? "drop-target" : ""}
            onClick={() => props.onNavigate(null)}
            {...destinationEvents(null)}
          >
            All files
          </button>
          {breadcrumbs.map((folder) => (
            <span key={folder.id}>
              <ChevronRight size={16} />
              <button
                aria-current={folder.id === folderId ? "page" : undefined}
                className={dropTarget === folder.id ? "drop-target" : ""}
                onClick={() => props.onNavigate(folder.id)}
                {...destinationEvents(folder.id)}
              >
                {folder.name}
              </button>
            </span>
          ))}
        </nav>
        {canEdit && (
          <div className="drive-heading-actions">
            <button
              className="button secondary small"
              onClick={props.onNewFolder}
            >
              <Plus size={16} /> New folder
            </button>
            <button
              className="button primary small"
              onClick={() => props.onUpload()}
            >
              <Upload size={16} /> Upload
            </button>
          </div>
        )}
      </div>
      <div className="drive-controls">
        <label className="drive-search">
          <Search size={17} />
          <input
            ref={props.searchRef}
            placeholder="Search this folder"
            aria-label="Search files"
            value={search}
            onChange={(event) => props.onSearch(event.target.value)}
          />
          {search && (
            <button
              aria-label="Clear search"
              onClick={() => props.onSearch("")}
            >
              <X size={14} />
            </button>
          )}
        </label>
        <label className="drive-filter">
          <span className="sr-only">File type</span>
          <select
            aria-label="File type"
            value={type}
            onChange={(event) => props.onType(event.target.value)}
          >
            <option value="all">All types</option>
            <option value="image">Images</option>
            <option value="video">Videos</option>
            <option value="audio">Audio</option>
            <option value="application">Documents</option>
          </select>
        </label>
        <label className="drive-filter">
          <span className="sr-only">Sort files</span>
          <select
            aria-label="Sort files"
            value={sort}
            onChange={(event) => setSort(event.target.value)}
          >
            <option value="name">Name</option>
            <option value="newest">Newest first</option>
            <option value="size">Largest first</option>
          </select>
        </label>
        <div className="view-toggle" role="group" aria-label="File display">
          <button
            aria-label="List view"
            aria-pressed={!grid}
            className={!grid ? "selected" : ""}
            onClick={() => setGrid(false)}
          >
            <List size={17} />
          </button>
          <button
            aria-label="Grid view"
            aria-pressed={grid}
            className={grid ? "selected" : ""}
            onClick={() => setGrid(true)}
          >
            <Grid2X2 size={17} />
          </button>
        </div>
      </div>
      <div className="drive-actionbar" aria-label="Selection actions">
        {selected.length ? (
          <>
            <button
              className="icon-button"
              aria-label="Clear selection"
              onClick={() => setSelected([])}
            >
              <X size={17} />
            </button>
            <strong>{selected.length} selected</strong>
            {selected.length === 1 && (
              <button
                className="text-button"
                onClick={() => setPreview(selected[0])}
              >
                <Eye size={16} /> Preview
              </button>
            )}
            {canEdit && (
              <>
                <button
                  className="text-button"
                  disabled={busy}
                  onClick={() => setMoving(chosen)}
                >
                  <FolderInput size={16} /> Move
                </button>
                <button
                  className="text-button"
                  disabled={busy}
                  onClick={stageCut}
                >
                  <Scissors size={15} /> Cut
                </button>
                <button
                  className="text-button danger"
                  disabled={busy}
                  onClick={() => void props.onDelete(selected)}
                >
                  <Trash2 size={15} /> Delete
                </button>
              </>
            )}
          </>
        ) : (
          <span className="drive-hint">
            Double-click a file to preview. Ctrl / ⌘ + click to select more.
          </span>
        )}
        {cut.length > 0 && (
          <button
            className="button secondary small drive-paste"
            disabled={busy}
            onClick={() => void paste()}
          >
            <FolderInput size={15} /> Paste {cut.length} here
          </button>
        )}
        <button
          className="icon-button drive-help"
          aria-label="Keyboard shortcuts"
          aria-expanded={help}
          onClick={() => setHelp((value) => !value)}
        >
          <Keyboard size={18} />
        </button>
      </div>
      {help && (
        <div className="drive-shortcuts">
          <span>Ctrl / ⌘ + click: toggle selection</span>
          <span>Shift + click: select a range</span>
          <span>Ctrl / ⌘ + A: select loaded files</span>
          <span>Ctrl / ⌘ + X / V: cut / paste</span>
          <span>Space or Enter: preview</span>
          <span>Escape: clear selection / cut</span>
        </div>
      )}
      {busy && (
        <p role="status" className="drive-progress">
          <Loader2 className="spin" size={16} />{" "}
          {moveProgress || "Moving files…"}
        </p>
      )}
      {folders.length > 0 && (
        <section className="drive-folders" aria-label="Folders">
          <h3>Folders</h3>
          <div className="drive-folder-grid">
            {folders.map((folder) => (
              <div
                key={folder.id}
                className={`drive-folder ${dropTarget === folder.id ? "drop-target" : ""}`}
                {...destinationEvents(folder.id)}
              >
                <button
                  className="drive-folder-open"
                  disabled={busy}
                  onClick={() => props.onNavigate(folder.id)}
                >
                  <Folder size={24} fill="currentColor" strokeWidth={1} />
                  <span>{folder.name}</span>
                </button>
                {canEdit && (
                  <div className="drive-folder-menu">
                    <button
                      className="icon-button"
                      disabled={busy}
                      aria-label={`Rename ${folder.name}`}
                      onClick={() => props.onRenameFolder(folder)}
                    >
                      ···
                    </button>
                    <button
                      className="icon-button"
                      disabled={busy}
                      aria-label={`Delete folder ${folder.name}`}
                      onClick={() => props.onDeleteFolder(folder)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
      <section className="drive-files" aria-label="Files" aria-busy={loading}>
        <div className="drive-section-label">
          <h3>Files</h3>
          <span>{files.length} loaded</span>
        </div>
        {loading && !files.length ? (
          <div className="drive-empty">
            <Loader2 className="spin" />
            <p>Loading files…</p>
          </div>
        ) : !ordered.length ? (
          <div className="drive-empty">
            <Folder size={48} strokeWidth={1} />
            <h3>
              {search || type !== "all"
                ? "No matching files"
                : "A little room for your files"}
            </h3>
            <p>
              {search || type !== "all"
                ? "Try another name or file type."
                : "Drop files here to upload, or open a folder."}
            </p>
            {canEdit && (
              <button
                className="button secondary small"
                onClick={() => props.onUpload()}
              >
                <Upload size={15} /> Upload files
              </button>
            )}
          </div>
        ) : grid ? (
          <div className="drive-file-grid">
            {ordered.map((file) => (
              <article
                key={file.id}
                {...fileEvents(file)}
                aria-label={file.name}
                className={`drive-card ${selected.includes(file.id) ? "is-selected" : ""} ${cut.some((item) => item.id === file.id) ? "is-cut" : ""}`}
              >
                <div className="drive-card-top">
                  <label
                    className="drive-checkbox"
                    onClick={(event) => event.stopPropagation()}
                  >
                    <input
                      type="checkbox"
                      aria-label={`Select ${file.name}`}
                      checked={selected.includes(file.id)}
                      onClick={(event) => {
                        event.stopPropagation();
                        select(file.id, event, true);
                      }}
                      onChange={() => undefined}
                    />
                  </label>
                  <TypeIcon type={file.contentType} size={16} />
                  <strong title={file.name}>{file.name}</strong>
                </div>
                <div className="drive-thumbnail">
                  <Thumbnail file={file} />
                </div>
                <div className="drive-card-bottom">
                  <span>{fileSize(file.size)}</span>
                  {canEdit ? (
                    <button
                      className="icon-button"
                      aria-label={`Change visibility of ${file.name}`}
                      onClick={() => props.onVisibility(file)}
                    >
                      {file.visibility === "private" ? (
                        <LockKeyhole size={13} />
                      ) : (
                        <Globe2 size={13} />
                      )}
                    </button>
                  ) : file.visibility === "private" ? (
                    <LockKeyhole size={13} aria-label="Private" />
                  ) : (
                    <Globe2 size={13} aria-label="Public" />
                  )}
                  {actions(file)}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="drive-table-scroll">
            <table className="drive-table">
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      aria-label="Select all loaded files"
                      checked={ids.length > 0 && selected.length === ids.length}
                      onChange={(event) =>
                        setSelected(event.target.checked ? ids : [])
                      }
                    />
                  </th>
                  <th>Name</th>
                  <th>Visibility</th>
                  <th>Uploaded</th>
                  <th>Size</th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {ordered.map((file) => (
                  <tr
                    key={file.id}
                    {...fileEvents(file)}
                    aria-selected={selected.includes(file.id)}
                    className={`${selected.includes(file.id) ? "is-selected" : ""} ${cut.some((item) => item.id === file.id) ? "is-cut" : ""}`}
                  >
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Select ${file.name}`}
                        checked={selected.includes(file.id)}
                        onClick={(event) => {
                          event.stopPropagation();
                          select(file.id, event, true);
                        }}
                        onChange={() => undefined}
                      />
                    </td>
                    <td>
                      <div className="drive-table-name">
                        <TypeIcon type={file.contentType} />
                        <span title={file.name}>{file.name}</span>
                      </div>
                    </td>
                    <td>
                      {canEdit ? (
                        <button
                          className="drive-visibility"
                          onClick={() => props.onVisibility(file)}
                        >
                          {file.visibility === "public" ? (
                            <Globe2 size={13} />
                          ) : (
                            <LockKeyhole size={13} />
                          )}{" "}
                          {file.visibility}
                          <ChevronDown size={12} />
                        </button>
                      ) : (
                        <span>{file.visibility}</span>
                      )}
                    </td>
                    <td>
                      {new Date(file.createdAt).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </td>
                    <td>{fileSize(file.size)}</td>
                    <td>{actions(file)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <footer className="drive-footer">
        <span>
          {cut.length
            ? `${cut.length} file(s) ready to move · Escape to cancel cut`
            : "Your files stay in your workspace’s storage."}
        </span>
        {props.cursor && (
          <button
            className="button secondary small"
            disabled={loading}
            onClick={props.onLoadMore}
          >
            Load more
          </button>
        )}
      </footer>
      {externalDrag && (
        <div className="drive-drop-overlay">
          <Upload size={36} />
          <strong>Drop to upload to this folder</strong>
        </div>
      )}
      {previewFile && (
        <FilePreview
          key={previewFile.id}
          file={previewFile}
          onClose={() => setPreview(null)}
          previous={
            previewIndex > 0
              ? () => setPreview(ordered[previewIndex - 1].id)
              : undefined
          }
          next={
            previewIndex < ordered.length - 1
              ? () => setPreview(ordered[previewIndex + 1].id)
              : undefined
          }
        />
      )}
      {moving && (
        <FolderMoveDialog
          count={moving.length}
          onClose={() => {
            if (!busy) setMoving(null);
          }}
          onMove={(destination) => move(moving, destination)}
        />
      )}
    </div>
  );
}
