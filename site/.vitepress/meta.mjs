// 站点级配置：站名、仓库地址、安装提示词、默认台词。全站只在这里改。
import { GROK_LOCAL_SETTING } from '../../scripts/lib/platform.mjs'

export const AUTHOR_COPY = {
  botsTitle: 'Bot', squadsTitle: '小队',
  botCount: (n) => `${n} 个`, squadCount: (n) => `${n} 支`,
  handle: (login) => `@${login}`,
  pageTitle: (a) => `${a.name} 的${a.bots.length && a.squads.length ? ' Bot 和小队' : a.bots.length ? ' Bot' : '小队'}`,
  description: (a) => `${a.name}（@${a.login}）在 Bot 直聘上架的 ${[a.bots.length && `${a.bots.length} 个 Bot`, a.squads.length && `${a.squads.length} 支小队`].filter(Boolean).join('、')}。`,
}

export const SITE = {
  // 占位站名，正式名字定了改这里
  name: 'Bot 直聘',
  // 只给页面的 meta description 用，界面上不显示
  tagline: 'Grok Bot 模板货架：挑一个顺手的直接导入，也欢迎把你做的 Bot 挂上来。',
  repo: 'https://github.com/jakob52123/bot-zhipin',
  // 正式域名（2026-11-15 起）。旧地址 bot-zhipin.pages.dev 还能打开，页面头部的脚本会把它跳到这里（config.mts）。
  url: 'https://bot.jiachengbo.com',
  legacyHost: 'bot-zhipin.pages.dev',
  branch: 'main',
}

// 九只吉祥物：每个分组配一只（theme/color.ts 的 CATEGORY_MASCOTS，单测保证一一对应），标签页图标的颜色也从这里取。
// 它们原先站在首屏的砖墙上；首屏换成球池（货架上的真 Bot）以后不再出现在首屏。顺序别动：单测按这个顺序检查相邻不撞色。
export const HERO_MASCOTS = [
  { key: 'amber', shape: 'hex', color: '#f5a623' },
  { key: 'teal', shape: 'star', color: '#14b8a6' },
  { key: 'orange', shape: 'blob', color: '#ff6a13' },
  { key: 'pink', shape: 'sparkle', color: '#ff2e93' },
  { key: 'blue', shape: 'cloud', color: '#3b82f6' },
  { key: 'rose', shape: 'heart', color: '#f43f5e' },
  { key: 'violet', shape: 'tablet', color: '#8b5cf6' },
  { key: 'mint', shape: 'teardrop', color: '#34d399' },
  { key: 'brown', shape: 'pebble', color: '#9a6a3a' },
]

// 首页货架的固定文案。界面上不放解释性的句子（决策 37）：这里只有标题、按钮、标签、计数和状态反馈。
// 能出现在界面上的固定文字以 B2-UI 任务书第 2 节的清单为准，要加新的先问用户。
// 搜索占位字首屏搜索框和搜索面板共用。
export const SHELF_COPY = {
  searchPlaceholder: '搜索',
  searchLabel: '搜索 Bot、Prompt 和 Skills',
  contribute: '我要投稿',
  // 区块标题
  featuredTitle: '本周主推',
  collectionsTitle: '专题',
  allTitle: '全部 Bot',
  // 工具栏：分组切换（「全部」+ 各分组名 + 数量）和排序。roleLabel、sortLabel 只给读屏。
  allRoles: '全部',
  roleLabel: '按分组筛选',
  sortLabel: '排序',
  sortRec: '推荐',
  sortNew: '最新',
  sortHot: '最热',
  // 计数
  total: (count) => `共 ${count} 个`,
  groupCount: (count) => `${count} 个`,
  collectionCount: (count) => `${count} 个 Bot`,
  // 每组先露几张，其余展开
  expand: (count) => `展开 ${count} 个`,
  collapse: '收起',
  // 专题筛选条：「专题：<标题> · N 个」+「清除」
  collectionKind: '专题：',
  filterCount: (count) => ` · ${count} 个`,
  clear: '清除',
  // 筛选为空
  emptyFilter: '这个分组还没有 Bot',
  showAll: '看看全部',
}

