import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { createInterestIssuesApi, type IssueViewer } from '@/libs/api/interestIssues';
import { filterIssues, issueCategories, validateIssue, type Category, type Issue, type IssueFields } from '@/libs/interestIssues';
import { isSupabaseConfigured, supabase } from '@/libs/supabase/supabase';
import styles from './InterestIssuesPage.module.css';

type ActiveSession = IssueViewer & { email?: string; generation: number };
type IssueList = { kind: 'loading' | 'error' } | { kind: 'ready'; items: Issue[] };
type IssuesApi = ReturnType<typeof createInterestIssuesApi>;
const blank: IssueFields = { title: '', url: '', note: '', category: '일반' };

export default function InterestIssuesPage() {
  const [session, setSession] = useState<ActiveSession | null | undefined>(undefined);
  // Even an A → B → A sequence batched into one render starts a fresh subtree.
  const previous = useRef<{ id: string | null; generation: number }>({ id: null, generation: 0 });
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      const user = session?.user;
      const id = user && !user.is_anonymous ? user.id : null;
      if (id !== previous.current.id) previous.current = { id, generation: previous.current.generation + 1 };
      setSession(id && session ? { id, token: session.access_token, email: user?.email, generation: previous.current.generation } : null);
    });
    return () => subscription.unsubscribe();
  }, []);

  return <main className={styles.page}>
    <p className={styles.kicker}>READING NOTES</p>
    <h1>관심 이슈</h1>
    <p className={styles.intro}>다시 보고 싶은 기사나 주제의 출처와 메모를 모아 두세요.</p>
    {session ? <AccountIssues key={session.generation} viewer={session} />
      : !isSupabaseConfigured ? <p role="alert">관심 이슈 저장소가 설정되지 않았어요.</p>
        : session === undefined ? <p role="status">로그인 상태를 확인하는 중이에요.</p>
          : <><p>관심 이슈를 보거나 저장하려면 로그인해 주세요.</p><Link to="/login?returnTo=%2Fissues">로그인</Link></>}
  </main>;
}

