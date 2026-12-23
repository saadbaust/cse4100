import "server-only";

const encoded = (name: string) =>
  `filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (letter) => `%${letter.charCodeAt(0).toString(16).toUpperCase()}`)}`;

/** The browser shows the file. */
export const inline = (name: string) => `inline; ${encoded(name)}`;
/** The browser saves the file. */
export const attachment = (name: string) => `attachment; ${encoded(name)}`;
