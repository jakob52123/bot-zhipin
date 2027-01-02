import { expect, it } from 'vitest'
import { renderLlms } from '../../scripts/lib/llms.mjs'
import { SITE } from '../../site/.vitepress/meta.mjs'

it('仅列出非空分组，按枚举顺序、组内中文叫法排序，小队单独成节', () => {
  const bots = [
    { name: 'Zoo', nameZh: '安安', category: '内容', detailUrl: '/bots/aa', tagline: '安安简介' },
    { name: '早早', category: '产品', detailUrl: '/bots/bb', tagline: '早早简介' },
    { name: 'Zebra', nameZh: '阿宝', category: '产品', detailUrl: '/bots/cc', tagline: '阿宝简介' },
  ]
  const squads = [{ name: '示例小队', detailUrl: '/squads/team', tagline: '队伍简介' }]
  const text = renderLlms({ bots, squads }, ['产品', '市场', '内容'])
  expect(text.startsWith(`# ${SITE.name}\n\n> ${SITE.tagline}\n\n`)).toBe(true)
  expect(text).toContain('现在收录 3 个 Bot、1 支小队，分成 产品、内容 这几组。')
  expect(text.slice(text.indexOf('## Bot\n'))).toBe(`## Bot

### 产品

- [阿宝（Zebra）](${SITE.url}/bots/cc)：阿宝简介
- [早早](${SITE.url}/bots/bb)：早早简介

### 内容

- [安安（Zoo）](${SITE.url}/bots/aa)：安安简介

## 小队

- [示例小队](${SITE.url}/squads/team)：队伍简介
`)
})

it('没有小队时省略小队节，末尾只有一个换行', () => {
  const text = renderLlms({ bots: [], squads: [] }, [])
  expect(text).not.toContain('## 小队')
  expect(text.endsWith('## Bot\n')).toBe(true)
})

it('llms.txt 列出开发专业团队和小队查询入口', () => {
  const text = renderLlms({ bots: [], squads: [{ name: '开发专业团队', tagline: '软件外包组', detailUrl: '/squads/dev-team' }] }, [])
  expect(text).toContain(`- [开发专业团队](${SITE.url}/squads/dev-team)：软件外包组`)
  expect(text).toContain('`--kind squad`')
  expect(text).toContain('`--get squad/<slug>`')
  expect(text).toContain('`kind=squad`')
  expect(text).toContain('`/data/squads/<slug>.json`')
})

it('OpenBot 的 Bot 标平台，并写明也能装进 Grok Bot（决策 84）', () => {
  const bots = [{ name: '百搭剪辑', category: '内容', detailUrl: '/bots/video-clip-sop', tagline: '剪短视频', platform: 'OpenBot' }]
  const text = renderLlms({ bots, squads: [] }, ['内容'])
  expect(text).toContain(`- [百搭剪辑（OpenBot，也能装进 Grok Bot）](${SITE.url}/bots/video-clip-sop)：剪短视频`)
  expect(text).toContain('原样粘贴到 AI 对话')
  expect(text).toContain('OpenBot 小队可在 OpenBot 或 Grok Bot 创建常驻成员')
  expect(text).toContain('其他 Grok 小队逐个导入模板')
})
