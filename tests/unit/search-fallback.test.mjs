import { afterEach, describe, expect, it } from 'vitest'
import { filterByText, queryWords, searchBots, searchLibrary, searchSquads } from '../../site/.vitepress/theme/search'
import { fallbackTerms } from '../../site/.vitepress/theme/search-terms'

const findBots = (bots, query, limit) => searchBots(bots, query, limit, fallbackTerms)
const findSquads = (squads, query, limit) => searchSquads(squads, query, limit, fallbackTerms)
const findLibrary = (items, query, limit) => searchLibrary(items, query, limit, fallbackTerms)
const findText = (items, textsOf, query) => filterByText(items, textsOf, query, fallbackTerms)
import { listSummaries, shelfData } from '../../site/.vitepress/data/bots.mjs'
import { promptList, skillList } from '../../site/.vitepress/data/prompts-skills.mjs'
import { displayName } from '../../scripts/lib/bot-name.mjs'

// 原检索某组没有结果时，才把连写的中文任务拆开再试一次。默认字段不含测试用的词。
const bot = (slug, fields = {}) => ({ slug, name: '工具', tagline: '协助工作', category: '生活', author: { name: '作者' }, ...fields })
const entry = (slug, fields = {}) => ({ slug, title: '条目', purpose: '帮你干活', category: '效率', author: { name: '作者' }, scenarios: [], tags: [], ...fields })
const slugs = (rows) => rows.map(({ slug }) => slug)
const show = (terms) => terms?.map((term) => (term.optional ? '?' : '') + term.alts[0])
const termsOf = (query) => show(fallbackTerms(queryWords(query)))

describe('fallbackTerms：拆词', () => {
  it('连写的中文任务拆成词组，开头的单字动作单独成词', () => {
    expect(termsOf('剪视频')).toEqual(['剪', '视频'])
    expect(termsOf('旅游攻略')).toEqual(['旅游', '攻略'])
    expect(termsOf('学编程')).toEqual(['学', '编程'])
  })

  it('分词器拆碎的字并回一个词，不留宽松的单字（小/红/书）；真词不拆坏', () => {
    expect(termsOf('小红书文案')).toEqual(['小红书', '文案'])
    expect(termsOf('清洗洗衣机')).toEqual(['清洗', '洗衣机'])
    expect(termsOf('代买火车票')).toEqual(['代', '买', '火', '车票'])
  })

  it('夹在中间的单字动作单独成词，不粘到前一个词上', () => {
    expect(termsOf('开会做纪要')).toEqual(['开会', '?做', '纪要'])
    expect(termsOf('采访做纪要')).toEqual(['采访', '?做', '纪要'])
    expect(termsOf('录音做纪要')).toEqual(['录音', '?做', '纪要'])
    expect(termsOf('剪片子加字幕')).toEqual(['剪', '片子', '加', '字幕'])
    expect(termsOf('看完写总结')).toEqual(['看', '?写', '总结'])
    expect(termsOf('浇完记账')).toEqual(['浇', '记账'])
  })

  it('形容用的单字不把前面的动作吞进去', () => {
    expect(termsOf('写长文')).toEqual(['?写', '长文'])
    expect(termsOf('剪新视频')).toEqual(['剪', '新', '视频'])
    expect(termsOf('做小红书封面')).toEqual(['?做', '小红书', '封面'])
    expect(termsOf('做小视频')).toEqual(['?做', '小', '视频'])
    expect(termsOf('改旧简历')).toEqual(['?改', '旧', '简历'])
  })

  it('中英混写的长词拆出中文，专名留成一个词', () => {
    expect(termsOf('K线分析')).toEqual(['k线', '分析'])
    expect(termsOf('B站视频')).toEqual(['b站', '视频'])
    expect(termsOf('下载B站视频')).toEqual(['下载', 'b站', '视频'])
    expect(termsOf('看K线')).toEqual(['看', 'k线'])
    expect(termsOf('AI味文案')).toEqual(['ai味', '文案'])
    expect(queryWords('3D建模')).toEqual(['3d', '建模'])
    expect(termsOf('做3D建模')).toEqual(['?做', '3d', '建模'])
    expect(fallbackTerms(queryWords('K线'))).toBeNull()
    expect(fallbackTerms(queryWords('B站'))).toBeNull()
    expect(fallbackTerms(queryWords('3D'))).toBeNull()
  })

  it('单个字母后面不是专名后缀时，字母单独成词，汉字照常拆', () => {
    expect(termsOf('做个A/B测试方案')).toEqual(['?做', 'a', 'b', '测试', '方案'])
    expect(termsOf('A/B测试')).toEqual(['a', 'b', '测试'])
    expect(termsOf('B站')).toBeUndefined()
    expect(termsOf('K线分析')).toEqual(['k线', '分析'])
    expect(termsOf('下载B站视频')).toEqual(['下载', 'b站', '视频'])
  })

  it('去掉「我想」「帮我」「请问怎么」一类开头和虚词、量词', () => {
    expect(termsOf('我想剪视频')).toEqual(['剪', '视频'])
    expect(termsOf('帮我改简历')).toEqual(['?改', '简历'])
    expect(termsOf('请帮我写一份周报')).toEqual(['?写', '周报'])
    expect(termsOf('我想 剪视频')).toEqual(['剪', '视频'])
    expect(termsOf('有没有能剪视频的工具')).toEqual(['剪', '视频', '?工具'])
    expect(termsOf('想学英语')).toEqual(['学', '英语'])
    expect(termsOf('一个人做短视频')).toEqual(['?做', '短视频'])
    expect(termsOf('会计报表')).toEqual(['会计', '报表'])
    expect(termsOf('请假条')).toBeUndefined() // 单字的「请」不当开头削
    expect(termsOf('想法')).toBeUndefined() // 单字的「想」不当开头削：拆完一样，不再试
  })

  it('泛泛的动作和「工具」可以不中；全是这类词时照常要求命中', () => {
    expect(termsOf('做海报工具')).toEqual(['?做', '海报', '?工具'])
    expect(termsOf('做写')).toEqual(['做', '写'])
    expect(termsOf('做 写')).toBeUndefined() // 拆完和原来一样，不再试
  })

  it('同义写法：单个汉字的写法只留它自己，不把「优化」扩成「改」', () => {
    const [optimize] = fallbackTerms(['优化'])
    expect(optimize.alts).toContain('润色')
    expect(optimize.alts).not.toContain('改')
    expect(fallbackTerms(['学'])[0].alts).toEqual(expect.arrayContaining(['学', '陪练']))
  })

  it('拆完和原来一样、也没有别的写法时返回 null', () => {
    expect(fallbackTerms(queryWords('K线'))).toBeNull()
    expect(fallbackTerms(queryWords('no-match-xyz'))).toBeNull()
    expect(fallbackTerms(queryWords('周报'))).toBeNull()
    expect(fallbackTerms([])).toBeNull()
    expect(fallbackTerms(['的'])).toBeNull()
  })
})

