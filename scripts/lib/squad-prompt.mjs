// 组队提示词从公开小队摘要派生，不在 squad.yaml 里再抄一份长文本。
// squad.yaml 的 kickoff 受 500 字上限约束；OpenBot 的完整提示词在这里生成，页面上复制的就是这份。
const CN = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十']
const count = (n) => Number.isInteger(n) && n >= 0 && n <= 10 ? CN[n] : String(n)

export function buildSquadPrompt(squad) {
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
