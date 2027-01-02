// bot-zhipin skill 的搜索打分（integrations/bot-zhipin/skills/bot-zhipin/scripts/find.py）：
// 用合成条目调它的 score()，把审查里踩过的排序坑固定下来。不联网、不写缓存，也不留 __pycache__。
import { spawn, spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { ROOT } from '../../scripts/lib/load-bots.mjs'

const FIND = join(ROOT, 'integrations/bot-zhipin/skills/bot-zhipin/scripts/find.py')
const HARNESS = `
import importlib.util, json, sys
spec = importlib.util.spec_from_file_location('find', sys.argv[1])
find = importlib.util.module_from_spec(spec); spec.loader.exec_module(find)
cases = json.loads(sys.stdin.read())
out = []
for case in cases:
    terms = [t for t in find.SPLIT.split(find.fold(case['query'])) if t]
    phrase = ' '.join(terms)
    out.append([find.score(item, terms, phrase) for item in case['items']])
print(json.dumps(out))
`
function scores(cases) {
  const run = spawnSync('python3', ['-c', HARNESS, FIND], {
    input: JSON.stringify(cases), encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' },
  })
  expect(run.status, run.stderr).toBe(0)
  return JSON.parse(run.stdout)
}
const item = (fields) => ({ kind: 'prompt', slug: 'x', title: '', purpose: '', scenarios: [], tags: [], author: '', ...fields })

it('三个字的词不切成两字：只有前两个字的条目排在含完整原词的后面', () => {
  const [[full, prefix]] = scores([{ query: '面试题', items: [
    item({ title: '备考教练', purpose: '按岗位出面试题库' }),
    item({ title: '面试陪练' }),
  ] }])
  expect(full).toBeGreaterThan(prefix)
})

it('原词完整出现在标签里，排在标题只凑上半截的前面', () => {
  const [[tagged, halves]] = scores([{ query: '概念学习', items: [
    item({ title: '追问式家教', tags: ['概念学习'] }),
    item({ title: '概念卡片', purpose: '学习时用' }),
  ] }])
  expect(tagged).toBeGreaterThan(halves)
})

it('四个字的词只命中一半也给分，排在全中之后', () => {
  const [[whole, half, none]] = scores([{ query: '简历优化', items: [
    item({ title: '简历优化师' }), item({ title: '简历定制师' }), item({ title: '公司拆解员' }),
  ] }])
  expect(whole).toBeGreaterThan(half)
  expect(half).toBeGreaterThan(0)
  expect(none).toBe(0)
})

it('零碎片段凑不出结果：五个片段只中一个不算', () => {
  const [[noise]] = scores([{ query: '不存在的词', items: [item({ title: '现在的做法' })] }])
  expect(noise).toBe(0)
})

it('英文按词边界：pr 不命中 prompt、prd；review 能命中 reviews', () => {
  const [[prompt, pr], [reviews]] = scores([
    { query: 'pr', items: [item({ title: 'prompt prd' }), item({ purpose: '改完开成 PR' })] },
    { query: 'review', items: [item({ purpose: 'code reviews' })] },
  ])
  expect(prompt).toBe(0)
  expect(pr).toBeGreaterThan(0)
  expect(reviews).toBeGreaterThan(0)
})

it('适用工具里的「Claude Code」不让单独的 code 命中，整名和首词才算', () => {
  const skill = (fields) => item({ kind: 'skill', agents: ['Claude Code', 'Codex'], ...fields })
  const [[metrics, codeReview], [byAgent]] = scores([
    { query: 'code review', items: [skill({ title: 'metrics-review' }), item({ title: '审代码', slug: 'fabric-zh-code-review', purpose: '按严重程度 review code' })] },
    { query: 'claude', items: [skill({ title: '写作' })] },
  ])
  expect(codeReview).toBeGreaterThan(metrics)
  expect(byAgent).toBeGreaterThan(0)
})

it('全角标点也能分词', () => {
  const [[both]] = scores([{ query: '小红书，标题', items: [item({ title: '小红书封面', purpose: '提炼大字标题' })] }])
  const [[onlyOne]] = scores([{ query: '小红书，标题', items: [item({ title: '小红书封面' })] }])
  expect(both).toBeGreaterThan(onlyOne)
})

// ---- 小队：本地假服务、旧缓存和下架 404 ----
import { createServer } from 'node:http'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'

const teamPrompt = readFileSync(new URL('../fixtures/dev-team-kickoff.txt', import.meta.url), 'utf8').trimEnd()
const origin = 'https://bot.jiachengbo.com'
const squadRow = {
  kind: 'squad', slug: 'dev-team', title: '开发专业团队', category: 'OpenBot', platform: 'OpenBot',
  purpose: '软件外包组：一句需求进去，验收过的 PR 出来', scenarios: [], tags: ['OpenBot'],
  author: 'Jakob', detailUrl: `${origin}/squads/dev-team`, dataUrl: `${origin}/data/squads/dev-team.json`,
}
const squadDetail = {
  ...squadRow, tagline: squadRow.purpose, origin: '原作者成套', addedAt: '2026-11-30',
  author: { name: 'Jakob', github: 'jakob52123' },
  members: ['dev-lead', 'dev-architect', 'dev-coder', 'dev-review', 'dev-front', 'dev-helper', 'dev-plan-review'].map((role, i) => ({
    bot: role, name: role, title: i ? role : '队长', engine: 'GPT', skillName: `${role} 岗位`, skillUrl: `${origin}/squad-skills/dev-team/${role}/SKILL.md`,
  })),
  kickoff: teamPrompt, tryout: '做一个留言板：能发、能看，刷新还在。',
  credit: `作者：Jakob · 经 Bot 直聘收录：${origin}/squads/dev-team`,
}
const json = (res, data, status = 200) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(data))
}
async function withServer(handler, run) {
  const server = createServer(handler)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  try { return await run(base) } finally { await new Promise((resolve) => server.close(resolve)) }
}
function find(base, home, args) {
  // 假服务和 Python 在同一个 Node 进程里，必须用异步 spawn，别用 spawnSync 堵住事件循环。
  return new Promise((resolve, reject) => {
    const child = spawn('python3', [FIND, ...args], {
      env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1', HOME: home, BOT_ZHIPIN_URL: base, NO_PROXY: '127.0.0.1,localhost' },
    })
    let stdout = '', stderr = ''
    child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk) => { stdout += chunk })
    child.stderr.on('data', (chunk) => { stderr += chunk })
    child.on('error', reject)
    child.on('close', (status) => resolve({ status, stdout, stderr }))
  })
}
const indexHandler = (req, res) => req.url === '/data/index.json' ? json(res, { items: [squadRow] }) : json(res, { error: 'not_found' }, 404)