describe('没有 Intl.Segmenter 时退回按词表拆', () => {
  const original = Intl.Segmenter
  afterEach(() => { Intl.Segmenter = original })

  it('词表里的词照样拆开，不认识的整段当一个词，不碎成单字', () => {
    Intl.Segmenter = undefined
    expect(termsOf('我想剪视频')).toEqual(['剪', '视频'])
    expect(termsOf('小红书文案')).toEqual(['小红书', '文案'])
    expect(termsOf('预约理发')).toBeUndefined() // 整段一个词，和原检索一样，不再试
    const bots = [bot('edit', { name: '视频剪辑助理' }), bot('barber', { tagline: '预约 时间' })]
    expect(slugs(findBots(bots, '剪视频'))).toEqual(['edit'])
    expect(findBots(bots, '预约理发')).toEqual([])
  })
})

describe('searchBots：只在没有结果时拆开重试', () => {
  it('原检索有结果就原样返回，不混进拆词结果', () => {
    const exact = bot('exact', { tagline: '帮你剪视频' })
    const split = bot('split', { name: '视频剪辑助理' })
    expect(slugs(findBots([split, exact], '剪视频'))).toEqual(['exact'])
  })

  it('原检索为空时，每个词都要命中，可以落在不同字段上', () => {
    const editor = bot('editor', { name: '视频剪辑助理' })
    const split = bot('split', { name: '剪纸', tagline: '做视频' })
    const video = bot('video', { tagline: '拍视频' })
    expect(slugs(findBots([video, split, editor], '剪视频'))).toEqual(['editor', 'split'])
  })

  it('同义写法也算命中：「学英语」找到外语陪练，「代码调试」找到写着程序 bug 的', () => {
    const lingo = bot('lingo', { nameZh: '外语陪练', category: '学习' })
    expect(slugs(findBots([bot('other'), lingo], '学英语'))).toEqual(['lingo'])
    const debug = bot('debug', { name: '一步步找出程序 bug' })
    expect(slugs(findBots([bot('other'), debug], '代码调试'))).toEqual(['debug'])
    const draw = bot('draw', { tagline: '帮你出图、画图' })
    expect(slugs(findBots([bot('other'), draw], '生图'))).toEqual(['draw'])
    expect(slugs(findBots([bot('other'), draw], 'AI生图'))).toEqual(['draw'])
  })

  it('泛泛的动作没中不淘汰，中了的排前面；分档仍在最前', () => {
    const named = bot('named', { name: '简历定制师' })
    const tagged = bot('tagged', { tagline: '改一份简历' })
    const plain = bot('plain', { tagline: '整理简历' })
    expect(slugs(findBots([plain, tagged, named], '帮我改简历'))).toEqual(['named', 'tagged', 'plain'])
  })

  it('不做宽松碎字匹配：站外需求即使碰上单个字也不出结果', () => {
    const bots = [bot('a', { tagline: '整理你的开发计划' }), bot('b', { tagline: '预约会议、订日程' })]
    for (const query of ['预约理发', '修理汽车', '订机票', '买演唱会门票']) expect(findBots(bots, query), query).toEqual([])
  })

  it('三个实词缺一个才放宽；一两个实词不放宽', () => {
    const both = bot('both', { tagline: '网球课和教练排班' })
    const coach = bot('coach', { tagline: '面试教练，帮你练应答' })
    expect(findBots([coach, both], '约网球教练')).toEqual([])
    const hit = bot('hit', { name: '字幕剪辑', tagline: '给视频加字幕和封面' })
    const partial = bot('partial', { tagline: '视频封面和尺寸' })
    expect(slugs(findBots([partial, hit], '视频封面字幕尺寸'))).toEqual(['hit', 'partial'])
    expect(findBots([partial], '视频封面字幕尺寸')).toEqual([partial])
    expect(findBots([bot('one', { tagline: '只有封面' })], '视频封面字幕尺寸')).toEqual([])
    const bothHit = bot('both-hit', { tagline: '视频封面和字幕' })
    expect(slugs(findBots([bothHit, partial], '视频封面字幕'))).toEqual(['both-hit'])
  })

  it('原检索或严格重试已有结果时不走放宽档', () => {
    const exact = bot('exact', { tagline: '视频封面字幕尺寸说明' })
    const loose = bot('loose', { tagline: '视频封面和尺寸' })
    expect(slugs(findBots([loose, exact], '视频封面字幕尺寸'))).toEqual(['exact'])
    const strict = bot('strict', { name: '视频剪辑助理' })
    const half = bot('half', { tagline: '只拍视频' })
    expect(slugs(findBots([half, strict], '剪视频'))).toEqual(['strict'])
  })

  it('搜周会小队时不把「会」当虚词丢掉，只留下「周」误中周报', () => {
    const digest = bot('digest', { name: '周报整理员' })
    const meeting = bot('meeting', { name: '周例会记录员' })
    expect(slugs(findBots([digest, meeting], '周会'))).toEqual(['meeting'])
    expect(findBots([digest], '周会')).toEqual([])
  })

  it('空查询、limit 照旧', () => {
    const bots = [bot('a'), bot('b', { name: '视频剪辑助理' })]
    expect(findBots(bots, '  ', 1)).toEqual([bots[0]])
    expect(findBots(bots, '剪视频', 0)).toEqual([])
  })

  it('小队和收录条目同样受益，签名不变', () => {
    const squad = { slug: 'trip', name: 'AI 旅游公司', tagline: '丢攻略，拿回行程', members: [] }
    expect(slugs(findSquads([squad], '旅游攻略'))).toEqual(['trip'])
    const item = entry('caimao', { title: '把素材写成几版抖音口播稿' })
    expect(slugs(findLibrary([entry('other'), item], '写口播稿'))).toEqual(['caimao'])
    expect(findLibrary([item], '')).toEqual([])
  })
})

