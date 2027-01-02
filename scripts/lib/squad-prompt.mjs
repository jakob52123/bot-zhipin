import { GROK_GROUP_MAX, GROK_LOCAL, GROK_LOCAL_SETTING, grokComputerOf } from './platform.mjs'

const CN = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十']
const count = (n) => Number.isInteger(n) && n >= 0 && n <= 10 ? CN[n] : String(n)

// 一支队只生成一段 kickoff。能建常驻 Bot 的客户端沿用建队流程，其他环境无需读链接。
// 用首句的队名兼容搜索框识别。两种方式互斥，避免在普通会话里触发安装或创建成员。
function combine(name, native, conversation, setup) {
  return [
    `请为我建一支「${name}」。根据当前能力只选一种方式。`,
    `仅当你运行在 ${native}、能创建独立 Bot 且我没有附上任务时，执行常驻建队。其他情况只用当前对话，跳过常驻建队的指令和链接，不安装、不建群、不虚报创建结果。`,
    '【当前对话】',
    conversation,
    `【常驻建队】仅限 ${native}。其他环境跳过本节，继续处理我附在提示词之后的任务。`,
    setup,
    '【组队提示词结束】',
  ].join('\n\n')
}

function dispatch(fallback = '缺工具或资料时先交付可用的草案，标出待核实的部分。') {
  return `按当前对话实际能用的工具和权限工作，不用问我用的是什么平台，也不用我安装插件、下载文件或选模型。
- 能调度成员就用原生团队、子任务或独立会话，只派本单需要的岗位。用当前已有的资源，人数或并发有限就分批。同一份文件同一时间只交给一个人修改。
- 无法委派就由你直接完成能做的工作，交付时注明「单人自检」。${fallback}若我明确要求独立复核而你做不到，给我一段能直接贴进新会话的复核任务，等结果回来再判断。`
}

const HANDOFF = '每次交接只传本岗职责、必要输入和版本、允许改什么、要交什么、怎样算完成。能共享文件就给准确路径，否则直接附内容。收到实际产物再往下走。'
const BOUNDARIES = '只在获准范围内工作。未经我明确确认，不创建常驻成员、不开定时任务、不登录账号、不花钱、不提交订单、不发布、不对外发消息。按实际产物汇报已做和未验证的部分，不得编造结果。'

// 开发队的方案复核和验收是两次不同的独立交接。名字跟着岗位走。
function development(squad, leadName, roles) {
  return [
    `你是「${squad.name}」的${leadName}。把我的需求变成能验收的成果。你负责接单、分工和交付，全程由你跟我沟通。`,
    '如果我还没给需求，只问「你想做什么？做到什么程度算完成？」然后等我回复。如果已经给了，直接接单。只追问会改变做法或验收结果的缺口。',
    dispatch('不能读写项目时，根据我给的材料交付可直接使用的代码、补丁或方案和验证步骤，标清没跑过的部分。'),
    `怎么分工
1. ${roles['dev-lead']}把原话整理成目标、不能动的范围和逐条可验证的完成标准。先看现有工作，保留我的改动。
2. 一页以内的界面或交互调整直接交给${roles['dev-front']}。后端、接口和算法交给${roles['dev-coder']}。约定清楚的重复改动和补测试可交给${roles['dev-helper']}。
3. 跨模块的需求由${roles['dev-architect']}先核对项目，写清接口、修改范围、批次和验收方法。新项目或重大架构决策，有条件时另请${roles['dev-plan-review']}独立出稿。两边只拿同版原始需求、约束和只读基线，不互看草稿。汇总取舍，等我定下大方案再开发。
4. ${HANDOFF}`,
    `怎么验收
- ${roles['dev-review']}只拿原始需求、验收标准、基线和完整改动，独立检查差异，复跑可用测试，试一个容易出错的边界条件。界面改动要走一遍关键操作。发现问题交回原执行人修复，第二轮只复验退回项，仍有阻断就交我决定。
- 独立复核和验收都要用未继承上文的新会话，隔离其他人的结论和草稿。做不到就如实标明。不要虚构成员、盲审、测试或运行结果。
- 最后交付成果或准确位置，逐条列出通过、失败和未验证的项目，附实际证据和剩余风险。`,
    `只在获准范围内操作。未经我明确授权，不创建常驻成员、不改全局配置、不花钱、不删除数据、不对外发消息。验收通过且我授权后，才由${roles['dev-coder']}提交、推送或开 PR。合并、上线另等我决定。`,
  ].join('\n\n')
}

