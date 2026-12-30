'use strict';
const assert=require('node:assert/strict');
const record=require('./record-push.cjs');
const {taipei,escape,block,summarize,memberStats,SUMMARY_LIMIT,DETAIL_LIMIT,CONCURRENCY,MAX_ATTEMPTS}=record.test;
const noSleep=async()=>{};

async function scenario({race=false,duplicate=false,created=false,forced=false,large=false}={}) {
  let writes=0,attempts=0,summary='',head='head1';
  const trees=new Map();
  let index=duplicate ? [{id:'42'}] : large ? [{id:'40',actor:'older',branch:'main',workflow_created_at_taipei:'2026-10-29 00:00:00 +08:00',commits:[],detail:'pushes/40.md'}] : [];
  let readme='# Branch\n- 更新帳號：old\n- 更新時間：old\n\nKEEP ORIGINAL HISTORY\n';
  const github={rest:{repos:{
    compareCommitsWithBasehead:async()=>({data:{commits:[{sha:'code'}]}}),
    getCommit:async()=>({data:{commit:{message:'Fix <script> | sample\nbody',author:{name:'MM',date:'2026-10-29T16:00:00Z'},committer:{date:'2026-10-29T16:01:00Z'}},author:{login:'mm'},files:[{filename:'a|b.py',status:'modified',additions:3,deletions:1}]}}),
    getContent:async({path})=>large&&path.endsWith('index.json')?{data:{content:'',encoding:'none',sha:'indexBlob'}}:({data:{content:Buffer.from(path==='README.md'?readme:JSON.stringify(index)).toString('base64')}})
  },actions:{getWorkflowRun:async()=>({data:{created_at:'2026-10-29T16:02:03Z'}})},git:{
    getRef:async()=>({data:{object:{sha:head}}}),
    getCommit:async()=>({data:{tree:{sha:'baseTree'}}}),
    getBlob:async({file_sha})=>{assert.equal(file_sha,'indexBlob');return{data:{content:Buffer.from(JSON.stringify(index)).toString('base64')}};},
    createTree:async({tree})=>{trees.set('tree'+attempts,tree);return{data:{sha:'tree'+attempts}};},
    createCommit:async({parents})=>{assert.deepEqual(parents,[head]);return{data:{sha:'commit'+attempts}};},
    updateRef:async({force})=>{
      assert.equal(force,false); attempts++;
      if(race&&attempts===1){head='newUserHead';index=[{id:'41',actor:'another',branch:'main',workflow_created_at_taipei:'2026-10-30 00:01:00 +08:00',commits:[],detail:'pushes/41.md'}];throw Object.assign(new Error('race'),{status:422});}
      writes++;
    }
  }}};
  const context={repo:{owner:'team',repo:'project'},runId:42,actor:'mm',payload:{ref:'refs/heads/feature/test',before:created?'0'.repeat(40):'before',after:'code',sender:{login:'mm'},created,forced,commits:[{id:'code'}]}};
  await record({github,context,sleep:noSleep,core:{info:()=>{},summary:{addRaw:s=>{summary=s;return{write:async()=>{}};}}}});
  if(duplicate){assert.equal(writes,0);return;}
  assert.equal(writes,1);
  const tree=[...trees.values()].at(-1);
  const result=Object.fromEntries(tree.map(x=>[x.path,x.content]));
  const final=JSON.parse(result['docs/team-activity/index.json']);
  assert.equal(final.filter(x=>x.id==='42').length,1);
  assert.equal(final[0].actor,'mm');
  assert.equal(final[0].workflow_created_at_taipei,'2026-10-30 00:02:03 +08:00');
  assert(result['README.md'].includes('KEEP ORIGINAL HISTORY'));
  assert(summary.includes('&lt;script&gt; &#124; sample'));
  assert(summary.includes('a&#124;b.py'));
  assert(!summary.includes('<script>'));
  if(race)assert(final.some(x=>x.id==='41'));
  if(large)assert(final.some(x=>x.id==='40'));
  if(created)assert(final[0].scope.includes('建立新分支'));
  if(forced)assert(final[0].scope.includes('強制推送'));
}

