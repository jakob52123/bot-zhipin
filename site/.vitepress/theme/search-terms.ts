// 搜索的备用拆词：原检索某一组没有结果时，才把「剪视频」「我想改简历」这类连着写的中文任务拆成词组再试一次。
// 纯函数，不碰 DOM，服务端、浏览器和单测都能跑；用不了 Intl.Segmenter 时退回只按词表拆。

/** 拆出来的一个词：alts 里任一写法命中就算这个词命中；optional 的词（做、写、工具……）不要求命中，只影响排序。content 为假的是单字动作，放宽档不把它算进实词。 */
export interface Term {
  alts: string[]
  optional: boolean
  content: boolean
}

/**
 * 同一个用途的几种常见说法。只放正向的用途写法，不放「不适合」之类的反向词；不写某个条目的名字。
 * 一个词展开时取它所在各组的全部写法，但单个汉字的写法只留它自己（免得「优化」扩成到处都有的「改」）。
 * 每组都要脱离具体条目也成立；会撞上别的意思的不放（「排查」不带「定位」）。
 */
const SYNONYMS: readonly (readonly string[])[] = [
  ['简历', '履历', 'resume', 'cv'],
  ['准备', '备考', '备战'],
  ['优化', '修改', '改写', '润色', '改进', '完善'],
  ['视频', '短视频', '短片', 'video'],
  ['剪', '剪辑', '剪切', '裁剪'],
  ['加', '添加', '加进', '插入', '配上'],
  ['字幕', '字幕条', 'subtitles', 'srt'],
  ['prd', '需求文档', '产品需求', 'spec'],
  ['geo', '生成式引擎优化'],
  ['ppt', '幻灯片', '演示文稿', '演示稿', 'slides', 'keynote'],
  ['原型', 'prototype'],
  ['口播', '口播稿', '口播词'],
  ['海报', 'poster'],
  ['带货', '种草', '卖货'],
  ['旅游', '旅行', '出行', 'travel'],
  ['攻略', '行程'],
  ['计划', '规划', '行程'],
  ['英语', '英文', '外语', 'english'],
  ['学', '学习', '练', '练习', '陪练'],
  ['复习', '温习'],
  ['复习卡', '复习卡片', '记忆卡', '记忆卡片', '闪卡', 'anki', 'flashcard'],
  ['竞品', '竞争对手', 'competitor', 'competitive'],
  ['分析', '对比', '比较'],
  ['看板', '仪表盘', 'dashboard'],
  ['网页', '网站', '官网', 'web', 'webapp'],
  ['自动化', '自动'],
  ['测试', '检测', 'test'],
  // 不把「代码」扩成 code：仅支持 Claude Code 的工具不一定能写程序。
  ['代码', '程序', '编程'],
  ['调试', 'debug', 'bug', '排错', '报错', '出错', '错误', '故障'],
  ['排查', '排错', '找出', '查找', '诊断', '调试'],
  ['修复', '修正', '纠错', '排错', '调试', 'debug'],
  ['文案', '软文', 'copywriting'],
  ['小红书', 'xhs'],
  ['记账', '账本', '开销'],
  ['小票', '收据', '票据'],
  ['账单', '流水'],
  ['翻译', 'translate'],
  ['邮件', 'email'],
  ['思维导图', '脑图', 'mindmap'],
  ['表格', 'excel', '电子表格'],
  ['插画', '插图', '配图'],
  ['生图', '出图', '画图', '绘图', '文生图'],
  ['会议纪要', '纪要', '会议记录', '会议总结'],
  ['周会', '周例会'],
  ['起名', '取名', '命名'],
  ['简报', '快报'],
  ['核查', '核实', '查证'],
  ['备份', '存档'],
  ['减肥', '减重', '瘦身'],
  ['绿植', '盆栽', '植物'],
  ['头像', '肖像'],
  ['配色', '取色', '色板'],
  ['摘要', '概要', '提要'],
  ['转写', '语音转文字'],
  ['切片', '片段'],
  ['复盘', '回顾'],
  ['跟进', '回访'],
  ['报价', '报价单'],
  ['路演', '路演稿'],
  ['公众号', '微信公众号'],
  ['播客', 'podcast'],
  ['论文', 'paper'],
  ['教程', '课程'],
  ['落地页', '着陆页'],
  ['定价', '价格'],
  ['背调', '背景调查'],
  ['调研', '调查'],
  ['拆解', '剖析'],
  ['挑刺', '挑错'],
  ['飞书', 'lark'],
  ['封面', '封面图'],
  ['开发信', '开发邮件'],
  ['面试题', '面试题库'],
  ['早报', '晨报'],
  ['youtube', '油管'],
  ['截图', '截屏'],
  ['岗位', '职位'],
  ['打分', '评分'],
  ['口吻', '语气'],
  ['杂事', '琐事'],
  ['热量', '卡路里'],
  ['驱虫', '除虫'],
  ['信源', '信息源'],
  ['证书', '资格证'],
  ['练习题', '习题'],
  ['配乐', '背景音乐'],
  ['竖屏', '竖版'],
  ['舆情', '舆论'],
  ['融资', '募资'],
  ['候选人', '应聘者'],
  ['访谈', '采访'],
  ['月报', '月度报告'],
  ['更新日志', 'changelog'],
  ['jd', '职位描述', '岗位描述'],
  ['定时任务', '例行任务'],
]