describe('filterByText：库页的本库搜索', () => {
  const rows = [
    { slug: 'body', texts: ['周报模板', '正文里写着把会议录音整理成纪要'] },
    { slug: 'video', texts: ['视频剪辑', '帮你剪片段'] },
  ]
  const run = (query) => slugs(findText(rows, (row) => row.texts, query))

  it('空查询原样返回全部；原文（含正文）按子串找', () => {
    expect(run('')).toEqual(['body', 'video'])
    expect(run('录音')).toEqual(['body'])
  })

  it('没有结果时拆开重试，带开头的说法也行', () => {
    expect(run('剪视频')).toEqual(['video'])
    expect(run('我想整理会议纪要')).toEqual(['body'])
    expect(run('预约理发')).toEqual([])
  })

  it('严格重试仍空且实词不少于 3 个时，库页也允许缺一个次要词', () => {
    const rows = [
      { slug: 'full', texts: ['把会议录音整理成纪要，再按周会归档'] },
      { slug: 'partial', texts: ['会议纪要模板'] },
    ]
    expect(slugs(findText(rows, (row) => row.texts, '纪要 周会 归档'))).toEqual(['full'])
    expect(slugs(findText(rows, (row) => row.texts, '纪要 周会 不存在'))).toEqual(['full'])
    expect(findText(rows, (row) => row.texts, '纪要 缺失')).toEqual([])
  })
})

