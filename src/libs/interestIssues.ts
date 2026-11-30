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

export const ISSUE_STORAGE_KEY = 'kome.interest-issues.v1';
type StorageSource = () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type ParsedIssues = { kind: 'ready'; raw: string | null; items: Issue[] } | { kind: 'corrupt'; raw: string };
type IssueSnapshot = ParsedIssues | { kind: 'unavailable' };
type WriteResult = { kind: 'saved'; snapshot: Extract<ParsedIssues, { kind: 'ready' }> } | { kind: 'changed'; snapshot: ParsedIssues } | { kind: 'failed' };

export function parseIssues(raw: string | null): ParsedIssues {
  if (raw === null) return { kind: 'ready', raw, items: [] };
  const corrupt = { kind: 'corrupt', raw } as const;
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return corrupt;
    const result: Issue[] = [];
    const ids = new Set<string>();
    for (const item of data) {
      if (typeof item?.id !== 'string' || !item.id || ids.has(item.id)) return corrupt;
      const checked = validateIssue(item);
      if (!checked.ok) return corrupt;
      ids.add(item.id);
      result.push({ id: item.id, ...checked.value });
    }
    return { kind: 'ready', raw, items: result };
  } catch { return corrupt; }
}

export function readIssueStorage(storage: StorageSource): IssueSnapshot {
  try { return parseIssues(storage().getItem(ISSUE_STORAGE_KEY)); }
  catch { return { kind: 'unavailable' }; }
}

export function saveIssueStorage(storage: StorageSource, expectedRaw: string | null, items: Issue[]): WriteResult {
  try {
    const store = storage();
    const current = parseIssues(store.getItem(ISSUE_STORAGE_KEY));
    if (current.kind !== 'ready' || current.raw !== expectedRaw) return { kind: 'changed', snapshot: current };
    const raw = JSON.stringify(items);
    store.setItem(ISSUE_STORAGE_KEY, raw);
    return { kind: 'saved', snapshot: { kind: 'ready', raw, items } };
  } catch { return { kind: 'failed' }; }
}

export function resetIssueStorage(storage: StorageSource, confirmedRaw: string): WriteResult {
  try {
    const store = storage();
    const current = parseIssues(store.getItem(ISSUE_STORAGE_KEY));
    if (current.kind !== 'corrupt' || current.raw !== confirmedRaw) return { kind: 'changed', snapshot: current };
    store.removeItem(ISSUE_STORAGE_KEY);
    return { kind: 'saved', snapshot: { kind: 'ready', raw: null, items: [] } };
  } catch { return { kind: 'failed' }; }
}

export function filterIssues<T extends Issue>(items: T[], query: string, category: Category | '') {
  const needle = query.trim().toLowerCase();
  return items.filter((item) => (!category || item.category === category)
    && [item.title, item.note, item.url].some((value) => value.toLowerCase().includes(needle)));
}
