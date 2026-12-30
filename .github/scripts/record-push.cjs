'use strict';

// README 自動區塊顯示的最近筆數（action 參數 readme-limit）；總表與 index.json 一律保留全部。
const README_LIMIT = 100;
// 每筆摘要列出的最新提交數（action 參數 summary-limit）；完整清單保留在明細與 index.json。
const SUMMARY_LIMIT = 5;
// 單次上傳逐筆查詢檔案明細的提交上限；更舊的提交只記錄訊息，避免用盡 GITHUB_TOKEN 每小時 1,000 次的額度。
const DETAIL_LIMIT = 300;
const CONCURRENCY = 8;
const MAX_ATTEMPTS = 6;
const GUIDE_URL = 'https://github.com/ccalice07/AutoRecordSystem/blob/main/docs/team-activity/GUIDE.md';
const RECORD_DIR = 'docs/team-activity';
const INDEX_PATH = `${RECORD_DIR}/index.json`;
const BOT_COMMIT = 'docs: record team upload ';

const escape = value => String(value ?? '未記錄').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/[|\\`*_~\[\]]/g, ch => `&#${ch.charCodeAt(0)};`).replace(/[\r\n]/g, ' ');
// Git 允許空白的提交訊息；補上文字，標題與連結才看得到。
const title = c => escape(c.message.split('\n')[0] || '（無提交訊息）');
const taipei = value => new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
}).format(new Date(value)) + ' +08:00';

function block(readme, body) {
  const start = '<!-- team-activity:start -->';
  const end = '<!-- team-activity:end -->';
  const section = `${start}\n${body}\n${end}`;
  // 只取代中間沒有另一個開始標記的成對區塊；標記殘缺時才不會連手寫內容一起刪除。
  const pair = new RegExp(`${start}(?:(?!${start})[\\s\\S])*?${end}`);
  if (pair.test(readme)) return readme.replace(pair, () => section);
  return readme.trimEnd() + '\n\n' + section + '\n';
}

function report(r, repo) {
  const base = `https://github.com/${repo}`;
  const lines = [`# 上傳紀錄 ${r.id}`, '', `- 分支：${escape(r.branch)}`,
    `- 上傳 GitHub 帳號：${escape(r.actor)}；原事件 sender：${escape(r.sender)}`,
    `- 工作流程建立時間：${r.workflow_created_at_taipei}（GitHub 伺服器時間，非電腦 commit 時間）`,
    `- 實際登錄時間：${r.recorded_at_taipei}`,
    `- [Actions 執行紀錄](${r.run_url})`,
    `- 前版本：${r.before}；新版本：[${r.after}](${base}/commit/${r.after})`,
    `- 強制推送：${r.forced}；新分支：${r.created}`,
    `- 收錄範圍：${escape(r.scope)}`, '',
    '## 提交與修改檔案', '',
    '下方為提交者原本撰寫的訊息與 GitHub 差異統計；不代表程式已通過測試。機器人整理提交可能出現在合併歷史中，會保留其來源。', ''];
  for (const c of r.commits) {
    lines.push(`### ${title(c)}`, '',
      `- [${c.sha}](${base}/commit/${c.sha})`,
      `- GitHub 作者：${escape(c.author_login)}；Git 作者名稱：${escape(c.author_name)}`,
      `- 作者時間：${c.author_time ? taipei(c.author_time) : '未記錄'}；提交者時間：${c.committer_time ? taipei(c.committer_time) : '未記錄'}`,
      `- 檔案清單完整性：${c.files_complete ? 'API 已完整回傳' : 'API 上限，請以提交頁面為準'}`,
      ...(c.is_merge ? ['- 合併提交：以下差異與被合併的提交重複，統計行數時請勿重複計算'] : []), '',
      '| 檔案 | 動作 | 新增行 | 刪除行 |', '|---|---|---:|---:|');
    for (const f of c.files) lines.push(`| ${escape(f.filename)}${f.previous_filename ? '（原：'+escape(f.previous_filename)+'）' : ''} | ${escape(f.status)} | ${f.additions} | ${f.deletions} |`);
    lines.push('');
  }
  return lines.join('\n') + '\n';
}