it('本地假服务：搜「开发专业团队」能找到 squad 标签和小队', async () => {
  await withServer(indexHandler, async (base) => {
    const home = mkdtempSync(join(tmpdir(), 'find-squad-home-'))
    try {
      const run = await find(base, home, ['开发专业团队', '--kind', 'squad'])
      expect(run.status, run.stderr).toBe(0)
      expect(run.stdout).toContain('找到')
      expect(run.stdout).toContain('开发专业团队')
      expect(run.stdout).toContain('小队（OpenBot）')
      expect(run.stdout).toContain('squad/dev-team')
    } finally { rmSync(home, { recursive: true, force: true }) }
  })
})

it('本地假服务：--get squad/dev-team 取回的组队口令与数据一字不差', async () => {
  await withServer((req, res) => {
    if (req.url === '/data/index.json') return json(res, { items: [squadRow] })
    if (req.url === '/data/squads/dev-team.json') return json(res, squadDetail)
    return json(res, { error: 'not_found' }, 404)
  }, async (base) => {
    const home = mkdtempSync(join(tmpdir(), 'find-squad-home-'))
    try {
      const run = await find(base, home, ['--get', 'squad/dev-team'])
      expect(run.status, run.stderr).toBe(0)
      expect(run.stdout).toContain(teamPrompt)
      expect(run.stdout).toContain('组队提示词（粘贴到你的 AI 对话）\n' + teamPrompt + '\n')
      expect(run.stdout).toContain('作者：Jakob')
      expect(run.stdout).toContain(`${origin}/squad-skills/dev-team/dev-lead/SKILL.md`)
      expect(run.stdout).not.toContain('undefined')
    } finally { rmSync(home, { recursive: true, force: true }) }
  })
})

