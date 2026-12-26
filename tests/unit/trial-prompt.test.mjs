import { expect, it } from 'vitest'
import { shelfData } from '../../site/.vitepress/data/bots.mjs'
import { trialPrompt } from '../../site/.vitepress/meta.mjs'

it('会定时运行的 Bot，复制出去的试跑句前面多一句说给 Bot 听的话，原文一字不改', () => {
  const sent = trialPrompt('帮我出一份日报', { selfRunning: true })
  expect(sent).toBe('先跳过所有设置，例行任务一个都别建，关着的也别建，直接做下面这件事。\n\n帮我出一份日报')
  expect(trialPrompt('帮我出一份日报', { selfRunning: false })).toBe('帮我出一份日报')
  expect(trialPrompt('帮我出一份日报')).toBe('帮我出一份日报')
  expect(trialPrompt('', { selfRunning: true })).toBe('')
})

it('货架上给人看的试跑句不写这句', () => {
  const { bots } = shelfData()
  expect(bots.filter((bot) => bot.selfRunning && bot.about?.trial).length).toBeGreaterThan(0)
  expect(bots.filter((bot) => /例行任务一个都别建/.test(JSON.stringify(bot.about ?? {}))).map((bot) => bot.slug)).toEqual([])
})
