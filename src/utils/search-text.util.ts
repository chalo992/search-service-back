const MAX_SEARCH_TEXT = 20000;

/** Junta todos los strings (recursivamente) de un objeto para indexarlos con $text. */
export function buildSearchText(value: unknown): string {
  const parts: string[] = [];
  let length = 0;
  const visit = (v: unknown, depth: number) => {
    if (length >= MAX_SEARCH_TEXT || depth > 6 || v == null) return;
    if (typeof v === 'string') {
      const s = v.replace(/\s+/g, ' ').trim();
      if (s && !/^https?:\/\//i.test(s)) {
        parts.push(s);
        length += s.length + 1;
      }
    } else if (typeof v === 'number') {
      parts.push(String(v));
    } else if (Array.isArray(v)) {
      v.forEach((item) => visit(item, depth + 1));
    } else if (typeof v === 'object') {
      Object.values(v as Record<string, unknown>).forEach((item) =>
        visit(item, depth + 1),
      );
    }
  };
  visit(value, 0);
  return parts.join(' ').slice(0, MAX_SEARCH_TEXT);
}