it('从搜库技能拿到 GEO 团队的整段建岗指令和空白表，兼容当前对话和已建队的收件人', async () => {
  const { shelfData } = await import('../../site/.vitepress/data/bots.mjs')
  const team = shelfData().squads.find(s => s.slug === 'geo-team')
  await withServer((req, res) => {
    if (req.url === '/data/squads/geo-team.json') return json(res, { kind: 'squad', ...team })
    return json(res, {}, 404)
  }, async base => {
    const home = mkdtempSync(join(tmpdir(), 'find-geo-'))
    try {
      const run = await find(base, home, ['--get', 'squad/geo-team'])
      expect(run.status, run.stderr).toBe(0)
      expect(run.stdout).toContain('组队提示词（粘贴到你的 AI 对话）\n' + team.kickoff + '\n')
      expect(run.stdout).toContain('第一句话（接着发送，已建队时发给「GEO 挖词专员」）')
      expect(run.stdout).toContain('品牌与城市：【待补】')
      expect(run.stdout).toContain(team.grokSetup.tracker.columns.join('\t'))
      expect(run.stdout).not.toMatch(/成员与技能|成员与导入|OpenBot|None|江畔照相馆/)
    } finally { rmSync(home, { recursive: true, force: true }) }
  })
})

it('旧缓存里没有 squad 时不报错，只是搜不到', async () => {
  await withServer(indexHandler, async (base) => {
    const home = mkdtempSync(join(tmpdir(), 'find-squad-home-'))
    try {
      const hash = createHash('sha1').update(base).digest('hex').slice(0, 10)
      const cache = join(home, '.cache', 'bot-zhipin', `index-${hash}.json`)
      mkdirSync(join(home, '.cache', 'bot-zhipin'), { recursive: true })
      writeFileSync(cache, JSON.stringify({ items: [{ ...squadRow, kind: 'prompt', slug: 'old-item', title: '旧条目' }] }))
      const run = await find(base, home, ['开发专业团队'])
      expect(run.status, run.stderr).toBe(0)
      expect(run.stdout).toContain('没找到')
      expect(run.stdout).not.toContain('dev-team')
    } finally { rmSync(home, { recursive: true, force: true }) }
  })
})

it('--get squad/已下架 不把 404 当成功', async () => {
  await withServer(indexHandler, async (base) => {
    const home = mkdtempSync(join(tmpdir(), 'find-squad-home-'))
    try {
      const run = await find(base, home, ['--get', 'squad/removed'])
      expect(run.status).toBe(2)
      expect(run.stderr).toContain('没有这条（404）')
      expect(run.stdout).toBe('')
    } finally { rmSync(home, { recursive: true, force: true }) }
  })
})

it('本地假服务：Grok 老队按模板链接和组队步骤交付，不输出空链接', async () => {
  const links = ['demo-prd-reviewer', 'demo-weekly-digest', 'demo-external', 'demo-fourth'].map((slug) => `${origin}/bots/${slug}`)
  const grokRow = {
    kind: 'squad', slug: 'startup-kit', title: '创业小队', category: 'Grok Bot', platform: 'Grok Bot',
    purpose: '四个人一起把想法做成页面', scenarios: [], tags: [], author: '示例作者',
    detailUrl: `${origin}/squads/startup-kit`, dataUrl: `${origin}/data/squads/startup-kit.json`,
  }
  const grokDetail = {
    ...grokRow, tagline: grokRow.purpose, origin: '本站编队', addedAt: '2026-11-12',
    author: { name: '示例作者', github: 'example-user' },
    members: links.map((link, i) => ({ bot: `demo-${i}`, name: `成员 ${i + 1}`, title: i ? '帮手' : '队长', templateUrl: link })),
    setup: [
      { title: '先装队长', detail: '打开模板页导入队长。' },
      { title: '再装帮手', detail: '把其余三位导入同一个分区。' },
    ],
    credit: `作者：示例作者 · 经 Bot 直聘收录：${origin}/squads/startup-kit`,
  }
  await withServer((req, res) => {
    if (req.url === '/data/index.json') return json(res, { items: [grokRow] })
    if (req.url === '/data/squads/startup-kit.json') return json(res, grokDetail)
    return json(res, { error: 'not_found' }, 404)
  }, async (base) => {
    const home = mkdtempSync(join(tmpdir(), 'find-squad-home-'))
    try {
      const run = await find(base, home, ['--get', 'squad/startup-kit'])
      expect(run.status, run.stderr).toBe(0)
      expect(run.stdout).toContain('成员与导入')
      for (const link of links) expect(run.stdout).toContain('导入：' + link)
      expect(run.stdout).toContain('先装队长：打开模板页导入队长。')
      expect(run.stdout).toContain('再装帮手：把其余三位导入同一个分区。')
      expect(run.stdout).not.toContain('导入：\n')
      expect(run.stdout).not.toContain('组队提示词')
      expect(run.stdout).not.toContain('None')
    } finally { rmSync(home, { recursive: true, force: true }) }
  })
})