function AccountIssues({ viewer }: { viewer: ActiveSession }) {
  const [snapshot, setSnapshot] = useState<IssueList>({ kind: 'loading' });
  const [form, setForm] = useState<IssueFields>(blank);
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<Category | ''>('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [writing, setWriting] = useState(false);
  const lifetime = useRef<AbortController | null>(null);
  const titleInput = useRef<HTMLInputElement | null>(null);
  const writingRef = useRef(false);
  const canWrite = !writing && snapshot.kind === 'ready';
  const items = snapshot.kind === 'ready' ? snapshot.items : [];
  const visible = filterIssues(items, query, category);

  const load = async (api: IssuesApi, signal: AbortSignal) => {
    try {
      const rows = await api.list();
      if (!signal.aborted) setSnapshot({ kind: 'ready', items: rows });
    } catch {
      if (!signal.aborted) setSnapshot({ kind: 'error' });
    }
  };
  const loadOnMount = useEffectEvent((signal: AbortSignal) => load(createInterestIssuesApi(supabase, viewer, signal), signal));
  useLayoutEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    queueMicrotask(() => { if (!controller.signal.aborted) void loadOnMount(controller.signal); });
    return () => { controller.abort(); lifetime.current = null; };
  }, []);
  const retryRead = () => {
    const signal = lifetime.current?.signal;
    if (!signal || signal.aborted || writingRef.current) return;
    setError('');
    setSnapshot({ kind: 'loading' });
    void load(createInterestIssuesApi(supabase, viewer, signal), signal);
  };
  const write = async (mutate: (api: IssuesApi) => Promise<void>, onSaved: () => void, success: string) => {
    const signal = lifetime.current?.signal;
    if (!signal || signal.aborted || !canWrite || writingRef.current) return;
    const api = createInterestIssuesApi(supabase, viewer, signal);
    writingRef.current = true;
    setWriting(true); setError(''); setStatus('');
    try {
      await mutate(api);
      if (signal.aborted) return;
      onSaved();
      setStatus(success);
      setSnapshot({ kind: 'loading' });
      await load(api, signal);
    } catch {
      if (signal.aborted) return;
      setError('변경 결과를 확인하지 못했어요. 다시 읽어 저장 여부를 먼저 확인해 주세요.');
      setSnapshot({ kind: 'error' });
    } finally {
      writingRef.current = false;
      if (!signal.aborted) setWriting(false);
    }
  };
  const onSave = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canWrite) return;
    const checked = validateIssue(form);
    if (!checked.ok) { setStatus(''); setError(checked.message); return; }
    void write((api) => editing ? api.update(editing, checked.value) : api.create(checked.value), () => {
      resetForm(); setCategory(''); setQuery('');
    }, editing ? '이슈를 수정했어요.' : '이슈를 추가했어요.');
  };
  const resetForm = () => { setEditing(null); setForm(blank); setError(''); };
  const edit = ({ id, ...fields }: Issue) => {
    setEditing(id); setForm(fields); setError(''); setStatus(''); setDeleting(null);
    titleInput.current?.focus();
  };
  const remove = (id: string) => void write((api) => api.remove(id), () => {
    if (editing === id) resetForm();
    setDeleting(null);
  }, '이슈를 삭제했어요.');

  return <>
    <p className={styles.hint}>로그인 계정: <strong>{viewer.email ?? viewer.id}</strong> · 본인만 볼 수 있어요. 이전 브라우저 자료는 자동으로 옮기거나 삭제하지 않아요.</p>
    <div className={styles.layout}>
      <section className={styles.panel} aria-labelledby="issue-form-title">
        <h2 id="issue-form-title">{editing ? '이슈 수정' : '새 이슈 추가'}</h2>
        <form className={styles.form} onSubmit={onSave} noValidate>
          <label>제목<input ref={titleInput} required maxLength={120} disabled={writing} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
          <label>분류<select disabled={writing} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as Category })}>{issueCategories.map((name) => <option key={name}>{name}</option>)}</select></label>
          <label>출처 링크 (선택)<input type="url" maxLength={2048} disabled={writing} value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://" /></label>
          <label>메모 (선택)<textarea rows={3} maxLength={1000} disabled={writing} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></label>
          <div className={styles.actions}>
            <button type="submit" className={styles.primary} disabled={!canWrite}>{editing ? '변경 저장' : '이슈 추가'}</button>
            {editing && <button type="button" disabled={writing} onClick={resetForm}>취소</button>}
          </div>
        </form>
        {error && <p role="alert" className={styles.notice}>{error}</p>}
        <p role="status" className={styles.status}>{status || (writing ? '변경 내용을 저장하는 중이에요.' : '')}</p>
      </section>
      <section aria-labelledby="issue-list-title">
        <h2 id="issue-list-title">저장한 이슈</h2>
        <div className={styles.filters}>
          <label>검색<input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="제목, 메모 또는 링크" /></label>
          <label>분류 필터<select value={category} onChange={(e) => setCategory(e.target.value as Category | '')}><option value="">전체</option>{issueCategories.map((name) => <option key={name}>{name}</option>)}</select></label>
        </div>
        {snapshot.kind === 'loading' ? <p role="status">관심 이슈를 불러오는 중이에요.</p>
          : snapshot.kind === 'error' ? <div className={styles.actions}>
            {!error && <p role="alert" className={styles.notice}>관심 이슈를 불러오지 못했어요.</p>}
            <button type="button" onClick={retryRead} disabled={writing}>다시 읽기</button>
          </div> : visible.length ? <ul className={styles.list}>{visible.map((item) => <li className={styles.panel} key={item.id}>
            <span className={styles.tag}>{item.category}</span>
            <h3>{item.title}</h3>
            {item.note && <p className={styles.note}>{item.note}</p>}
            <div className={styles.actions}>
              {item.url && <a href={item.url} target="_blank" rel="noopener noreferrer" aria-label={`${item.title} 출처 열기 (새 탭)`}>출처 열기 ↗</a>}
              <button type="button" disabled={!canWrite} onClick={() => edit(item)} aria-label={`${item.title} 수정`}>수정</button>
              {deleting === item.id ? <>
                <button type="button" disabled={!canWrite} onClick={() => remove(item.id)}>삭제 확인</button>
                <button type="button" disabled={writing} onClick={() => setDeleting(null)}>삭제 취소</button>
              </> : <button type="button" disabled={!canWrite} onClick={() => { setDeleting(item.id); setStatus(''); }} aria-label={`${item.title} 삭제`}>삭제</button>}
            </div>
          </li>)}</ul> : <p className={styles.empty}>{items.length ? '검색 조건과 일치하는 이슈가 없어요.' : '저장한 이슈가 없어요. 첫 이슈를 추가해 보세요.'}</p>}
      </section>
    </div>
  </>;
}
