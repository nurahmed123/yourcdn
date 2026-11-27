export const safeImage = (type: string) =>
  /^image\/(?:png|jpeg|gif|webp|avif|bmp|x-icon|vnd\.microsoft\.icon)$/.test(
    type,
  );
export const safeMedia = (type: string) =>
  /^(?:audio|video)\/[\w.+-]+$/.test(type);
