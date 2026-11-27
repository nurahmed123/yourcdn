export function selectFile(
  orderedIds: string[],
  current: string[],
  id: string,
  anchor: string | null,
  options: { toggle?: boolean; range?: boolean } = {},
) {
  const index = orderedIds.indexOf(id);
  const start = anchor ? orderedIds.indexOf(anchor) : -1;
  if (options.range && index >= 0 && start >= 0) {
    const range = orderedIds.slice(
      Math.min(start, index),
      Math.max(start, index) + 1,
    );
    return options.toggle ? [...new Set([...current, ...range])] : range;
  }
  if (options.toggle)
    return current.includes(id)
      ? current.filter((value) => value !== id)
      : [...current, id];
  return [id];
}
export type LibraryFile = {
  id: string;
  name: string;
  size: number;
  contentType: string;
  visibility: "public" | "private";
  url: string;
  createdAt: string;
  source: string;
};
export const fileSize = (bytes: number) =>
  bytes < 1024
    ? `${bytes} B`
    : bytes < 1024 ** 2
      ? `${(bytes / 1024).toFixed(1)} KB`
      : bytes < 1024 ** 3
        ? `${(bytes / 1024 ** 2).toFixed(1)} MB`
        : `${(bytes / 1024 ** 3).toFixed(2)} GB`;
