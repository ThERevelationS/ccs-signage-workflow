// Small helpers for reading records. Only positional reads, because the
// gateways that share this code run different SDK versions.
const PAGE = 500;

export const list = (value: any): any[] => (Array.isArray(value) ? value : []);
export const unique = <T>(values: T[]): T[] => [...new Set(values)];

export async function readAll(entity: any, query: any, fields?: string[]) {
  const rows: any[] = [];
  for (;;) {
    const page = await entity.filter(query, 'created_date', PAGE, rows.length, fields);
    rows.push(...page);
    if (page.length < PAGE) return rows;
  }
}