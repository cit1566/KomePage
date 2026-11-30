import { useEffect, useRef, useState, type FormEvent } from 'react';
import { filterIssues, issueCategories, parseIssues, validateIssue, type Category, type Issue, type IssueFields } from '@/libs/interestIssues';
import styles from './InterestIssuesPage.module.css';

const storageKey = 'kome.interest-issues.v1';
const blank: IssueFields = { title: '', url: '', note: '', category: '일반' };

function readIssues() {
  try { return { items: parseIssues(localStorage.getItem(storageKey)), error: '' }; }
  catch { return { items: [], error: '이 브라우저의 저장소를 읽을 수 없어요.' }; }
}

export default function InterestIssuesPage() {
  const [initial] = useState(readIssues);
  const [items, setItems] = useState(initial.items);
  const [form, setForm] = useState<IssueFields>(blank);
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<Category | ''>('');
  const [error, setError] = useState(initial.error);
  const [status, setStatus] = useState('');
  const titleRef = useRef<HTMLInputElement>(null);
  const visible = filterIssues(items, query, category);

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === null) setItems(parseIssues(event.newValue));
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  const persist = (next: Issue[]) => {
    try { localStorage.setItem(storageKey, JSON.stringify(next)); }
    catch { setError('이 브라우저에 저장하지 못했어요. 저장 공간과 브라우저 설정을 확인해 주세요.'); return false; }
    setItems(next);
    setError('');
    return true;
  };
  const reset = () => { setEditing(null); setForm(blank); setError(''); };
  const onSave = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const checked = validateIssue(form);
    if (!checked.ok) { setError(checked.message); return; }
    if (editing && !items.some(({ id }) => id === editing)) { setError('다른 탭에서 삭제된 이슈예요. 취소한 뒤 새로 추가해 주세요.'); return; }
    const entry = { id: editing ?? crypto.randomUUID(), ...checked.value };
    const next = editing ? items.map((item) => item.id === editing ? entry : item) : [entry, ...items];
    if (persist(next)) {
      setStatus(editing ? '이슈를 수정했어요.' : '이슈를 추가했어요.');
      reset();
      setCategory(''); setQuery('');
    }
  };
  const edit = ({ id, ...fields }: Issue) => {
    setEditing(id); setForm(fields); setError(''); setStatus(''); setDeleting(null);
    titleRef.current?.focus();
  };
  const remove = (id: string) => {
    if (!persist(items.filter((item) => item.id !== id))) return;
    if (editing === id) reset();
    setDeleting(null); setStatus('이슈를 삭제했어요.');
  };

  return <main className={styles.page}>
    <p className={styles.kicker}>READING NOTES</p>
    <h1>관심 이슈</h1>
    <p className={styles.intro}>다시 보고 싶은 기사나 주제의 출처와 메모를 모아 두세요.</p>
    <p className={styles.hint}>이 브라우저에만 저장돼요. 다른 기기와 동기화되거나 사이트에 공개되지 않아요.</p>
    <div className={styles.layout}>
      <section className={styles.panel} aria-labelledby="issue-form-title">
        <h2 id="issue-form-title">{editing ? '이슈 수정' : '새 이슈 추가'}</h2>
        <form className={styles.form} onSubmit={onSave} noValidate>
          <label>제목<input ref={titleRef} required maxLength={120} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
          <label>분류<select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as Category })}>{issueCategories.map((name) => <option key={name}>{name}</option>)}</select></label>
          <label>출처 링크 (선택)<input type="url" maxLength={2048} value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://" /></label>
          <label>메모 (선택)<textarea rows={3} maxLength={1000} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></label>
          <div className={styles.actions}>
            <button type="submit" className={styles.primary}>{editing ? '변경 저장' : '이슈 추가'}</button>
            {editing && <button type="button" onClick={reset}>취소</button>}
          </div>
        </form>
        {error && <p role="alert" className={styles.notice}>{error}</p>}
        <p role="status" className={styles.status}>{status}</p>
      </section>
      <section aria-labelledby="issue-list-title">
        <h2 id="issue-list-title">저장한 이슈</h2>
        <div className={styles.filters}>
          <label>검색<input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="제목, 메모 또는 링크" /></label>
          <label>분류 필터<select value={category} onChange={(e) => setCategory(e.target.value as Category | '')}><option value="">전체</option>{issueCategories.map((name) => <option key={name}>{name}</option>)}</select></label>
        </div>
        {visible.length ? <ul className={styles.list}>{visible.map((item) => <li className={styles.panel} key={item.id}>
          <span className={styles.tag}>{item.category}</span>
          <h3>{item.title}</h3>
          {item.note && <p className={styles.note}>{item.note}</p>}
          <div className={styles.actions}>
            {item.url && <a href={item.url} target="_blank" rel="noopener noreferrer" aria-label={`${item.title} 출처 열기 (새 탭)`}>출처 열기 ↗</a>}
            <button type="button" onClick={() => edit(item)} aria-label={`${item.title} 수정`}>수정</button>
            {deleting === item.id ? <>
              <button type="button" onClick={() => remove(item.id)}>삭제 확인</button>
              <button type="button" onClick={() => setDeleting(null)}>삭제 취소</button>
            </> : <button type="button" onClick={() => { setDeleting(item.id); setStatus(''); }} aria-label={`${item.title} 삭제`}>삭제</button>}
          </div>
        </li>)}</ul> : <p className={styles.empty}>{items.length ? '검색 조건과 일치하는 이슈가 없어요.' : '저장한 이슈가 없어요. 첫 이슈를 추가해 보세요.'}</p>}
      </section>
    </div>
  </main>;
}