// Failure and scale cases: a small in-memory repository that applies written trees to `files`.
function fakeRepo({files={},shas=['s1'],message=sha=>`m ${sha}`,filesOf=()=>[],updateRef=()=>{},head=()=>'h',unrelated=false,forced=false,payload={},parents=[{}],lostCheck=0}={}) {
  const calls={},infos=[],warnings=[],written=[];let tree,active=0,peak=0;
  const read=new Set();
  const count=name=>{calls[name]=(calls[name]||0)+1;return calls[name];};
  const fail=(status,text)=>{throw Object.assign(new Error(text),{status});};
  // Entries directly inside a folder, like the Contents API returns.
  const list=dir=>{
    const prefix=dir&&`${dir}/`, found=new Map();
    for(const p of Object.keys(files)) if(p.startsWith(prefix)) {
      const [name,...rest]=p.slice(prefix.length).split('/');
      found.set(name,{name,path:prefix+name,type:rest.length?'dir':'file',sha:prefix+name});
    }
    return [...found.values()];
  };
  const github={rest:{repos:{
    compareCommitsWithBasehead:async({page,per_page})=>{count('compare');if(unrelated)fail(404,'No common ancestor');return{data:{commits:shas.slice((page-1)*per_page,page*per_page).map(sha=>({sha,commit:{message:message(sha)},author:{login:'dev'}}))}};},
    getCommit:async({ref,page,per_page})=>{count('getCommit');peak=Math.max(peak,++active);await new Promise(setImmediate);active--;
      return{data:{commit:{message:message(ref),author:{name:'n',date:'2026-10-29T16:00:00Z'},committer:{date:'2026-10-29T16:00:00Z'}},author:{login:'dev'},parents,files:filesOf(ref).slice((page-1)*per_page,page*per_page)}};},
    getContent:async({path})=>{
      if(path in files) return{data:{content:Buffer.from(files[path]).toString('base64')}};
      const data=list(path);
      return data.length?{data}:fail(404,'Not Found');
    }
  },actions:{getWorkflowRun:async()=>({data:{created_at:'2026-10-29T16:02:03Z'}})},git:{
    getRef:async({ref})=>{read.add(ref);const sha=head(count('getRef'));return sha?{data:{object:{sha}}}:fail(404,'Not Found');},
    getCommit:async()=>({data:{tree:{sha:'t'}}}),
    // 'h' is the branch head, so its tree is the root folder.
    getTree:async({tree_sha})=>{if(lostCheck&&tree_sha!=='h')fail(lostCheck,'tree error');
      return{data:{tree:list(tree_sha==='h'?'':tree_sha).map(f=>({path:f.name,type:f.type==='dir'?'tree':'blob'}))}};},
    createTree:async args=>{tree=args.tree;return{data:{sha:'t2'}};},
    createCommit:async()=>({data:{sha:'c'}}),
    updateRef:async({ref})=>{const status=updateRef(count('updateRef'));if(status)fail(status,'rejected');written.push(ref);for(const f of tree)files[f.path]=f.content;}
  }}};
  const context={repo:{owner:'team',repo:'project'},runId:42,actor:'mm',payload:{ref:'refs/heads/main',before:'before',after:shas.at(-1),forced,sender:{login:'mm'},commits:shas.map(id=>({id,message:message(id),author:{username:'dev'}})),...payload}};
  const run=options=>record({...options,github,context,sleep:noSleep,core:{info:m=>infos.push(m),warning:m=>warnings.push(m),summary:{addRaw:()=>({write:async()=>{}})}}});
  return{run,written,read,files,calls,infos,warnings,peak:()=>peak,index:()=>JSON.parse(files['docs/team-activity/index.json']),detail:()=>files['docs/team-activity/pushes/42.md']};
}

