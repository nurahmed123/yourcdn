"use client";
import { safeImage, safeMedia } from "../lib/preview-policy";
import { useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  File,
  FileText,
  Loader2,
} from "lucide-react";
import { Modal } from "./modal";
import { fileSize, type LibraryFile } from "./file-selection";

export function FilePreview({
  file,
  onClose,
  previous,
  next,
}: {
  file: LibraryFile;
  onClose: () => void;
  previous?: () => void;
  next?: () => void;
}) {
  const [error, setError] = useState("");
  const [text, setText] = useState<string | null>(null);
  const [truncated, setTruncated] = useState(false);
  const image = safeImage(file.contentType);
  const media = safeMedia(file.contentType);
  const isText =
    file.contentType.startsWith("text/") ||
    /^(?:application\/(?:json|xml))$/.test(file.contentType);
  const url = `/api/v1/content/${encodeURIComponent(file.id)}?preview=1`;
  useEffect(() => {
    setError("");
    setText(null);
    setTruncated(false);
    if (!isText) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(url, {
          headers: { Range: "bytes=0-131071" },
          signal: controller.signal,
        });
        if (!response.ok)
          throw new Error("Preview unavailable. Your access may have changed.");
        const reader = response.body?.getReader();
        if (!reader) throw new Error("Preview unavailable.");
        const chunks: Uint8Array[] = [];
        let size = 0;
        try {
          while (size < 131072) {
            const { done, value } = await reader.read();
            if (done) break;
            const chunk = value.subarray(0, 131072 - size);
            chunks.push(chunk);
            size += chunk.length;
          }
        } finally {
          await reader.cancel().catch(() => undefined);
        }
        const buffer = new Uint8Array(size);
        let offset = 0;
        for (const chunk of chunks) {
          buffer.set(chunk, offset);
          offset += chunk.length;
        }
        if (!controller.signal.aborted) {
          setText(new TextDecoder().decode(buffer));
          setTruncated(file.size > size);
        }
      } catch (error) {
        if (!controller.signal.aborted) setError((error as Error).message);
      }
    })();
    return () => controller.abort();
  }, [url, isText, file.size]);
  useEffect(() => {
    const navigate = (event: KeyboardEvent) => {
      if (
        (event.target as HTMLElement).closest(
          "video,audio,input,textarea,select,[contenteditable=true]",
        )
      )
        return;
      if (event.key === "ArrowLeft" && previous) {
        event.preventDefault();
        previous();
      }
      if (event.key === "ArrowRight" && next) {
        event.preventDefault();
        next();
      }
    };
    document.addEventListener("keydown", navigate);
    return () => document.removeEventListener("keydown", navigate);
  }, [previous, next]);
  return (
    <Modal
      title={file.name}
      description={`${fileSize(file.size)} · ${file.visibility === "public" ? "Public" : "Private"}`}
      onClose={onClose}
      className="file-preview-dialog"
    >
      <div className="preview-navigation">
        <button
          type="button"
          className="button secondary small"
          disabled={!previous}
          onClick={previous}
          aria-label="Previous file"
        >
          <ChevronLeft size={16} /> Previous
        </button>
        <a
          className="button secondary small"
          href={`/api/v1/files/${file.id}/download`}
        >
          <Download size={16} /> Download
        </a>
        <button
          type="button"
          className="button secondary small"
          disabled={!next}
          onClick={next}
          aria-label="Next file"
        >
          Next <ChevronRight size={16} />
        </button>
      </div>
      <div className="file-preview-surface" key={file.id}>
        {error ? (
          <div className="preview-unavailable" role="status">
            <File size={36} />
            <p>{error}</p>
            <p>Try downloading the original file.</p>
          </div>
        ) : image ? (
          <img
            src={url}
            alt={file.name}
            onError={() => setError("This image could not be previewed.")}
          />
        ) : media ? (
          file.contentType.startsWith("video/") ? (
            <video
              controls
              playsInline
              preload="metadata"
              src={url}
              onError={() =>
                setError("Your browser could not play this video format.")
              }
            />
          ) : (
            <audio
              controls
              preload="metadata"
              src={url}
              onError={() =>
                setError("Your browser could not play this audio format.")
              }
            />
          )
        ) : isText ? (
          text === null ? (
            <Loader2 className="spin" aria-label="Loading preview" />
          ) : (
            <div className="text-file-preview">
              <pre>{text}</pre>
              {truncated && (
                <p>Showing the first 128 KB. Download for the full file.</p>
              )}
            </div>
          )
        ) : (
          <div className="preview-unavailable">
            <FileText size={42} />
            <h3>No browser preview for this file type</h3>
            <p>Download the original file to open it in its application.</p>
          </div>
        )}
      </div>
    </Modal>
  );
}
