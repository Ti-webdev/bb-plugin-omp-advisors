import { useEffect, useRef, useState } from 'react';
import { definePluginApp, experimental_useThread, experimental_ProviderModelPicker as Picker, useRpc, type ExperimentalProviderModelPickerValue } from '@get-bb/plugin-sdk/app';
import { Button } from './components/ui/button';
import { Input } from './components/ui/input';
import { parse, stringify } from 'yaml';
import { profile, tools, tiers, backlog, type Profile, type Advisor } from './profile';
import type { rpcContract, State } from './server';

const grid = {display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(165px,100%),1fr))',gap:10};
const row = {display:'flex',flexWrap:'wrap',gap:12,alignItems:'center'} as const;
const field = {width:'100%',minWidth:0,padding:'5px 7px',border:'1px solid var(--border)',borderRadius:6,background:'var(--card)',color:'var(--foreground)'};
const modes = ['turn','agent-end'];
const retryOptions = ['enabled','modelFallback','waitForUsageReset','rateLimitWalksChain','usageAwareFallback'] as const;

function ModelChoice({value, environmentId, onChange}: {value?:string; environmentId?:string; onChange:(value:string)=>void}) {
  // BB also emits catalog corrections. Only explicit actions may edit the profile.
  const [selection, select] = useState<ExperimentalProviderModelPickerValue>(() => {
    const suffix = /:(off|auto|minimal|low|medium|high|xhigh|max)$/.exec(value ?? '');
    return {providerId:'acp-omp', model:suffix ? value!.slice(0,suffix.index) : value ?? '', reasoningLevel:suffix?.[1] ?? 'medium'};
  });
  const {model, reasoningLevel} = selection;
  const selected = reasoningLevel ? `${model}:${reasoningLevel}` : model;
  return <div className="flex min-w-0 flex-wrap items-center gap-1">
    <Picker allowProviderChange={false} className="max-w-full" routing={environmentId ? {kind:'environment',environmentId} : undefined}
      mixed={!model} value={selection} onChange={select}/>
    <Button size="sm" variant="outline" disabled={!model || selected===value} onClick={()=>onChange(selected)}>{value===undefined?'Insert':'Apply'}</Button>
    {value ? <Button size="sm" variant="ghost" onClick={()=>onChange('')}>Reset</Button> : value==='' && <small>Inherited</small>}
  </div>;
}

