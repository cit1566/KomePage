import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../supabase/database.types';
import type { Issue, IssueFields } from '../interestIssues';

export type IssueViewer = Readonly<{ id: string; token: string }>;
type SavedIssue = Issue & { created_at: string };
const columns = 'id,title,url,note,category,created_at';

export function createInterestIssuesApi(client: SupabaseClient<Database>, viewer: IssueViewer, signal?: AbortSignal) {
  // Pin the bearer even if the shared client's current session changes before fetch.
  const { id, token } = viewer;
  async function list(): Promise<SavedIssue[]> {
    const rows: SavedIssue[] = [];
    const pageSize = 200;
    while (true) {
      const query = client.from('interest_issues').select(columns, { count: 'exact' })
        .eq('user_id', id).order('created_at', { ascending: false }).order('id', { ascending: false })
        .range(rows.length, rows.length + pageSize - 1).setHeader('Authorization', `Bearer ${token}`);
      const { data, error, count } = await (signal ? query.abortSignal(signal) : query);
      if (error) throw error;
      rows.push(...data);
      if (!data.length || (count !== null && rows.length >= count)) return rows;
    }
  }
  async function create({ title, url, note, category }: IssueFields) {
    const query = client.from('interest_issues').insert({ title, url, note, category })
      .select('id').setHeader('Authorization', `Bearer ${token}`);
    const { data, error } = await (signal ? query.abortSignal(signal) : query);
    if (error) throw error;
    if (data.length !== 1) throw new Error('Expected one inserted issue');
  }
  async function update(issueId: string, { title, url, note, category }: IssueFields) {
    const query = client.from('interest_issues').update({ title, url, note, category })
      .eq('id', issueId).eq('user_id', id).select('id').setHeader('Authorization', `Bearer ${token}`);
    const { data, error } = await (signal ? query.abortSignal(signal) : query);
    if (error) throw error;
    if (data.length !== 1) throw new Error('Expected one updated issue');
  }
  async function remove(issueId: string) {
    const query = client.from('interest_issues').delete()
      .eq('id', issueId).eq('user_id', id).select('id').setHeader('Authorization', `Bearer ${token}`);
    const { data, error } = await (signal ? query.abortSignal(signal) : query);
    if (error) throw error;
    if (data.length !== 1) throw new Error('Expected one deleted issue');
  }
  return { list, create, update, remove };
}
