import { expect, test } from 'bun:test';
import { profile, watchdog } from './profile';

test('an empty tool grant stays empty, omitted tools stay automatic and off beats strict', () => {
  const value = {role:'',guidance:'',keepProject:true,settings:{'advisor.syncBacklog':'strict'},watchdog:{advisors:[{name:'One',tools:[],syncBacklog:'off',includeReasoning:false},{name:'Two',scope:'subagent',syncBacklog:3}]}};
  expect(profile.parse(value)).toEqual(value);
});
test('reject ambiguous transcript IDs, invalid thresholds and grants that would silently fall back to default tools',()=>{
  for(const advisors of [[{name:'A B'},{name:'a-b'}],[{name:'A',tools:['wrong']}],[{name:'A',reviewInterval:0}],[{name:'A',maxNotesPerUpdate:33}],[{name:'A',syncBacklog:'2'}]]) expect(watchdog.safeParse({advisors}).success).toBe(false);
});