function Editor({threadId,environmentId}: {threadId?:string;environmentId?:string}) {
  const rpc = useRpc<typeof rpcContract>();
  const [state,setState] = useState<State>();
  const [draft,setDraft] = useState<Profile>();
  const [busy,setBusy] = useState(true);
  const [error,setError] = useState('');
  const [tab,setTab] = useState('Advisors');
  const [advanced,setAdvanced] = useState('');
  const advancedInput = useRef<HTMLTextAreaElement>(null);
  const [dirty,setDirty] = useState(false);
  const [saved,setSaved] = useState(false);
  async function load(action:'get'|'save'|'reset'|'import'='get') {
    setBusy(true); setError(''); setSaved(false);
    try {
      const input: {threadId?:string;save?:Profile|null;importUser?:boolean} = threadId ? {threadId} : {};
      if (action === 'reset') input.save = null;
      if (action === 'import') input.importUser = true;
      if (action === 'save') {
        const extra = parse(advanced) ?? {};
        if (typeof extra !== 'object' || Array.isArray(extra) || Object.keys(extra).some(k=>!['task.agentAdvisor','retry.fallbackChains'].includes(k))) throw new Error('Expected task.agentAdvisor and retry.fallbackChains maps');
        const settings = {...draft!.settings};
        delete settings['task.agentAdvisor']; delete settings['retry.fallbackChains'];
        const result = profile.safeParse({...draft,settings:{...settings,...extra}});
        if (!result.success) throw new Error(result.error.issues.map(i=>`${i.path.join('.')}: ${i.message}`).join('; '));
        // Cleared optional fields must be absent, not undefined, on the BB wire.
        input.save = JSON.parse(JSON.stringify(result.data));
      }
      const next = await rpc.call('advisors',input);
      const s = next.value.settings;
      if (action !== 'import') setState(next);
      setDraft(next.value);
      setAdvanced(stringify({'task.agentAdvisor':s['task.agentAdvisor'] ?? {},'retry.fallbackChains':s['retry.fallbackChains'] ?? {}}));
      setDirty(action === 'import'); setSaved(action==='save'||action==='reset');
    } catch(e) { setError(String(e)); }
    finally { setBusy(false); }
  }
  useEffect(()=>{ void load(); },[threadId]);
  if (!draft || !state) return <div>{error || 'Loading…'} {error && <Button variant="outline" onClick={()=>load()}>Retry</Button>}</div>;
  const {settings:s,watchdog:doc} = draft;
  const items = doc.advisors;
  function update(patch:Partial<Profile>) {
    setDraft({...draft!,...patch}); setDirty(true); setSaved(false);
  }
  function roster(advisors:Advisor[]) { update({watchdog:{...doc,advisors}}); }
  function edit(index:number,patch:Partial<Advisor>) {
    roster(items.map((a,i)=>i===index?{...a,...patch}:a));
  }
  function control(key:keyof Profile['settings'],title:string,options?:readonly string[],hint='0',min=0,max=Number.MAX_SAFE_INTEGER) {
    const value = s[key];
    const change = (v:unknown)=>update({settings:{...s,[key]:v}});
    return <label key={key}>{title}{options ? <select style={field} value={String(value ?? '')} onChange={e=>{
      const v=e.target.value; change(v===''?undefined:v==='true'?true:v==='false'?false:v);
    }}><option value="">OMP default</option>{options.map(v=><option key={v}>{v}</option>)}</select>
      : <input style={field} type="number" min={min} max={max} placeholder={hint} value={String(value ?? '')} onChange={e=>change(e.target.value===''?undefined:e.target.valueAsNumber)}/>}</label>;
  }
  const enabled = s['advisor.enabled'] ?? false;
  const bool = ['true','false'];
  const own = state.source === (threadId?'Thread':'BB');
  return <fieldset disabled={busy} className="flex min-w-0 flex-col gap-4 text-sm">
    <div style={row}>
      <label><input type="checkbox" checked={enabled} onChange={e=>update({settings:{...s,'advisor.enabled':e.target.checked}})}/> Enable advisors</label>
      {enabled && <small>Reviews use model tokens.</small>}
      <span style={{color:'var(--muted-foreground)'}}>{state.source==='OMP'?'OMP files · no BB override':state.source+' profile'}{dirty?' · Unsaved':saved?' · Saved for next turn':''}</span>
    </div>
    <div className="flex flex-wrap gap-1 border-b pb-2">{['Advisors','Policy','Prompts','Retries','Subagents & fallbacks'].map(t=><Button size="sm" variant="ghost" key={t} aria-pressed={t===tab} onClick={()=>setTab(t)}>{t}</Button>)}</div>
    <div className="grid min-w-0 gap-3">
      {tab==='Advisors' && <>
        {!items.length && <span>Empty roster uses the advisor role when enabled.</span>}
        {items.map((a,i)=><div key={i} style={{borderBottom:'1px solid var(--border)',paddingBottom:6,display:'flex',alignItems:'start',gap:8}}>
          <input type="checkbox" aria-label={`Enable ${a.name}`} checked={a.enabled!==false} onChange={e=>edit(i,{enabled:e.target.checked})}/>
          <details style={{flex:1,minWidth:0}}><summary style={{cursor:'pointer',display:'list-item',overflowWrap:'anywhere'}}>{a.name||'New advisor'} · <small style={{opacity:.7}}>{a.model||draft.role||'advisor role'}</small></summary>
            <div style={{...grid,marginBlock:10}}>
              <label>Name<Input value={a.name} onChange={e=>edit(i,{name:e.target.value})}/></label>
              <div className="col-span-full">Model & effort<ModelChoice key={a.model??''} environmentId={environmentId} value={a.model??''} onChange={model=>edit(i,{model:model||undefined})}/></div>
              <label>Scope<select style={field} value={a.scope??'all'} onChange={e=>edit(i,{scope:e.target.value as Advisor['scope']})}>{['all','main','subagent'].map(v=><option key={v}>{v}</option>)}</select></label>
              <label>Review<select style={field} value={a.reviewMode??'turn'} onChange={e=>edit(i,{reviewMode:e.target.value as Advisor['reviewMode']})}>{modes.map(v=><option key={v}>{v}</option>)}</select></label>
              <label>Every N updates<input style={field} type="number" min={1} placeholder="1" value={a.reviewInterval??''} onChange={e=>edit(i,{reviewInterval:e.target.value?e.target.valueAsNumber:undefined})}/></label>
              <label>Wait for backlog<select style={field} value={a.syncBacklog??''} onChange={e=>edit(i,{syncBacklog:(e.target.value||undefined) as Advisor['syncBacklog']})}><option value="">Inherit</option>{backlog.map(v=><option key={v}>{v}</option>)}</select></label>
              <label>Notes per update<input style={field} type="number" min={1} max={32} placeholder={String(doc.maxNotesPerUpdate??s['advisor.maxNotesPerUpdate']??4)} value={a.maxNotesPerUpdate??''} onChange={e=>edit(i,{maxNotesPerUpdate:e.target.value?e.target.valueAsNumber:undefined})}/></label>
              <label><input type="checkbox" checked={a.includeReasoning!==false} onChange={e=>edit(i,{includeReasoning:e.target.checked})}/> Include primary reasoning</label>
            </div>
            <label>Specialization<textarea rows={3} style={field} value={a.instructions??''} onChange={e=>edit(i,{instructions:e.target.value})}/></label>
            <div style={row}><label><input type="checkbox" checked={a.tools!==undefined} onChange={e=>edit(i,{tools:e.target.checked?[]:undefined})}/> Custom tools</label><small>{a.tools===undefined?'Default: read, grep, glob + available recall':'Empty = none. Editing and shell tools can change files.'}</small></div>
            {a.tools && <div style={{...grid,gridTemplateColumns:'repeat(auto-fit,minmax(130px,1fr))',gap:4,marginBlock:8}}>{tools.map(tool=><label key={tool}><input type="checkbox" checked={a.tools!.includes(tool)} onChange={e=>edit(i,{tools:e.target.checked?[...a.tools!,tool]:a.tools!.filter(t=>t!==tool)})}/> {tool}</label>)}</div>}
            <Button size="sm" variant="ghost" className="text-destructive" onClick={()=>roster(items.filter((_,j)=>j!==i))}>Remove from draft</Button>
          </details>
        </div>)}
        <div style={row}><Button variant="outline" size="sm" onClick={()=>roster([...items,{name:'Advisor '+(items.length+1)}])}>+ Add advisor</Button><Button variant="ghost" size="sm" onClick={()=>update({settings:{...s,'advisor.enabled':false}})}>All off</Button></div>
      </>}
      {tab==='Policy' && <>
        <div>Default model & effort<ModelChoice key={draft.role} environmentId={environmentId} value={draft.role} onChange={role=>update({role})}/></div>
        <div style={grid}>
          {control('tier.advisor','Service tier',tiers)}{control('advisor.syncBacklog','Wait for backlog',backlog)}
          {control('advisor.immuneTurns','Cooldown turns',undefined,'3')}{control('advisor.continueSeverity','Continue after final', ['nit','concern','blocker'])}
          {control('advisor.evictStaleResults','Evict old results',bool)}{control('display.advisorCollapsedLines','Preview lines · 0 = unlimited')}
          {control('advisor.maxNotesPerUpdate','Default notes / update',undefined,'4',1,32)}
          <label>Shared WATCHDOG limit<input style={field} type="number" min={1} max={32} placeholder="Inherit" value={doc.maxNotesPerUpdate??''} onChange={e=>update({watchdog:{...doc,maxNotesPerUpdate:e.target.value?e.target.valueAsNumber:undefined}})}/></label>
        </div>
        <span>When no advisors are listed</span><div style={grid}>{control('advisor.reviewMode','Review',modes)}{control('advisor.reviewInterval','Every N updates',undefined,'1',1)}</div>
      </>}
      {tab==='Prompts' && <>
        <label><input type="checkbox" checked={draft.keepProject} onChange={e=>update({keepProject:e.target.checked})}/> Merge project WATCHDOG files (project entries win on matching IDs)</label>
        <label>WATCHDOG.md<textarea style={field} rows={5} value={draft.guidance} onChange={e=>update({guidance:e.target.value})}/></label>
        <label>WATCHDOG.yml · shared instructions<textarea style={field} rows={5} value={doc.instructions??''} onChange={e=>update({watchdog:{...doc,instructions:e.target.value}})}/></label>
        <small>@file imports resolve relative to the OMP user directory.</small>
      </>}
      {tab==='Retries' && <><span>Retry settings also affect the primary model in this scope.</span><div style={grid}>
        {retryOptions.map(k=>control(`retry.${k}`,k,bool))}
        {control('retry.maxRetries','Max retries',undefined,'10')}{control('retry.baseDelayMs','Base delay · ms',undefined,'500')}{control('retry.maxDelayMs','Max delay · ms',undefined,'300000')}
        {control('retry.fallbackOn','Fallback on',['any','usage-limit','except-usage-limit'])}{control('retry.fallbackRevertPolicy','Return to primary',['cooldown-expiry','never'])}
        {control('retry.usageReservePct','Reserve %',undefined,'10',0,100)}{control('retry.usageReservePolicy','Reserve policy',['confirm','auto','fail-closed'])}
      </div></>}
      {tab==='Subagents & fallbacks' && <><small>YAML · agent → on, off or model selector. Fallback chains: advisor or exact model → ordered list of models. Shared with primary for matching selectors.</small>
        <textarea ref={advancedInput} aria-label="Agent policy and fallback chains" style={{...field,fontFamily:'monospace'}} rows={9} value={advanced} onChange={e=>{setAdvanced(e.target.value);setDirty(true);setSaved(false);}}/>
        <div>Insert model & effort at the cursor<ModelChoice environmentId={environmentId} onChange={model=>{
          const input = advancedInput.current;
          if (!input) return;
          input.setRangeText(model,input.selectionStart,input.selectionEnd,'end');
          setAdvanced(input.value);
          input.focus();
          setDirty(true);setSaved(false);
        }}/></div></>}
    </div>
    {error && <div role="alert" style={{overflowWrap:'anywhere'}}>{error}</div>}
    <div className="sticky bottom-0 flex flex-wrap gap-2 border-t bg-background py-3"><Button size="sm" onClick={()=>load('save')}>{threadId?'Save for this thread':'Save BB defaults'}</Button>
      {own && <Button size="sm" variant="outline" onClick={()=>load('reset')}>{threadId?'Use BB defaults':'Use OMP files'}</Button>}
      <Button size="sm" variant="ghost" onClick={()=>load('import')}>Import OMP files</Button>{dirty && <Button size="sm" variant="ghost" onClick={()=>load()}>Discard draft</Button>}
    </div>
    <small style={{opacity:.7}}>Changes apply on the next turn. OMP files stay unchanged. {threadId?'Imports read from this thread’s Mac. Thread settings replace BB defaults.':'Imports read from the BB server. Defaults apply on Macs with the runtime and no thread override.'}</small>
  </fieldset>;
}

export default definePluginApp(app=>{
  app.slots.experimental_tab({
    context:{kind:'thread'}, availability:'fixed', id:'advisors', title:'Advisors', icon:'MessageSquare', layout:'padded',
    useVisible:({threadId})=>experimental_useThread(threadId).thread?.providerId==='acp-omp',
    component:({threadId,environment})=><Editor key={threadId} threadId={threadId} environmentId={environment?.id}/>,
  });
  app.slots.settingsSection({id:'defaults',title:'Default advisors for BB',component:()=> <Editor/>});
});
