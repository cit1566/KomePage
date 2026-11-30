import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseIssues, validateIssue, filterIssues, readIssueStorage, saveIssueStorage, resetIssueStorage } from '../src/libs/interestIssues.ts';

test('a bookmarked issue requires a title and only accepts HTTP(S) source URLs without credentials', () => {
  assert.equal(validateIssue({title:' ',url:'',note:'',category:'일반'}).ok,false);
  for (const url of ['javascript:alert(1)','https://user:pass@example.com','data:text/html,Hi','/relative']) assert.equal(validateIssue({title:'A',url,note:'',category:'일반'}).ok,false);
  assert.deepEqual(validateIssue({title:' A ',url:'https://example.com',note:' B ',category:'기술'}),{ok:true,value:{title:'A',url:'https://example.com/',note:'B',category:'기술'}});
});

test('saved items are validated and filtering combines category and Korean search', () => {
  const a={id:'1',title:'기술 뉴스',url:'',note:'수소 엔진',category:'기술'};
  const b={...a,id:'2',category:'일반'};
  assert.deepEqual(parseIssues(JSON.stringify([a,b])).items,[a,b]);
  for (const raw of ['{broken', 'null', JSON.stringify([a,a]), JSON.stringify([a,{...b,url:'javascript:alert(1)'}])]) {
    assert.deepEqual(parseIssues(raw), { kind:'corrupt', raw });
  }
  assert.deepEqual(filterIssues([a,b],' 수소 ','기술'),[a]);
});

test('corrupt values are not overwritten and reset only removes the confirmed raw value', () => {
  let raw = '{broken';
  const storage = () => ({getItem: () => raw, setItem: (_key, next) => {raw = next}, removeItem: () => {raw = null}});
  assert.deepEqual(readIssueStorage(storage), { kind:'corrupt', raw:'{broken' });
  assert.equal(saveIssueStorage(storage, null, []).kind, 'changed');
  assert.equal(saveIssueStorage(storage, '{broken', []).kind, 'changed');
  assert.equal(resetIssueStorage(storage, 'other').kind, 'changed');
  assert.equal(raw, '{broken');
  assert.equal(resetIssueStorage(storage, '{broken').kind, 'saved');
  assert.deepEqual(readIssueStorage(storage), { kind:'ready', raw:null, items:[] });
});

test('denied access, quota failure and a parallel edit never report a successful write', () => {
  const denied = () => {throw new DOMException('denied','SecurityError')};
  assert.deepEqual(readIssueStorage(denied), { kind:'unavailable' });
  assert.equal(saveIssueStorage(denied, null, []).kind, 'failed');
  const quota = () => ({getItem:()=> '[]', setItem:()=>{throw new DOMException('full','QuotaExceededError')}});
  assert.equal(saveIssueStorage(quota, '[]', []).kind, 'failed');
  assert.equal(saveIssueStorage(quota, null, []).kind, 'changed');
});