// 訊息與作者都要符合，避免一般提交只靠訊息就不被列出。
const isBotCommit = c => !!c.message?.startsWith(BOT_COMMIT)
  && (c.author_login ?? c.author?.username ?? c.author?.name) === 'github-actions[bot]';

// 摘要省略本系統自己的提交；全部都是時仍照列，避免出現空白摘要。
function summarize(commits, limit=SUMMARY_LIMIT) {
  const own = commits.filter(c => !isBotCommit(c));
  const list = own.length ? own : commits;
  const text = list.slice(-limit).map(title).join('；');
  return list.length > limit ? `${text}（最新 ${limit} 筆，共 ${list.length} 筆）` : text;
}

// 舊紀錄沒有 is_merge，改用 Git 與 GitHub 產生的合併訊息判斷。
const isMerge = c => c.is_merge ?? /^Merge (branch|remote-tracking branch|pull request|commit|tag) /.test(c.message);

// 每人的上傳次數與提交數。合併分支會讓同一提交出現在多筆紀錄，因此以 SHA 去重。
function memberStats(index) {
  const members=new Map(), seen=new Set();
  const member=login=>{
    if(!members.has(login)) members.set(login,{login,uploads:0,commits:0,latest:null});
    return members.get(login);
  };
  for(const r of index) {
    const m=member(r.actor);
    m.uploads++;
    if(!m.latest||r.workflow_created_at_taipei>m.latest) m.latest=r.workflow_created_at_taipei;
    for(const c of r.commits) {
      if(seen.has(c.sha)||isMerge(c)||isBotCommit(c)) continue;
      seen.add(c.sha);
      member(c.author_login??null).commits++;
    }
  }
  return [...members.values()].sort((a,b)=>b.commits-a.commits||b.uploads-a.uploads);
}

function renderStats(index) {
  return ['## 組員統計', '',
    '提交數依 GitHub 作者計算，同一提交只算一次，不含合併提交與本系統的提交；只涵蓋已收錄的上傳。數量不等於貢獻多寡。', '',
    '| GitHub 帳號 | 上傳次數 | 提交數 | 最近上傳（Asia/Taipei） |', '|---|---:|---:|---|',
    ...memberStats(index).map(m=>`| ${m.login===null?'（無法對應帳號）':escape(m.login)} | ${m.uploads} | ${m.commits} | ${m.latest||'—'} |`), ''];
}

function renderTable(index, {summaryLimit}) {
  const lines=['# 組員上傳紀錄', '', `[紀錄規則](${GUIDE_URL})`, '',
    ...renderStats(index), '## 全部紀錄', '',
    '依 GitHub 工作流程建立時間排序。作者與上傳者分開；完整清單保存於 index.json，每次上傳的細節永久另存。', '',
    '| GitHub 工作流程建立時間（Asia/Taipei） | 上傳帳號 | 分支 | 提交摘要 | 詳細紀錄 |', '|---|---|---|---|---|'];
  for(const r of index) lines.push(`| ${r.workflow_created_at_taipei} | ${escape(r.actor)} | ${escape(r.branch)} | ${summarize(r.commits,summaryLimit)} | [查看](${r.detail}) |`);
  return lines.join('\n')+'\n';
}

