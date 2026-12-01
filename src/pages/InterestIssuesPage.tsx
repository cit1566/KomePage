import { LoadingSkeleton } from '@/components/LoadingSkeleton';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { createInterestIssuesApi, type IssueViewer } from '@/libs/api/interestIssues';
import { filterIssues, issueCategories, validateIssue, type Category, type IssueFields } from '@/libs/interestIssues';
import { isSupabaseConfigured, supabase } from '@/libs/supabase/supabase';
import styles from './InterestIssuesPage.module.css';

type ActiveSession = IssueViewer & { email?: string; generation: number };
type IssuesApi = ReturnType<typeof createInterestIssuesApi>;
type SavedIssue = Awaited<ReturnType<IssuesApi['list']>>[number];
type IssueList = { kind: 'loading' | 'error' } | { kind: 'ready'; items: SavedIssue[] };
const blank: IssueFields = { title: '', url: '', note: '', category: '일반' };
const issueDate = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'long', timeZone: 'Asia/Seoul' });
const iconPaths = {
  edit: 'M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z',
  arrow: 'M5 12h14m-6-6 6 6-6 6',
  down: 'm6 9 6 6 6-6',
  search: 'M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm2 9-4-4',
  external: 'M14 3h7v7m-11 4L21 3m0 11v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5',
  book: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z',
};