/** 泛泛的动作和「工具」一类的说法：拆出来以后不要求命中，命中的排前面。 */
const LIGHT = new Set([
  '做', '写', '搞', '弄', '整', '改', '用', '使用', '修改', '优化', '润色', '改进', '完善',
  '制作', '生成', '创建', '制定', '编写', '撰写', '起草', '拟定', '做成', '剪成',
  '工具', '助手', '软件', '神器', '机器人', 'bot', 'app', 'ai',
])

/** 句首的客套和提问：「我想」「帮我」「请问怎么」整段去掉。只放两个字以上的，免得「想法」「求职」被削掉开头。 */
const PREFIXES = ['请帮我', '请帮忙', '请问', '麻烦', '帮忙', '帮我', '替我', '给我', '我想要', '我想', '我要', '我需要', '想要', '需要', '怎么样', '怎么', '如何', '怎样', '有没有', '有什么', '能不能', '能否', '可以', '找个', '找一个', '推荐', '一个人']

/** 拆出来以后直接丢掉的虚词和量词。 */
const STOP = new Set([
  '的', '了', '吗', '呢', '吧', '啊', '呀', '么', '一个', '一份', '一张', '一篇', '一封', '一段', '一套',
  '一下', '一些', '一点', '个', '些', '我', '你', '帮', '请', '把', '给', '让', '和', '与', '及', '跟',
  '或', '能', '会', '想', '要', '怎么', '如何', '什么', '东西', '里的', '中的', '完',
])

/** 单字动词：在哪个位置都单独成词，不粘到前后的字上。 */
const VERBS = new Set('做写剪改学画修拍查找背练读养记算订买搭建用测翻配选看听讲教起取拆排管加去盯审浇估清催预约'.split(''))

