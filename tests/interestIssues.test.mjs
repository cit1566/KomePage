import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseIssues, validateIssue, filterIssues } from '../src/libs/interestIssues.ts';

test('a bookmarked issue requires a title and only accepts HTTP(S) source URLs without credentials', () => {
  assert.equal(validateIssue({title:' ',url:'',note:'',category:'일반'}).ok,false);
  for (const url of ['javascript:alert(1)','https://user:pass@example.com','data:text/html,Hi','/relative']) assert.equal(validateIssue({title:'A',url,note:'',category:'일반'}).ok,false);
  assert.deepEqual(validateIssue({title:' A ',url:'https://example.com',note:' B ',category:'기술'}),{ok:true,value:{title:'A',url:'https://example.com/',note:'B',category:'기술'}});
});

test('saved items are validated and filtering combines category and Korean search', () => {
  const a={id:'1',title:'기술 뉴스',url:'',note:'수소 엔진',category:'기술'};
  const b={...a,id:'2',category:'일반'};
  assert.deepEqual(parseIssues('{broken'),[]);
  assert.deepEqual(parseIssues(JSON.stringify([a,a,b,{...b,id:'3',url:'javascript:alert(1)'}])),[a,b]);
  assert.deepEqual(filterIssues([a,b],' 수소 ','기술'),[a]);
});
