import { GROK_GROUP_MAX, GROK_LOCAL, GROK_LOCAL_SETTING, grokComputerOf } from './platform.mjs'

// 组队提示词从公开小队摘要派生，不在 squad.yaml 里再抄一份长文本。
// squad.yaml 的 kickoff 受 500 字上限约束；OpenBot 的完整提示词在这里生成，页面上复制的就是这份。
const CN = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十']
const count = (n) => Number.isInteger(n) && n >= 0 && n <= 10 ? CN[n] : String(n)

// 在构建时把岗位描述装进一条可独立使用的消息，不要求用户或 Grok Bot 去下载文件。
export function buildGrokSetupPrompt(data) {
  const { intake, tracker } = data.grokSetup
  const members = data.members
  const start = intake ? `请给我空白的「${intake.title}」，填好后发给` : '请提醒我把第一条任务发给'
  const roles = members.map((member, index) => [
    `${index + 1}. ${member.name}`,
    index === 0 && intake && `${intake.title}包含${intake.fields.map(field => field.label).join('、')}。`,
    index === members.length - 1 && tracker && `${tracker.title}的列名为「${tracker.columns.join('｜')}」。`,
    member.instruction,
  ].filter(Boolean).join('\n'))
  return [
    `请在我的 Grok Bot 里创建「${data.name}」。请实际调用创建 Bot 的功能（CreateAgent 或当前可用的等效工具），逐个建立以下${count(members.length)}个独立 Bot，不要只列方案，也不要由你扮演全队。`,
    '先查已有成员。遇到同名或无法确认身份的 Bot，保留原配置并问我是否复用。中途失败先检查创建结果，只补缺少的岗位，不能重复建。没有创建工具就明确说明，给我未完成的岗位和可粘贴的描述，不能假报成功。',
    '用每项第一行的名字（去掉序号）命名。将该项职责和以下协作约定写进对应 Bot 的长期描述，不能只留在这次对话里。全程中文，只用我允许公开的事实，只在本队内交接，逐次带上我选定的目标和已核实的资料。不能直接交接时，写明接收人并给我一段可直接转交的完整消息。不得自行发布、付费、登录外部账号或开启提醒。',
    ...roles,
    `建好后，若支持建群，把这${count(members.length)}位加入新群「${data.name}」，已有同名群先问我，不要加入其他人。不能建群就告诉我如何找到成员。逐个核对名字和描述，列出已创建、已复用、待处理及原因，标明未核实的部分。描述未完整保存时，给我缺失的原文和补充方法。${start}「${members[0].name}」。`,
  ].join('\n\n')
}

// Grok Bot 一个群放不下时，从后往前不建可以不装的岗位（校验保证可选的够数）。
export function grokSkipped(members) {
  const extra = members.length - GROK_GROUP_MAX
  return extra > 0 ? members.filter((member) => member.optional).slice(-extra) : []
}

// OpenBot 小队的组队提示词，OpenBot 和 Grok Bot 共用一段（决策 84）：
// 成员和技能地址只写一遍，两边做法不同的地方分开写，收到的 Bot 照自己所在的那一边做。
// Grok Bot 里 Bot 只在用户本人开口时才给自己存技能（2026-12-21 实测），所以由收到提示词的 Bot 统一存进共享技能库。
// 新 Bot 建好会自己醒一次，描述最前面先写待命，免得它自己开工。
export function buildSquadPrompt(squad) {
  if (squad?.grokSetup) return squad.kickoff
  const name = squad?.name ?? ''
  const members = Array.isArray(squad?.members) ? squad.members : []
  const leader = members.find((member) => member.bot === squad?.leader) ?? members[0]
  const leadName = leader?.name ?? ''
  const rows = members.map((member) => [member.name, member.engine, member.skillName, member.skillUrl].join('｜'))
  const skipped = grokSkipped(members)
  const skippedNames = skipped.map((member) => member.name).join('、')
  const grokCount = members.length - skipped.length
  const local = grokComputerOf(squad) === GROK_LOCAL
  const routines = members.some((member) => member.selfRunning)
  return [
    `请为我建一支「${name}」。OpenBot 和 Grok Bot 都照这段话建，两边做法不同的地方分开写了，照你所在的那一边做。先检查已有的 Bot、频道或群和可用模型。遇到同名的 Bot、频道或群，先问我如何处理，保留原有配置。示例模型不可用时，从我已有的模型里选适合该岗位的，告诉我实际用了哪个。不要替我购买服务。`,
    '',
    `新建以下${count(members.length)}个 Bot。每行给出岗位、示例模型、公开技能名和技能全文地址。逐个读取全文，将技能安装到对应的 Bot，并核对安装结果。`,
    '',
    ...rows,
    '',
    `在 OpenBot 里：建一个叫「${name}」的频道，把这${count(members.length)}个 Bot 都加入，设${leadName}为负责人。`,
    '',
    '在 Grok Bot 里：',
    `- 用 CreateAgent 或当前可用的等效工具逐个建，不要由你扮演全队。${skipped.length ? `一个群最多 ${GROK_GROUP_MAX} 个 Bot，${skippedNames}不建，只建另外${count(grokCount)}个；技能里要找${skippedNames}的那一步跳过，告诉我没做。` : ''}`,
    '- 技能由你来存：Grok Bot 只在我本人开口时才给自己存技能，别的 Bot 转过去会被拒，所以不要让新 Bot 自己存。你逐个读技能全文，照下面的说法换掉 OpenBot 的写法，存进共享技能库，名字用公开技能名。存不进去的，在那个 Bot 的长期描述里写上技能全文地址，让它接活前先读一遍。',
    `- 每个新 Bot 的长期描述最前面写「建好后先待命，等用户或队友派活再动手」，再写它在「${name}」里的岗位、它用共享技能库里的哪个技能、接活先照技能做；${leadName}负责接我的活。`,
    `- 建一个叫「${name}」的群，把这${count(grokCount)}位加进去，不加别人。`,
    '- 技能是照 OpenBot 写的，换成 Grok Bot 的说法：频道就是这个群；openbot.send_to_channel、openbot.send_message 改用群消息或 SendToAgent；openbot.create_agent、openbot.install_local_skill、openbot.update_channel 改成 CreateAgent、用共享技能库里同一个技能、拉进群；openbot.create_routine 改用例行任务；「OpenBot 里登录某个模型」不用管。',
    local
      ? `- 全队在我这台电脑上干活，不用你的云电脑：技能里的「OpenBot 共享目录」换成我电脑上的 ~/grokbot-shared。动手前先确认我打开了${GROK_LOCAL_SETTING}，没开就停下告诉我去开。${routines ? '例行任务在云上跑，读不到我电脑上的文件，任务要用的内容直接写进任务里。' : ''}`
      : '- 全队在你的云电脑上干活：技能里的「OpenBot 共享目录」换成云电脑上的 /workspace/grokbot-shared，例行任务也读得到。',
    '',
    '最后请每位成员在频道或群里用一句话说明自己负责什么，再告诉我频道或群名、成员、实际模型和各技能的安装结果。如果当前版本缺少某一步所需的操作或授权，说明已完成的部分和我需要手动做的那一步，再从那里继续。',
  ].join('\n')
}
