// 公开的产品更新，不是 Git 标签。按北京时间倒序，同日的改动写在同一条里。
export const changeKinds = ['新功能', '优化', '修复', '新上架'] as const
export type ChangeKind = (typeof changeKinds)[number]

interface Release {
  date: string
  kind: ChangeKind
  title: string
  text: string | [label: string, description: string][]
  target?: `/bots/${string}` | `/squads/${string}`
  demo?: 'names'
  expanded?: boolean
}

export const releases: Release[] = [
  {
    date: '2027-01-03', kind: '新功能', title: '一段组队提示词，换个 AI 工具也能用',
    text: '开发专业团队、AI 旅游公司、UGC 带货小组和 GEO 团队都支持直接粘贴到 AI 对话。能分工就按岗位协作，不能分工就由当前助手完成并注明自检。',
    target: '/squads/dev-team',
  },
  {
    date: '2027-01-02', kind: '修复', title: '更新百搭剪辑安装步骤，暂停两个失效模板的导入',
    text: '百搭剪辑试跑先在工作台导入录像，发布要在工作台确认。AI 说法核查员和 AI 早报员的模板暂不可用。planning-with-files 已复核至 v3.37.5。',
    target: '/bots/video-clip-sop',
  },
  {
    date: '2026-12-28', kind: '优化', title: '20 个 Bot 有了新叫法',
    text: '新旧名字都能搜，也能用成员名找小队。', demo: 'names',
  },
  {
    date: '2026-12-27', kind: '修复', title: '补齐百搭剪辑的安装步骤',
    text: '用 Codex 驱动剪辑时，安装指引补上了 ChatCut 的授权步骤。不想花生图额度，也可以改用模板拼封面。',
    target: '/bots/video-clip-sop',
  },
  {
    date: '2026-12-26', kind: '新功能', title: '按任务找 Bot，在小队页直接导入',
    text: [
      ['搜索', '不用记名字，直接搜「剪视频」「改简历」「学英语」。'],
      ['导入', '在小队页导入成员，装好后自己打勾才计入进度。'],
      ['复制', '复制安装提示词后，按钮会告诉你发给谁。'],
    ],
    expanded: true,
  },
  {
    date: '2026-12-22', kind: '新功能', title: 'OpenBot 小队也能装进 Grok Bot',
    text: '带货小组、开发专业团队和 AI 旅游公司，用同一段组队提示词就能在 OpenBot 或 Grok Bot 里建队。',
  },
  {
    date: '2026-12-17', kind: '新上架', title: 'GEO 团队',
    text: '四个 Bot 分工挖词、写稿、改写和跟踪推荐。把客户常问的问题写成攻略，再看豆包有没有推荐你。',
    target: '/squads/geo-team',
  },
  {
    date: '2026-12-06', kind: '新上架', title: 'AI 旅游公司',
    text: '告诉旅行总管你想去哪，发来收藏的攻略，小队一起查交通、核对景点、排行程。',
    target: '/squads/travel-agency',
  },
]

export const versionOf = (date: string) => `v${date.slice(2).replaceAll('-', '.')}`