const MODALS = new Set('想要能会'.split(''))
const ADJS = new Set('长新小旧'.split(''))
const HAN_ONLY = /^\p{Script=Han}+$/u
const HAN = /\p{Script=Han}/u
const LATIN = /[a-z0-9+#]/
const MIXED_HAN2 = new Set(['简报'])
const MIXED_SUFFIX = new Set(['站', '线', '味', '腔', '报', '端', '股', '轮', '超'])

const groupsOf = new Map<string, string[]>()
for (const group of SYNONYMS) for (const word of group) groupsOf.set(word, [...(groupsOf.get(word) ?? []), ...group])

/** 词表：同义写法、泛动作、虚词里两个字以上的汉字词，按长度从长到短，拆词时先认它们。 */
const LEXICON = [...new Set([
  ...groupsOf.keys(), ...LIGHT, ...STOP,
  '求职', '面试', '周报', '封面', '笔记', '口语', '录音', '建模', '切片', '短片', '片子',
  '简报', '飞书', '绿植', '账单', '头像', '配色', '摘要', '转写', '驱虫', '实习', '校招',
  '开发信', '路演稿', '网球', '教练', '字幕', '纪要', '会议', '视频', '简历', '需求',
  '洗衣机', '早报', '截图', '岗位', '热量', '证书', '竖屏', '舆情', '融资', '访谈', '月报',
])]
  .filter((word) => word.length > 1 && HAN_ONLY.test(word))
  .sort((a, b) => b.length - a.length)

let cached: { segment(text: string): Iterable<{ segment: string; isWordLike?: boolean }> } | null | undefined
function segmenter() {
  const Segmenter = (globalThis as { Intl?: { Segmenter?: new (locale: string, options: object) => unknown } }).Intl?.Segmenter
  if (typeof Segmenter !== 'function') return null // 每次都查：老浏览器没有，单测也能临时拿掉
  return (cached ??= new Segmenter('zh-CN', { granularity: 'word' }) as typeof cached) ?? null
}

function stripPrefix(word: string): string {
  if (PREFIXES.includes(word)) return '' // 用空格隔开单独打的「我想 剪视频」
  for (let changed = true; changed;) {
    changed = false
    for (const prefix of PREFIXES) {
      if (word.length > prefix.length && word.startsWith(prefix)) { word = word.slice(prefix.length); changed = true }
    }
    // 「想学英语」「要做海报」：想、要、能、会后面紧跟单字动作时才去掉（「想法」「会计」不动）。
    if (word.length > 2 && MODALS.has(word[0]) && VERBS.has(word[1])) { word = word.slice(1); changed = true }
  }
  return word
}

/** 词表里没有的一段：交给 Intl.Segmenter，没有就整段当一个词。 */
function splitUnknown(run: string): string[] {
  const seg = segmenter()
  if (!seg) return [run]
  return [...seg.segment(run)].filter((piece) => piece.isWordLike !== false).map((piece) => piece.segment)
}

const isAction = (text: string) => text.length === 1 && (VERBS.has(text) || LIGHT.has(text))
const isAdj = (text: string) => text.length === 1 && ADJS.has(text)

/**
 * 把一段纯汉字拆成词：先按词表从左到右取最长的，剩下的交给分词器。
 * 分词器常把不认识的词拆成单字（小/红/书、优/化），所以相邻的单字并回一个词；
 * 单字动作在哪个位置都单独成词；形容用的单字不往前粘到动作上，可以和后面的字并成词。
 * 「小红书」「洗衣机」这类真词靠词表或并字保住。
 */
function splitHan(text: string): string[] {
  const pieces: { text: string; known: boolean }[] = []
  let rest = ''
  const flush = () => {
    if (rest) for (const piece of splitUnknown(rest)) pieces.push({ text: piece, known: false })
    rest = ''
  }
  for (let i = 0; i < text.length;) {
    const word = LEXICON.find((entry) => text.startsWith(entry, i))
    if (word) { flush(); pieces.push({ text: word, known: true }); i += word.length } else { rest += text[i]; i += 1 }
  }
  flush()

  // 「看完」「听完」：分词器常把它们收成一个词，拆回动作和「完」。
  for (let i = 0; i < pieces.length; i++) {
    const text = pieces[i].text
    if (!pieces[i].known && text.length === 2 && isAction(text[0]) && text[1] === '完') {
      pieces.splice(i, 1, { text: text[0], known: false }, { text: '完', known: false })
    }
  }

  const out: { text: string; known: boolean }[] = []
  for (const piece of pieces) {
    const last = out[out.length - 1]
    const single = !piece.known && piece.text.length === 1 && !STOP.has(piece.text)
    if (STOP.has(piece.text) && piece.text.length === 1) { out.push({ ...piece }); continue }
    if (isAction(piece.text)) { out.push({ ...piece }); continue }
    if (isAdj(piece.text) && !piece.known) { out.push({ ...piece }); continue }
    if (single && last && !last.known && !STOP.has(last.text) && !isAction(last.text)) last.text += piece.text
    else out.push({ ...piece })
  }
  return out.map((piece) => piece.text)
}

/** 中英混写的专名：B站、K线、AI味、X简报。整词留下，不拆成单字母。单个字母后面的汉字只有确实是专名后缀才并进去。 */
function mixedNameAt(text: string, index: number): string | null {
  const rest = text.slice(index)
  const one = rest.match(/^[a-z](\p{Script=Han}{1,2})/u)
  if (one) {
    const han = one[1]
    if (han.length === 1) return MIXED_SUFFIX.has(han) ? rest.slice(0, 2) : null
    if (MIXED_HAN2.has(han)) return rest.slice(0, 3)
    if (MIXED_SUFFIX.has(han[0])) return rest.slice(0, 2)
    return null
  }
  const multi = rest.match(/^[a-z0-9]{2,3}(\p{Script=Han})/u)
  if (multi && (MIXED_SUFFIX.has(multi[1]) || rest.length === multi[0].length)) return multi[0]
  return null
}

function isMixedName(text: string): boolean {
  return mixedNameAt(text, 0) === text
}

/** 中英混写的长词：拆出里面的中文动作和名词，专名留成一个词。 */
function splitMixed(text: string): string[] {
  if (isMixedName(text)) return [text]
  const out: string[] = []
  for (let i = 0; i < text.length;) {
    const name = mixedNameAt(text, i)
    if (name) { out.push(name); i += name.length; continue }
    if (HAN.test(text[i])) {
      let j = i + 1
      while (j < text.length && HAN.test(text[j])) j += 1
      out.push(...splitHan(text.slice(i, j)))
      i = j
      continue
    }
    if (LATIN.test(text[i])) {
      let j = i + 1
      while (j < text.length && LATIN.test(text[j])) j += 1
      out.push(text.slice(i, j))
      i = j
      continue
    }
    i += 1
  }
  return out
}

/** queryWords 会把「AI味」拆成 ai / 味；备用检索里把这种专名接回去。 */
function rejoinMixed(words: readonly string[]): string[] {
  const out: string[] = []
  for (let i = 0; i < words.length; i++) {
    const cur = words[i], next = words[i + 1]
    if (next && /^[a-z0-9]{2,3}$/.test(cur) && HAN.test(next[0]) && (next.length === 1 ? MIXED_SUFFIX.has(next) : MIXED_SUFFIX.has(next[0]))) {
      out.push(cur + next[0])
      if (next.length > 1) out.push(next.slice(1))
      i += 1
    } else out.push(cur)
  }
  return out
}

/** 一个词的几种写法：它自己，加上它所在各组的写法（单个汉字的只留它自己）。 */
function expand(word: string): string[] {
  const alts = [word, ...(groupsOf.get(word) ?? [])].filter((alt) => alt === word || !(alt.length === 1 && HAN_ONLY.test(alt)))
  return [...new Set(alts)]
}

/** 单字动作不算实词；放宽档只数实词。 */
export function isContentTerm(term: Pick<Term, 'alts' | 'optional'>): boolean {
  const word = term.alts[0] ?? ''
  return !term.optional && !(word.length === 1 && HAN_ONLY.test(word) && isAction(word))
}

function asTerm(token: string, optional: boolean): Term {
  const term = { alts: expand(token), optional, content: false }
  term.content = isContentTerm(term)
  return term
}

/**
 * 原检索没有结果时的备用词组。words 是 queryWords 拆好、统一过写法的词。
 * 纯汉字的词去掉「我想」「帮我」一类开头再拆开；中英混写的长词拆出中文动作和名词，
 * 「B站」「K线」「AI味」「3D」这类专名留成一个词。每个词都要命中（泛泛的动作除外），
 * 某个词的同义写法命中也算。拆完和原来一样、也没有别的写法时返回 null：再搜一遍也不会有结果。
 */
export function fallbackTerms(words: readonly string[]): Term[] | null {
  const tokens: string[] = []
  for (const raw of rejoinMixed(words)) {
    const stripped = stripPrefix(raw.replace(/[。！？!?，,]+$/u, ''))
    if (!stripped) continue
    const word = stripped.replace(/加上(?=.)/gu, '加')
    if (HAN_ONLY.test(word)) { tokens.push(...splitHan(word)); continue }
    if (HAN.test(word) && LATIN.test(word)) { tokens.push(...splitMixed(word)); continue }
    tokens.push(word)
  }
  const kept = [...new Set(tokens.filter((token) => token && !STOP.has(token)))]
  if (!kept.length) return null
  // 去掉客套话后只剩单字或泛动作，不凭「帮我做」「我想写」猜测任务。
  if (kept.length === 1 && (kept[0].length === 1 || LIGHT.has(kept[0])) && kept[0] !== words[0]) return null
  const allLight = kept.every((token) => LIGHT.has(token))
  const terms = kept.map((token) => asTerm(token, !allLight && LIGHT.has(token)))
  const same = terms.length === words.length && terms.every((term, i) => !term.optional && term.alts.length === 1 && term.alts[0] === words[i])
  // 拆完和原来一样时，严格重试不会多出结果；若已有 3 个及以上实词，仍把词组交出去，给放宽档数实词。
  if (same) return terms.filter((term) => term.content).length >= 3 ? terms : null
  return terms
}