async function extraCases() {
  // A missing end marker must not delete handwritten text, however many times it runs.
  const broken='# T\n<!-- team-activity:start -->\nold\n\n手寫內容\n';
  let twice=block(block(broken,'v1'),'v2');
  assert(twice.includes('手寫內容')&&twice.includes('v2')&&!twice.includes('v1'));
  assert(block(broken+'<!-- team-activity:end -->','$& $1').includes('$& $1'));

  // File names and commit messages are text, not Markdown.
  assert(!escape('__init__.py').includes('_'));
  assert(!escape('x](https://evil.example) [y').includes(']('));

  // Bot commits are left out of summaries unless nothing else is there.
  const bot={message:'docs: record team upload 1',author_login:'github-actions[bot]'};
  assert.equal(summarize([{message:'a'},bot,{message:'b'}]),'a；b');
  assert.equal(summarize([bot]),bot.message);
  // The message alone does not make a commit a bot commit.
  assert.equal(summarize([{message:'a'},{...bot,author_login:'mm'}]),`a；${bot.message}`);
  // Long summaries keep the newest commits and the total.
  const many=Array.from({length:SUMMARY_LIMIT+2},(_,i)=>({message:`c${i}`}));
  assert.equal(summarize(many),`${many.slice(2).map(c=>c.message).join('；')}（最新 ${SUMMARY_LIMIT} 筆，共 ${many.length} 筆）`);
  assert(!summarize(many.slice(2)).includes('共'));

  // Large push: paginated, bounded concurrency, detail only for the newest commits, order kept.
  const shas=Array.from({length:DETAIL_LIMIT+50},(_,i)=>`s${i}`);
  let r=fakeRepo({shas});await r.run();
  assert.equal(r.calls.compare,4);assert.equal(r.calls.getCommit,DETAIL_LIMIT);assert.equal(r.peak(),CONCURRENCY);
  assert.deepEqual(r.index()[0].commits.map(c=>c.sha),shas);
  assert.equal(r.index()[0].commits[0].message,'m s0');assert(r.index()[0].scope.includes('較舊的 50 筆'));

  // A commit with more than one page of files.
  r=fakeRepo({filesOf:()=>Array.from({length:150},(_,i)=>({filename:`f${i}.js`,status:'added',additions:1,deletions:0}))});await r.run();
  assert(r.detail().includes('f149.js')&&r.detail().includes('API 已完整回傳'));

  // A push to any branch is recorded on the default branch, labelled with its source; retries stay there too.
  for(const ref of ['refs/heads/feature/x','refs/heads/main']) {
    r=fakeRepo({updateRef:n=>n===1?409:0,payload:{ref,repository:{default_branch:'main'}}});await r.run();
    assert.deepEqual(r.written,['heads/main']);assert.deepEqual([...r.read],['heads/main']);
    assert.equal(r.index()[0].branch,ref.slice(11));
    // The README table names the source branch, in a column that matches its header.
    const [header,,row]=r.files['README.md'].split('\n').filter(l=>l.startsWith('|')).map(l=>l.split(' | '));
    assert.equal(header[2],'分支');assert.equal(row[2],ref.slice(11));assert.equal(row.length,header.length);
  }

  // Merge commits repeat the merged diff, so the detail says so.
  r=fakeRepo({parents:[{},{}]});await r.run();assert(r.detail().includes('合併提交'));
  r=fakeRepo();await r.run();assert(!r.detail().includes('合併提交：'));

  // Action inputs arrive as strings; bad values and non-push events fail with a clear message.
  r=fakeRepo({shas:['s1','s2','s3'],files:{'docs/team-activity/index.json':JSON.stringify([{id:'1',actor:'a',branch:'main',workflow_created_at_taipei:'2026-01-01 00:00:00 +08:00',commits:[],detail:'pushes/1.md'}])}});
  await r.run({readmeLimit:'1',summaryLimit:'2'});
  assert.equal(r.files['README.md'].split('\n').filter(l=>l.startsWith('| 20')).length,1);
  assert(r.files['README.md'].includes('（最新 2 筆，共 3 筆）'));
  assert(r.files['docs/team-activity/README.md'].includes('（最新 2 筆，共 3 筆）')&&r.files['docs/team-activity/README.md'].includes('pushes/1.md'));
  for(const bad of ['0','-1','1.5','abc','']) await assert.rejects(fakeRepo().run({readmeLimit:bad}),/readme-limit 必須是大於 0 的整數/);
  await assert.rejects(fakeRepo({payload:{before:undefined}}).run(),/只支援 push 事件/);

  // An existing readme.md is reused; README.md wins when both exist.
  for(const [names,used] of [[['readme.md'],'readme.md'],[['Readme.MD'],'Readme.MD'],[['readme.md','README.md'],'README.md']]) {
    const before=Object.fromEntries(names.map(n=>[n,`# ${n}\n手寫內容\n`]));
    const f=fakeRepo({files:{...before}});await f.run();
    assert.deepEqual(Object.keys(f.files).filter(n=>/^readme/i.test(n)).sort(),[...names].sort());
    for(const n of names) assert.equal(f.files[n].includes('team-activity:start'),n===used);
    assert(f.files[used].startsWith(before[used].trimEnd()));
  }

  // An empty commit message still gives a visible link and heading.
  let blank=fakeRepo({message:()=>''});await blank.run();
  assert(blank.files['README.md'].includes('[（無提交訊息）](')&&blank.detail().includes('### （無提交訊息）'));

  // Detail files missing from the index are reported; a failed check never fails the run.
  const oldEntry=id=>({id,actor:'a',branch:'main',workflow_created_at_taipei:'2026-01-01 00:00:00 +08:00',commits:[],detail:`pushes/${id}.md`});
  const withDetails=(ids,extra)=>fakeRepo({...extra,files:{'docs/team-activity/index.json':JSON.stringify([oldEntry('1')]),
    ...Object.fromEntries(ids.map(id=>[`docs/team-activity/pushes/${id}.md`,'x']))}});
  let lost=withDetails(['1','2','3']);await lost.run();
  assert.equal(lost.warnings.length,1);assert(lost.warnings[0].includes('少了 2 筆')&&lost.warnings[0].includes('2.md、3.md'));
  assert.equal(lost.index().length,2);
  lost=withDetails(['1','notes']);await lost.run();assert.deepEqual(lost.warnings,[]);
  lost=withDetails(['1','2'],{lostCheck:500});await lost.run();assert.deepEqual(lost.warnings,[]);assert.equal(lost.index().length,2);

  // Member totals: a commit counts once, for its author; merges and this system's commits are left out.
  const at=d=>`2026-01-0${d} 00:00:00 +08:00`;
  const c=(sha,author_login,message='m',more={})=>({sha,author_login,message,...more});
  assert.deepEqual(memberStats([
    {actor:'amy',workflow_created_at_taipei:at(3),commits:[c('1','amy'),c('2','bob'),c('m1','amy','Merge pull request #1 from x'),c('m2','amy','整合',{is_merge:true})]},
    {actor:'bob',workflow_created_at_taipei:at(2),commits:[c('2','bob'),c('3','bob','Merge sort 實作'),c('4','bob','Merge branch 說明',{is_merge:false}),c('5',null),
      c('b','github-actions[bot]','docs: record team upload 1')]},
    {actor:'amy',workflow_created_at_taipei:at(1),commits:[]},
  ]),[{login:'bob',uploads:1,commits:3,latest:at(2)},{login:'amy',uploads:2,commits:1,latest:at(3)},{login:null,uploads:0,commits:1,latest:null}]);
  let stats=fakeRepo({parents:[{},{}]});await stats.run();
  assert.equal(stats.index()[0].commits[0].is_merge,true);
  assert(stats.files['docs/team-activity/README.md'].includes('| mm | 1 | 0 | 2026-10-30 00:02:03 +08:00 |'));

  // Missing README and index are created.
  assert(r.files['README.md'].startsWith('# Project'));

  // Conflict markers in the index: clear error, nothing written.
  const conflicted='[\n<<<<<<< HEAD\n]';
  r=fakeRepo({files:{'docs/team-activity/index.json':conflicted}});
  await assert.rejects(r.run(),/不是有效的 JSON/);
  assert.equal(r.files['docs/team-activity/index.json'],conflicted);

  // Branch rule rejection fails at once; a transient 409 is retried up to the limit.
  r=fakeRepo({updateRef:()=>422});await assert.rejects(r.run(),{status:422});assert.equal(r.calls.updateRef,1);
  r=fakeRepo({updateRef:n=>n===1?409:0});await r.run();assert.equal(r.calls.updateRef,2);assert.equal(r.index().length,1);
  r=fakeRepo({updateRef:()=>409});await assert.rejects(r.run(),{status:409});assert.equal(r.calls.updateRef,MAX_ATTEMPTS);

  // Force push that rewrote the root commit: fall back to the payload; a normal push still reports the 404.
  r=fakeRepo({unrelated:true,forced:true,shas:['n1','n2']});await r.run();
  assert.deepEqual(r.index()[0].commits.map(c=>c.sha),['n1','n2']);assert(r.index()[0].scope.includes('無法比較'));
  r=fakeRepo({unrelated:true});await assert.rejects(r.run(),{status:404});

  // A renamed branch, or one created from existing history, is not an upload; a new branch with new commits is.
  const created={before:'0'.repeat(40),created:true};
  for(const commits of [[],undefined,[{id:'b',message:'docs: record team upload 1',author:{username:'github-actions[bot]'}}]]) {
    r=fakeRepo({payload:{...created,commits}});await r.run();
    assert.deepEqual(r.files,{});assert.deepEqual(r.calls,{});assert(r.infos[0].includes('nothing to record'));
  }
  r=fakeRepo({payload:{...created,commits:[{id:'b',message:'docs: record team upload 1',author:{username:'github-actions[bot]'}},{id:'s1',message:'m s1'}]}});await r.run();
  assert.equal(r.index()[0].commits.length,2);
  r=fakeRepo({payload:{...created,commits:[{id:'s1',message:'docs: record team upload 1',author:{username:'mm'}}]}});await r.run();
  assert.equal(r.index().length,1);

  // Branch deleted before recording, or between attempts: finish without error.
  r=fakeRepo({head:()=>null});await r.run();assert(r.infos[0].includes('no longer exists'));assert.equal(r.calls.updateRef,undefined);
  r=fakeRepo({head:n=>n===1?'h':null,updateRef:()=>422});await r.run();assert(r.infos.at(-1).includes('no longer exists'));
}

(async()=>{
  assert.equal(taipei('2026-10-29T16:02:03Z'),'2026-10-30 00:02:03 +08:00');
  assert.equal(escape('<x>|\n'),'&lt;x&gt;&#124; ');
  const once=block('original','one');assert.equal((block(once,'two').match(/team-activity:start/g)||[]).length,1);
  await scenario();await scenario({race:true});await scenario({duplicate:true});await scenario({created:true});await scenario({forced:true});await scenario({large:true});
  await extraCases();
  console.log('PASS: timestamp, escaping, README preservation, normal push, concurrent retry, rerun deduplication, new branch, forced push, index over 1 MB, broken markers, Markdown escaping, bot commit filter, 350-commit push, file pagination, corrupt index, branch rule, 409 retry, unrelated history, renamed branch, deleted branch, default-branch target, disguised commit, summary limit, merge label, action inputs, unsupported event, readme.md, empty message, lost records, member totals');
})().catch(e=>{console.error(e);process.exitCode=1;});