// 每个分组一句说明。分组的取值和顺序只认 schema（bot.schema.json 的 category）；单测保证这里一个不多、一个不少。
export const CATEGORY_COPY = {
  产品: '想清楚做什么，写出来，做出来，再挑毛病',
  市场: '盯竞品，定定位，做投放，看数据',
  销售: '找客户，备会，跟进，复盘',
  内容: '找选题，写稿，剪视频',
  运营: '办活动，管行政，招人',
  学习: '学东西，跟进展，备考',
  求职: '改简历，练面试，找机会',
  管家: '管你的 Bot：省额度、备份、接飞书、派活',
  生活: '记账、健康，还有好玩的',
}

export const POKE_PITCHES = ['哎，痒！', '再戳我就变形了', '好啦好啦，我在呢', '你找我呀？']
export const ANGRY_PITCH = '别戳啦！'
export const NOT_FOUND = {
  title: '这一页走丢了',
  back: '回货架看看',
}

export const CONTRIBUTE_URL = '/submit'

// 全站页脚。用户定（2026-11-15）：创建人「贾程博 · 深圳且曼学院」，鸣谢只写且曼学院，放开源仓库链接。
export const FOOTER = {
  creatorLabel: '创建人',
  creator: '贾程博',
  org: '深圳且曼学院',
  repoLabel: '开源项目',
  license: 'MIT 许可',
  privacy: '隐私说明',
  thanksLabel: '鸣谢',
  thanks: '且曼学院',
}

/** 投稿页的定稿提示词。 */
export const submitPrompt = () =>
  [
    `请帮我把我做的 Grok Bot 投稿到「Bot 直聘」：${SITE.repo}`,
    '1. 先完整读一遍仓库根目录的 AGENTS.md，严格按它的步骤做。',
    '2. 能从你自己（或我的 Bot 配置）里查到的信息直接用，查不到的再一次问清我；不要编造效果。',
    '3. 不要向我要 GitHub 令牌或密码。',
    `4. 最后给我一个 ${SITE.url}/submit 开头的投稿链接。`,
  ].join('\n')

/** 某个 Bot 在仓库里的地址，安装提示词里用 */
export const botRepoUrl = (slug) => `${SITE.repo}/tree/${SITE.branch}/bots/${slug}`

/**
 * 「复制安装提示词」按钮复制的内容。文字由产品定稿，改动前先确认。
 * Grok Bot：发给自己的 Grok Bot，让它把技能装到自己身上。
 * OpenBot：OpenBot 和 Grok Bot 共用一段（决策 84）。发给 OpenBot 里随便哪个 Agent，它新建一个 Agent；
 * 发给 Grok Bot，它新建一个 Bot，在用户自己的电脑上干活（OpenBot 的 Bot 都是照本机写的）。
 * Grok Bot 里 Bot 只在用户本人开口时才给自己存技能，所以技能由收到这段话的 Bot 存进共享技能库。
 * 新 Bot 建好会自己醒一次，岗位说明里写着「第一次装好」就会直接在用户电脑上开装（12-21 实测 git clone 了），所以描述最前面先写待命。
 */
export function installPrompt(slug, platform = 'Grok Bot', { skills = [], hasRoutines = false } = {}) {
  // 只看文件摘要，不从权限或 about 中推断要安装的内容。
  const hasSkills = skills.length > 0
  const files = `ROLE.md${hasSkills ? '、skills/ 下的所有 SKILL.md' : ''}${hasRoutines ? ' 和 routines.md' : ''}`
  const grokSkills = hasSkills ? '技能由你来存：Grok Bot 只在我本人开口时才给自己存技能，所以不要让新 Bot 自己存；你把每个技能存进共享技能库，再在它的长期描述里写明用哪几个。' : ''
  return (platform === 'OpenBot' ? [
    `请帮我装上这个 Bot：${botRepoUrl(slug)}。OpenBot 和 Grok Bot 都照这段话装，两边做法不同的地方分开写了，照你所在的那一边做。`,
    `1. 先读里面的 bot.yaml、${files}，用几句话告诉我它会做什么、需要哪些权限、会访问哪些外部服务、要我先准备什么。`,
    `2. 等我确认后，新建一个 Bot 来当它，名字和简介用 bot.yaml 的 name 和 tagline。${hasRoutines ? 'routines.md 里的定时任务先建好但不开，等我说开再开。' : ''}`,
    `   - 在 OpenBot 里：把 ROLE.md 写进它的 Instructions${hasSkills ? '；把每个技能存进本地技能库并装给它' : ''}。`,
    `   - 在 Grok Bot 里：用 CreateAgent 或当前可用的等效工具新建。它的长期描述最前面写：「建好后先待命，等用户本人来找你再动手；没有用户本人的话，不下载、不安装、不改用户电脑上的文件。」后面接 ROLE.md 全文，写不下就写上 ROLE.md 的地址，让它接活前先读。${grokSkills}它在我这台电脑上干活，不用你的云电脑：动手前先确认我打开了${GROK_LOCAL_SETTING}，没开就停下告诉我去开。`,
    '3. 装完告诉我装了什么、第一句话该跟它说什么。',
  ] : [
    `请帮我安装一个 Bot：${botRepoUrl(slug)}`,
    `1. 先读里面的 ${files}，用几句话告诉我它会做什么、需要哪些权限、会访问哪些外部服务。`,
    `2. 等我确认后，${hasSkills ? '把这些技能保存为你的技能，' : ''}记住 ROLE.md 里的岗位职责。${hasRoutines ? '按 routines.md 配置定时任务，先建好但不开，等我说开再开。' : ''}`,
    '3. 装完告诉我装了什么、怎么用。',
  ]).join('\n')
}