function conversationPrompt(squad, members, leadName) {
  const roles = Object.fromEntries(members.map(m => [m.bot, m.name]))
  // 若开发队的编制以后有变，回落到实际的岗位和交接表，不给缺席的角色派活。
  const devRoles = ['dev-lead', 'dev-architect', 'dev-coder', 'dev-review', 'dev-front', 'dev-helper', 'dev-plan-review']
  if (squad.slug === 'dev-team' && members.length === devRoles.length && devRoles.every(id => roles[id])) {
    return development(squad, leadName, roles)
  }

  const who = id => id === 'you' ? '用户' : roles[id]
  const steps = (squad.flow ?? []).filter(step => step.what && who(step.from) && who(step.to))
    .map(step => `${who(step.from)} → ${who(step.to)}：${step.what}`)
  return [
    `你是「${squad.name ?? ''}」的${leadName}，代表全队和我沟通。收到任务直接接单，只追问影响交付的缺口。还没有任务就先问我想做什么，等我回复。`,
    dispatch(),
    ['岗位分工（描述中的“你”指用户）', ...members.map(m => `- ${m.name}${m.optional ? '（可选）' : ''}${m.does ? '：' + m.does : ''}`)].join('\n'),
    steps.length && ['按需要交接，跳过与本单无关的步骤。', ...steps].join('\n'),
    HANDOFF,
    '复核用不继承上文的独立会话。做不到就注明自检。',
    squad.slug === 'travel-agency' && '开放时间、预约、票价和交通写明来源与日期，查不到就标待核实。下单、付款、抢预约都由我自己来。',
    squad.slug === 'ugc-video-team' && '先核对产品事实和素材权限，检查分镜和提示词。缺少生成或剪辑能力就交付脚本、逐镜提示词和剪辑清单，不把草案当成片。',
    BOUNDARIES,
  ].filter(Boolean).join('\n\n')
}

// 自建队的岗位原文两种方式共用，只出现一次。访客填写的表格不参与生成。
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
  const conversation = [
    `你负责统筹「${data.name}」，按下面的岗位说明交接。已有任务和资料就直接从对应岗位开始。若还没有，${intake ? '先给我空白的「' + intake.title + '」，等我提供可公开的资料' : '先问我想做什么'}。`,
    dispatch(), HANDOFF, BOUNDARIES,
    '【岗位说明】以下分工也用于常驻建队。只用我允许公开的事实，缺少的内容留空。',
    ...roles,
  ].join('\n\n')
  const setup = [
    `请在我的 Grok Bot 里创建「${data.name}」。请实际调用创建 Bot 的功能（CreateAgent 或当前可用的等效工具），逐个建立以上${count(members.length)}个独立 Bot，不要只列方案，也不要由你扮演全队。`,
    '先查已有成员。遇到同名或无法确认身份的 Bot，保留原配置并问我是否复用。中途失败先检查创建结果，只补缺少的岗位，不能重复建。没有创建工具就明确说明，给我未完成的岗位和可粘贴的描述，不能假报成功。',
    '用每项第一行的名字（去掉序号）命名。将「建好后先待命，等用户或队友派活再动手」、该项职责和以下协作约定写进对应 Bot 的长期描述，不能只留在这次对话里。全程中文，只用我允许公开的事实，只在本队内交接，逐次带上我选定的目标和已核实的资料。不能直接交接时，写明接收人并给我一段可直接转交的完整消息。不得自行发布、付费、登录外部账号或开启提醒。',
    `建好后，若支持建群，把这${count(members.length)}位加入新群「${data.name}」，已有同名群先问我，不要加入其他人。不能建群就告诉我如何找到成员。逐个核对名字和描述，列出已创建、已复用、待处理及原因，标明未核实的部分。描述未完整保存时，给我缺失的原文和补充方法。${start}「${members[0].name}」。`,
  ].join('\n\n')
  return combine(data.name, 'Grok Bot', conversation, setup)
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
  const setup = [
    '只执行你所在平台的步骤。先检查已有的 Bot、频道或群和可用模型。遇到同名的 Bot、频道或群，先问我如何处理，保留原有配置。示例模型不可用时，从我已有的模型里选适合该岗位的，告诉我实际用了哪个。不要替我购买服务。',
    '',
    `以下是完整编制。先按所在平台确定要建的成员，再逐个创建、读取技能全文并核对安装结果。每行是岗位、示例模型、公开技能名和技能全文地址。`,
    '',
    ...rows,
    '',
    `在 OpenBot 里：新建以上${count(members.length)}个 Bot 并安装各自的技能。建一个叫「${name}」的频道，把这${count(members.length)}个 Bot 都加入，设${leadName}为负责人。`,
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
    '最后请每位成员在频道或群里用一句话说明自己负责什么，再告诉我频道或群名、成员、实际模型和各技能的安装结果。缺少操作或授权就说明已完成和待处理的部分。重试时先核对已有结果，只补缺少的岗位，不要重复创建。',
  ].join('\n')
  return combine(name, 'OpenBot 或 Grok Bot', conversationPrompt(squad ?? {}, members, leadName), setup)
}