function renderReadme(readme, index, {readmeLimit,summaryLimit}) {
  const latest=index[0];
  // Maintain existing project-specific latest block and preserve all historical entries.
  const updated=readme.replace(/^- 更新帳號：.*$/m,`- 更新帳號：[@${latest.actor}](https://github.com/${latest.actor})（觸發上傳者；整理者 github-actions[bot]）`)
    .replace(/^- 更新時間：.*$/m,`- 更新時間：${latest.workflow_created_at_taipei}（Asia/Taipei；工作流程建立時間）`);
  const rows=index.slice(0,readmeLimit).map(r=>`| ${r.workflow_created_at_taipei} | ${escape(r.actor)} | ${escape(r.branch)} | [${summarize(r.commits,summaryLimit)}](docs/team-activity/${r.detail}) |`);
  return block(updated,['## 自動組員更新紀錄', '',
    `最近上傳者：${escape(latest.actor)}；時間：${latest.workflow_created_at_taipei}。`, '',
    '[每次上傳的帳號、時間、提交與檔案差異](docs/team-activity/README.md)', '',
    '| 時間（Asia/Taipei） | 上傳帳號 | 分支 | 變更摘要 |', '|---|---|---|---|', ...rows].join('\n'));
}

function addToIndex(index, entry) {
  const commits=entry.commits.map(c=>({sha:c.sha,message:c.message.split('\n')[0],author_login:c.author_login,is_merge:c.is_merge}));
  return [...index,{...entry,commits,detail:`pushes/${entry.id}.md`}]
    .sort((a,b)=>b.workflow_created_at_taipei.localeCompare(a.workflow_created_at_taipei)||Number(b.id)-Number(a.id));
}

async function mapLimit(items, limit, fn) {
  const out=[];
  for(let i=0;i<items.length;i+=limit) out.push(...await Promise.all(items.slice(i,i+limit).map(fn)));
  return out;
}

// 決定這次 push 要收錄哪些提交。brief 是不必逐筆查詢就能取得的基本資料。
async function listCommits(github, base, e) {
  const brief=new Map();
  const fromPayload=scope=>{
    for(const c of e.commits||[]) brief.set(c.id,{message:c.message,author_login:c.author?.username});
    return {shas:brief.size?[...brief.keys()]:[e.after],brief,scope};
  };
  if (/^0+$/.test(e.before)) return fromPayload('建立新分支：收錄 push payload 提供的提交（無 before 可比較）；不補登既有歷史。');
  // Compare pagination covers commits, not its 300-file overview limit.
  for(let page=1;;page++) {
    let data;
    try { ({data}=await github.rest.repos.compareCommitsWithBasehead({...base,basehead:`${e.before}...${e.after}`,per_page:100,page})); }
    catch(err) {
      // A force push that rewrote the root commit leaves no common ancestor to compare with.
      if(err.status===404&&e.forced) return fromPayload('強制推送：新舊歷史無法比較（例如改寫了第一個提交）；收錄 push payload 提供的提交，不含被移除的歷史。');
      throw err;
    }
    for(const c of data.commits) brief.set(c.sha,{message:c.commit?.message,author_login:c.author?.login,is_merge:c.parents&&c.parents.length>1});
    if(data.commits.length<100) break;
  }
  return {shas:[...new Set([...brief.keys(),e.after])],brief,
    scope:e.forced ? '強制推送：收錄比較 API 的 ahead 提交與新 head；被移除的提交請查看 before/after，非完整重寫歷史。'
      : '完整 before..after 提交範圍；逐提交取得修改檔案'};
}

async function fetchCommit(github, base, sha) {
  let first,files=[],complete=false;
  for(let page=1;page<=30;page++) {
    const {data}=await github.rest.repos.getCommit({...base,ref:sha,per_page:100,page});
    first ||= data;
    // Keep only the needed fields so large patches can be garbage collected.
    files.push(...(data.files||[]).map(({filename,status,previous_filename,additions,deletions})=>
      ({filename,status,previous_filename,additions,deletions})));
    if((data.files||[]).length<100){complete=true;break;}
  }
  return {sha,message:first.commit.message,author_login:first.author?.login||null,
    author_name:first.commit.author?.name||null,author_time:first.commit.author?.date||null,
    committer_time:first.commit.committer?.date||null,files_complete:complete,is_merge:(first.parents||[]).length>1,files};
}