/**
 * 复制出去的试跑句。带定时任务的 Bot 装好后会先弹「允许保存例行任务吗？」，不点就不回答，所以前面多带一句。
 * 这句是说给 Bot 听的，只在复制时带上，页面上不显示（决策 89）。要拦的是「建」，写「先别开」拦不住（12-26 实测）。
 */
export const trialPrompt = (trial, { selfRunning = false } = {}) => trial && selfRunning
  ? `先跳过所有设置，例行任务一个都别建，关着的也别建，直接做下面这件事。\n\n${trial}`
  : trial

/** 没写 pitch 的 Bot，悬停时从这里随机挑一句。都是本站自己写的。 */
export const DEFAULT_PITCHES = [
  '挑我吧，上岗不用培训。',
  '重复的活交给我，你去想更重要的事。',
  '不画大饼，只交能用的结果。',
  '导入一次，天天替你跑腿。',
  '简历就在详情页，欢迎来面试。',
  '额度花在刀刃上，这事我在行。',
  '别急着走，点开看看我会什么。',
]

// 小队：首页区块、小队页、搜索面板里的固定文字。界面上不放解释性的句子，这里只有标题、标签、按钮和状态反馈。
export const SQUAD_COPY = {
  title: '小队',
  // 这两样只在分享图上用（scripts/og/card.mjs），页面上不显示
  tag: '小队',
  count: (n) => `${n} 个 Bot`,
  recruit: '投稿小队',
  start: '开始组队',
  reference: '参考片',
  // 只给读屏：参考片画面上那颗按钮的名字
  referencePlay: '播放参考片',
  referencePause: '暂停参考片',
  roster: '阵容',
  flow: '怎么配合',
  setup: '组队步骤',
  // 只出现在整队复制入口。单个 Bot 的安装目标仍由原始平台决定。
  harness: '适配所有 Harness',
  harnessHint: '支持委派时按岗位协作，否则由当前助手完成并注明单人自检。',
  kickoffNext: '粘贴到你的 AI 对话',
  cost: '整队的代价',
  notes: '要知道的事',
  optional: '可选',
  missing: '未收录',
  import: '导入',
  imported: (done, total) => `已导入 ${done} / ${total}`,
  // 只给读屏：每个成员前面那个打勾按钮的名字
  importedLabel: '已导入',
  copy: '复制',
  copied: '已复制',
  copyKickoff: '复制组队提示词',
  grokCopied: '已复制，发给 Grok Bot',
  openbotCopied: '已复制，发给 OpenBot 或 Grok Bot',
  // 只给读屏：复制不了时正文已经选中
  copyFailed: '没复制上，已选中文字，按 ⌘C 或 Ctrl+C 复制',
  quota: '额度',
  permissions: '权限',
  prerequisites: '导入前准备',
  prerequisitesOpenbot: '常驻建队准备',
  prerequisitesConversation: '开工前准备',
  you: '你',
}
/** 招募卡上「投稿小队」链到仓库里的投稿说明。 */
export const SQUAD_CONTRIBUTE_URL = `${SITE.repo}/blob/${SITE.branch}/CONTRIBUTING.md#${encodeURIComponent('投稿小队')}`