function Icon({ name, size = 16 }: { name: keyof typeof iconPaths; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={iconPaths[name]} /></svg>;
}

function IssueSource({ url, title }: Pick<IssueFields, 'url' | 'title'>) {
  let source: URL | undefined;
  try { source = url ? new URL(url) : undefined; } catch { /* A legacy link can be invalid. */ }
  if (!source || !['http:', 'https:'].includes(source.protocol) || source.username || source.password) {
    return <span className={styles.noSource}>개인 메모</span>;
  }
  return <a className={styles.source} href={source.href} target="_blank" rel="noopener noreferrer" aria-label={`${title} 출처 열기 (새 탭)`}>
    <span>{source.hostname.replace(/^www\./, '')}</span><Icon name="external" size={13} />
  </a>;
}

function IssuesHeader({ count }: { count?: number }) {
  return <header className={styles.hero}>
    <div className={styles.heroCopy}>
      <p className={styles.kicker}>Reading notes</p>
      <h1>관심 이슈</h1>
      <p className={styles.intro}>다시 읽고 싶은 기사와 오래 생각해 보고 싶은 주제를<br className={styles.heroBreak} /> 한곳에 차분히 모아둡니다.</p>
    </div>
    {count !== undefined && <div className={styles.summary} aria-label={`저장한 이슈 ${count}개`}>
      <span className={styles.count}>{String(count).padStart(2, '0')}</span>
      <span className={styles.countLabel}>Saved notes</span>
    </div>}
  </header>;
}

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
    {session ? <AccountIssues key={session.generation} viewer={session} />
      : <><IssuesHeader /><div className={styles.gate}>
        {!isSupabaseConfigured ? <p role="alert">관심 이슈 저장소가 설정되지 않았어요.</p>
        : session === undefined ? <p role="status">로그인 상태를 확인하는 중이에요.</p>
          : <><Icon name="book" size={25} /><p>관심 이슈를 보거나 저장하려면 로그인해 주세요.</p><Link className={styles.primary} to="/login?returnTo=%2Fissues">로그인 <Icon name="arrow" /></Link></>}
      </div></>}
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
  const edit = ({ id, title, url, note, category }: SavedIssue) => {
    setEditing(id); setForm({ title, url, note, category }); setError(''); setStatus(''); setDeleting(null);
    titleInput.current?.focus();
  };
  const remove = (id: string) => void write((api) => api.remove(id), () => {
    if (editing === id) resetForm();
    setDeleting(null);
  }, '이슈를 삭제했어요.');

  return <>
    <IssuesHeader count={snapshot.kind === 'ready' ? items.length : undefined} />
    <div className={styles.layout}>
      <section className={styles.editor} aria-labelledby="issue-form-title">
        <div className={styles.sectionHeading}>
          <div><p className={styles.kicker}>{editing ? 'Edit note' : 'New note'}</p><h2 id="issue-form-title">{editing ? '이슈 수정' : '새 이슈 추가'}</h2></div>
          <span className={styles.editorMark}><Icon name="edit" size={22} /></span>
        </div>
        <form className={styles.form} onSubmit={onSave} noValidate>
          <label>제목<input ref={titleInput} required maxLength={120} disabled={writing} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="어떤 주제를 기억할까요?" /></label>
          <label>분류<span className={styles.selectWrap}><select disabled={writing} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as Category })}>{issueCategories.map((name) => <option key={name}>{name}</option>)}</select><Icon name="down" size={14} /></span></label>
          <label><span>출처 링크 <small>(선택)</small></span><input type="url" maxLength={2048} disabled={writing} value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://" /></label>
          <label><span>메모 <small>(선택)</small></span><textarea rows={3} maxLength={1000} disabled={writing} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="기억하고 싶은 생각을 남겨보세요." /></label>
          <div className={styles.actions}>
            <button type="submit" className={styles.primary} disabled={!canWrite}>{editing ? '변경 저장' : '이슈 추가'} <Icon name="arrow" /></button>
            {editing && <button type="button" disabled={writing} onClick={resetForm}>취소</button>}
          </div>
        </form>
        {error && <p role="alert" className={styles.notice}>{error}</p>}
        <p role="status" className={styles.status}>{status || (writing ? '변경 내용을 저장하는 중이에요.' : '')}</p>
        <p className={styles.hint}>로그인 계정: <strong>{viewer.email ?? viewer.id}</strong><br />본인만 볼 수 있어요. 이전 브라우저 자료는 자동으로 옮기거나 삭제하지 않아요.</p>
      </section>
      <section className={styles.archive} aria-labelledby="issue-list-title">
        <div className={styles.sectionHeading}>
          <div><p className={styles.kicker}>Archive</p><h2 id="issue-list-title">저장한 이슈</h2></div>
          {snapshot.kind === 'ready' && <span className={styles.total}>총 {items.length}개</span>}
        </div>
        <div className={styles.filters}>
          <label><Icon name="search" /><input aria-label="저장한 이슈 검색" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="제목, 메모 또는 링크 검색" /></label>
          <label className={styles.selectWrap}><select aria-label="분류 필터" value={category} onChange={(e) => setCategory(e.target.value as Category | '')}><option value="">전체</option>{issueCategories.map((name) => <option key={name}>{name}</option>)}</select><Icon name="down" size={14} /></label>
        </div>
        {snapshot.kind === 'loading' ? <LoadingSkeleton shape="rows" label="관심 이슈를 불러오는 중이에요." />
          : snapshot.kind === 'error' ? <div className={styles.actions}>
            {!error && <p role="alert" className={styles.notice}>관심 이슈를 불러오지 못했어요.</p>}
            <button type="button" onClick={retryRead} disabled={writing}>다시 읽기</button>
          </div> : visible.length ? <ul className={styles.list}>{visible.map((item, index) => <li className={styles.entry} key={item.id}>
            <span className={styles.entryNumber} aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
            <div className={styles.entryContent}>
            <div className={styles.meta}><span className={styles.tag}>{item.category}</span>{Number.isFinite(Date.parse(item.created_at)) && <time dateTime={item.created_at}>{issueDate.format(new Date(item.created_at))}</time>}</div>
            <h3>{item.title}</h3>
            {item.note && <p className={styles.note}>{item.note}</p>}
            <div className={styles.entryFooter}>
              <IssueSource url={item.url} title={item.title} />
              <div className={styles.actions}>
              <button type="button" disabled={!canWrite} onClick={() => edit(item)} aria-label={`${item.title} 수정`}>수정</button>
              {deleting === item.id ? <>
                <button type="button" disabled={!canWrite} onClick={() => remove(item.id)}>삭제 확인</button>
                <button type="button" disabled={writing} onClick={() => setDeleting(null)}>삭제 취소</button>
              </> : <button type="button" disabled={!canWrite} onClick={() => { setDeleting(item.id); setStatus(''); }} aria-label={`${item.title} 삭제`}>삭제</button>}
              </div>
            </div>
            </div>
          </li>)}</ul> : <div className={styles.empty}><Icon name="book" size={26} /><p>{items.length ? '검색 조건과 일치하는 이슈가 없어요.' : '저장한 이슈가 없어요. 첫 이슈를 추가해 보세요.'}</p><span>{items.length ? '다른 검색어나 분류를 선택해 보세요.' : '마음에 남은 기사나 주제부터 기록해 보세요.'}</span></div>}
      </section>
    </div>
  </>;
}