async function collectCommits(github, base, e) {
  let {shas,brief,scope}=await listCommits(github,base,e);
  const cut=Math.max(0,shas.length-DETAIL_LIMIT); // oldest first
  if(cut) scope=`${scope.replace(/。$/,'')}；提交超過 ${DETAIL_LIMIT} 筆，較舊的 ${cut} 筆只記錄訊息，未列檔案。`;
  const older=shas.slice(0,cut).map(sha=>{
    const c=brief.get(sha);
    return {sha,message:c?.message??'未記錄',author_login:c?.author_login||null,files_complete:false,is_merge:c?.is_merge,files:[]};
  });
  return {scope,commits:[...older,...await mapLimit(shas.slice(cut),CONCURRENCY,sha=>fetchCommit(github,base,sha))]};
}

async function getText(github, base, path, ref, missing) {
  try {
    const {data}=await github.rest.repos.getContent({...base,path,ref});
    // Contents API omits the body of files over 1 MB (index.json keeps growing); the blob API serves up to 100 MB.
    const content=data.content||(await github.rest.git.getBlob({...base,file_sha:data.sha})).data.content;
    return Buffer.from(content,'base64').toString('utf8');
  } catch(err) { if (err.status===404) return missing; throw err; }
}

// 專案可能使用 readme.md 等寫法；沿用既有檔案，避免多出一份 README。
async function findReadme(github, base, ref) {
  const readme=await getText(github,base,'README.md',ref,null);
  if(readme!==null) return {path:'README.md',readme};
  const {tree}=(await github.rest.git.getTree({...base,tree_sha:ref})).data; // files in the root folder
  const path=tree.find(f=>f.type==='blob'&&/^readme\.md$/i.test(f.path))?.path;
  return path ? {path,readme:await getText(github,base,path,ref,'')} : {path:'README.md',readme:'# Project\n'};
}

function parseIndex(text) {
  try { return JSON.parse(text); }
  catch { throw new Error(`${INDEX_PATH} 不是有效的 JSON（可能有未解決的合併衝突），請修正後到 Actions 重跑此次執行。`); }
}

async function getHead(github, base, branch) {
  try { return (await github.rest.git.getRef({...base,ref:`heads/${branch}`})).data.object.sha; }
  catch(err) { if(err.status===404) return null; throw err; }
}

async function createRecordCommit(github, base, head, id, contents) {
  const baseTree=(await github.rest.git.getCommit({...base,commit_sha:head})).data.tree.sha;
  const tree=Object.entries(contents).map(([path,content])=>({path,mode:'100644',type:'blob',content}));
  const t=await github.rest.git.createTree({...base,base_tree:baseTree,tree});
  const c=await github.rest.git.createCommit({...base,tree:t.data.sha,parents:[head],
    message:`${BOT_COMMIT}${id}`,author:{name:'github-actions[bot]',email:'41898282+github-actions[bot]@users.noreply.github.com'}});
  return c.data.sha;
}

// 合併衝突時若只保留一邊的 index.json，另一邊的紀錄會消失，但明細檔還在；藉此提醒。檢查失敗不影響已完成的紀錄。
async function warnLostRecords({github, core, base, head, index}) {
  try {
    const {data}=await github.rest.repos.getContent({...base,path:RECORD_DIR,ref:head});
    const pushes=data.find(f=>f.type==='dir'&&f.name==='pushes');
    if(!pushes) return;
    const {tree}=(await github.rest.git.getTree({...base,tree_sha:pushes.sha})).data;
    const ids=new Set(index.map(r=>`${r.id}.md`));
    const lost=tree.map(f=>f.path).filter(name=>/^\d+\.md$/.test(name)&&!ids.has(name));
    if(lost.length) core.warning(`索引少了 ${lost.length} 筆紀錄，但明細檔還在：${lost.slice(0,20).join('、')}${lost.length>20?' 等':''}。可能是合併衝突時只保留了一邊的 index.json，處理方式見 ${GUIDE_URL}`);
  } catch(err) { if(err.status!==404) core.info(`Could not check for lost records: ${err.message}`); }
}

