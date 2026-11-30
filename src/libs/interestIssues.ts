export const issueCategories = ['일반', '기술', '산업', '사회', '문화'] as const;
export type Category = typeof issueCategories[number];
export type IssueFields = { title: string; url: string; note: string; category: Category };
export type Issue = IssueFields & { id: string };

export function validateIssue(input: unknown): { ok: true; value: IssueFields } | { ok: false; message: string } {
  const invalid = (message: string) => ({ ok: false as const, message });
  if (!input || typeof input !== 'object') return invalid('이슈의 내용이 올바르지 않아요.');
  const { title, url, note, category } = input as Partial<IssueFields>;
  if (typeof title !== 'string' || !title.trim() || title.trim().length > 120) return invalid('제목을 1~120자로 입력해 주세요.');
  if (typeof note !== 'string' || note.length > 1000 || !issueCategories.includes(category as Category)) return invalid('분류와 메모 내용을 확인해 주세요.');
  if (typeof url !== 'string' || url.length > 2048) return invalid('출처 링크를 확인해 주세요.');
  let source = '';
  if (url.trim()) {
    try {
      const parsed = new URL(url.trim());
      if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error('Invalid source');
      source = parsed.href;
      if (source.length > 2048) throw new Error('Long source');
    } catch {
      return invalid('출처는 로그인 정보가 포함되지 않은 HTTP(S) 주소로 입력해 주세요.');
    }
  }
  return { ok: true, value: { title: title.trim(), url: source, note: note.trim(), category: category as Category } };
}

export function parseIssues(raw: string | null): Issue[] {
  try {
    const data: unknown = JSON.parse(raw ?? '[]');
    if (!Array.isArray(data)) return [];
    const result: Issue[] = [];
    const ids = new Set<string>();
    for (const item of data) {
      if (typeof item?.id !== 'string' || !item.id || ids.has(item.id)) continue;
      const checked = validateIssue(item);
      if (checked.ok) {
        ids.add(item.id);
        result.push({ id: item.id, ...checked.value });
      }
    }
    return result;
  } catch { return []; }
}

export function filterIssues(items: Issue[], query: string, category: Category | '') {
  const needle = query.trim().toLowerCase();
  return items.filter((item) => (!category || item.category === category)
    && [item.title, item.note, item.url].some((value) => value.toLowerCase().includes(needle)));
}