// ---- 用真实目录做离线回归：和面板一样的分组和顺序 ----
const byName = new Intl.Collator('zh-CN')
const bots = [...listSummaries()].sort((a, b) => String(b.addedAt).localeCompare(String(a.addedAt)) || byName.compare(displayName(a), displayName(b)))
const squads = shelfData().squads
const pick = ({ slug, title, titleOriginal, name, purpose, category, author, scenarios, tags, agents }) =>
  ({ slug, title, titleOriginal, name, purpose, category, author: { name: author.name }, scenarios, tags, agents })
const prompts = promptList().map(pick)
const skills = skillList().map(pick)
const GROUPS = {
  bots: (q) => slugs(findBots(bots, q, Infinity)),
  squads: (q) => slugs(findSquads(squads, q, Infinity)),
  prompts: (q) => slugs(findLibrary(prompts, q, Infinity)),
  skills: (q) => slugs(findLibrary(skills, q, Infinity)),
}
const everything = (q) => Object.fromEntries(Object.entries(GROUPS).map(([group, find]) => [group, find(q)]))
const total = (q) => Object.values(everything(q)).flat().length

describe('离线回归：真实目录', () => {
  it('按显示名搜，每个条目都排在自己那组第一', () => {
    const titles = [
      ...bots.map((b) => ['bots', b.slug, displayName(b)]), ...squads.map((s) => ['squads', s.slug, s.name]),
      ...prompts.map((p) => ['prompts', p.slug, p.title]), ...skills.map((s) => ['skills', s.slug, s.title]),
    ]
    expect(titles.length).toBeGreaterThanOrEqual(290)
    const misses = titles.filter(([group, slug, title]) => GROUPS[group](title)[0] !== slug).map(([, , title]) => title)
    expect(misses).toEqual([])
  })

  // 调研报告里的 24 个自拟任务和各自指定的目标（位次只在目标所属的组内算）。
  const TASKS = [
    ['优化简历', 'bots', 'resume-tailor-desk'], ['模拟面试', 'bots', 'the-interviewer'], ['准备面试', 'bots', 'interview-prep-desk'],
    ['写PRD', 'skills', 'write-spec'], ['做PPT', 'skills', 'pptx'], ['做原型', 'bots', 'proto-bot'],
    ['剪视频', 'bots', 'video-edit-desk'], ['小红书封面', 'prompts', 'guizang-xhs-cover'], ['去AI味', 'bots', 'copy-humanizer'],
    ['写口播稿', 'prompts', 'caimao-voiceover-script'], ['做海报', 'skills', 'canvas-design'], ['带货视频', 'squads', 'ugc-video-team'],
    ['旅游攻略', 'squads', 'travel-agency'], ['记账', 'bots', 'ledger-keeper'], ['养猫', 'bots', 'cat-care-assistant'],
    ['学英语', 'bots', 'daily-lingo'], ['批改英语作文', 'prompts', 'baoyu-english-homework'], ['做复习卡', 'bots', 'flashcard-forge'],
    ['竞品分析', 'skills', 'competitive-brief'], ['写SQL', 'skills', 'write-query'], ['做数据看板', 'skills', 'build-dashboard'],
    ['用户调研', 'skills', 'user-research'], ['测试网页', 'skills', 'webapp-testing'], ['代码调试', 'skills', 'systematic-debugging'],
  ]

  it('24 个任务：无结果不超过 3 个，指定目标进组内前三至少 18 个', () => {
    const empty = TASKS.filter(([q]) => total(q) === 0).map(([q]) => q)
    const top3 = TASKS.filter(([q, group, slug]) => { const at = GROUPS[group](q).indexOf(slug); return at >= 0 && at < 3 })
    expect(empty.length, `无结果：${empty.join('、')}`).toBeLessThanOrEqual(3)
    expect(top3.length).toBeGreaterThanOrEqual(18)
  })

  it.each([
    '维修空调', '清洗洗衣机', '修理汽车', '订机票', '申请护照', '代买火车票', '上门开锁', '预约理发', '预订篮球场', '代办签证', '买演唱会门票', '回收旧手机', '疏通下水道', '预约上门搬家', '代缴水电费', '修补自行车轮胎', '预订羽毛球场', '洗羽绒服',
    '预约牙医', '代缴燃气费', '疏通马桶', '配眼镜', '洗地毯', '修水管', '开锁换锁', '预约驾校', '订高铁票', '清洗油烟机', '修拉链', '配钥匙', '搬钢琴', '换灯泡上门',
  ])(
    '站外需求「%s」仍然没有结果', (q) => expect(everything(q)).toEqual({ bots: [], squads: [], prompts: [], skills: [] }),
  )

  it('盲测新说法：带开头、同义写法的也能找到对应的资源', () => {
    expect(GROUPS.prompts('小红书文案').length).toBeGreaterThan(0)
    expect(GROUPS.bots('帮我改简历')[0]).toBe('resume-tailor-desk')
    expect(GROUPS.bots('我想剪视频').slice(0, 3)).toContain('video-edit-desk')
    expect(GROUPS.squads('我想剪视频')).toContain('ugc-video-team')
    expect(GROUPS.prompts('整理会议纪要')).toContain('transcript-action-minutes')
    expect(GROUPS.bots('请帮我准备面试')[0]).toBe('interview-prep-desk')
    expect(total('改简历')).toBeGreaterThan(0)
    expect(GROUPS.bots('晨报').length).toBeGreaterThan(0)
    expect(GROUPS.bots('减肥').length).toBeGreaterThan(0)
    expect(GROUPS.bots('截屏').length).toBeGreaterThan(0)
  })

  it.each([
    ['润色求职简历', 'bots', 'resume-tailor-desk'],
    ['视频加字幕', 'bots', 'video-edit-desk'],
    ['用小票记账', 'bots', 'ledger-keeper'],
    ['制作记忆卡片', 'bots', 'flashcard-forge'],
    ['网页自动化测试', 'skills', 'webapp-testing'],
    ['排查程序bug', 'skills', 'systematic-debugging'],
  ])('通用拆词能找到「%s」', (query, group, slug) => {
    expect(GROUPS[group](query).slice(0, 3)).toContain(slug)
  })
})

describe('不传拆词函数时只做原检索', () => {
  it('连写任务搜不到，整词命中和排序与原来一样', () => {
    const editor = bot('editor', { name: '视频剪辑助理' })
    const named = bot('named', { name: '周报整理员' })
    expect(searchBots([editor], '剪视频')).toEqual([])
    expect(slugs(searchBots([editor], '剪视频', 8, fallbackTerms))).toEqual(['editor'])
    expect(slugs(searchBots([named, editor], '周报'))).toEqual(['named'])
    expect(searchSquads([{ slug: 'trip', name: 'AI 旅游公司', tagline: '丢攻略，拿回行程', members: [] }], '旅游攻略')).toEqual([])
    expect(searchLibrary([entry('caimao', { title: '把素材写成几版抖音口播稿' })], '写口播稿')).toEqual([])
    const rows = [{ slug: 'video', texts: ['视频剪辑', '帮你剪片段'] }]
    expect(filterByText(rows, (row) => row.texts, '剪视频')).toEqual([])
    expect(slugs(filterByText(rows, (row) => row.texts, '剪视频', fallbackTerms))).toEqual(['video'])
  })
})
