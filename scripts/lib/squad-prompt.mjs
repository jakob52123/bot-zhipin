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

export function buildSquadPrompt(squad) {
  if (squad?.grokSetup) return squad.kickoff
  const name = squad?.name ?? ''
  const members = Array.isArray(squad?.members) ? squad.members : []
  const leader = members.find((member) => member.bot === squad?.leader) ?? members[0]
  const leadName = leader?.name ?? ''
  const rows = members.map((member) => [member.name, member.engine, member.skillName, member.skillUrl].join('｜'))
  return [
    `请在 OpenBot 里为我建一支「${name}」。先检查已有的 Bot、频道和可用模型。遇到同名的 Bot 或频道，先问我如何处理，保留原有配置。示例模型不可用时，从我已有的模型里选适合该岗位的，告诉我实际用了哪个。不要替我购买服务。`,
    '',
    `新建以下${count(members.length)}个 Bot。每行给出岗位、示例模型、公开技能名和技能全文地址。逐个读取全文，将技能安装到对应的 Bot，并核对安装结果。`,
    '',
    ...rows,
    '',
    `建一个叫「${name}」的频道，把这${count(members.length)}个 Bot 都加入，设${leadName}为负责人。请让${count(members.length)}位成员各自在频道里用一句话说明自己负责什么。最后告诉我频道名、成员、实际模型和各技能的安装结果。如果当前版本缺少某一步所需的操作或授权，说明已完成的部分和我需要手动做的那一步，再从那里继续。`,
  ].join('\n')
}
