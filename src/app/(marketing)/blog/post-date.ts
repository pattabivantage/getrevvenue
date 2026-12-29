/** Formats a post's yyyy-mm-dd date, e.g. "22 Dec 2026". Fixed locale and UTC so it renders the same everywhere. */
export const postDate = (d: string) =>
  new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));