// No cancellation group: every push gets a record. Optimistic retries merge concurrent records.
// Every branch records to `target` (the default branch), so merging branches never conflicts over these files.
async function writeRecord({github, core, base, target, entry, detail, limits, sleep}) {
  const {id}=entry;
  let head=await getHead(github,base,target);
  for(let attempt=1;;attempt++) {
    if(!head){core.info(`Branch ${target} no longer exists; the job summary is the only record.`);return;}
    const old=parseIndex(await getText(github,base,INDEX_PATH,head,'[]'));
    if(old.some(r=>r.id===id)){core.info('This push is already recorded.');return;}
    const index=addToIndex(old,entry);
    const {path,readme}=await findReadme(github,base,head);
    const sha=await createRecordCommit(github,base,head,id,{
      [INDEX_PATH]:JSON.stringify(index,null,2)+'\n',
      [`${RECORD_DIR}/pushes/${id}.md`]:detail,
      [`${RECORD_DIR}/README.md`]:renderTable(index,limits),
      [path]:renderReadme(readme,index,limits)});
    try {
      await github.rest.git.updateRef({...base,ref:`heads/${target}`,sha,force:false});
      core.info(`Recorded upload ${id} from ${entry.branch} on ${target}`);
    } catch(err) {
      if(![409,422].includes(err.status)||attempt===MAX_ATTEMPTS) throw err;
      await sleep(500*2**(attempt-1)+Math.random()*500);
      const next=await getHead(github,base,target);
      // 422 while the branch did not move means a branch rule rejected the write; retrying cannot help.
      if(err.status===422&&next===head) throw err;
      head=next;
      core.info('Branch advanced; re-read history and retry without force push.');
      continue;
    }
    await warnLostRecords({github,core,base,head,index});
    return;
  }
}

// Action inputs arrive as strings.
function positiveInt(name, value) {
  const n=Number(value);
  if(!Number.isInteger(n)||n<1) throw new Error(`${name} 必須是大於 0 的整數，目前是「${value}」。`);
  return n;
}

module.exports = async function recordPush({github, context, core, readmeLimit=README_LIMIT, summaryLimit=SUMMARY_LIMIT,
  sleep=ms=>new Promise(done=>setTimeout(done,ms))}) {
  const limits={readmeLimit:positiveInt('readme-limit',readmeLimit),summaryLimit:positiveInt('summary-limit',summaryLimit)};
  const e=context.payload;
  if (!e.before) throw new Error('AutoRecordSystem 只支援 push 事件，請確認工作流程的 on 設定。');
  if (e.deleted || !e.ref?.startsWith('refs/heads/')) return;
  // Renaming a branch, or creating one from existing history, uploads nothing new.
  if (/^0+$/.test(e.before) && (e.commits||[]).every(isBotCommit)) {
    core.info('New branch without new commits; nothing to record.');return;
  }
  const {owner,repo}=context.repo;
  const base={owner,repo};
  const id=String(context.runId); // reruns update no history; same event is idempotent
  const {scope,commits}=await collectCommits(github,base,e);
  const run=await github.rest.actions.getWorkflowRun({...base,run_id:context.runId});
  const entry={id,branch:e.ref.slice('refs/heads/'.length),actor:context.actor,sender:e.sender?.login||null,
    before:e.before,after:e.after,created:!!e.created,forced:!!e.forced,scope,
    workflow_created_at_taipei:taipei(run.data.created_at),
    recorded_at_taipei:taipei(new Date()),
    run_url:`https://github.com/${owner}/${repo}/actions/runs/${id}`,commits};
  const detail=report(entry,`${owner}/${repo}`);
  await core.summary.addRaw(detail).write();
  await writeRecord({github,core,base,target:e.repository?.default_branch||entry.branch,entry,detail,limits,sleep});
};
module.exports.test={escape,taipei,block,report,summarize,memberStats,SUMMARY_LIMIT,DETAIL_LIMIT,CONCURRENCY,MAX_ATTEMPTS};
