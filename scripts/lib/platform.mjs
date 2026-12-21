// Bot 在哪个平台上用（bot.yaml 的 platform，取值只在 schema 里定义，单测核对这里的常量还在枚举里）。
// 不写就是 Grok Bot。OpenBot 的 Bot 没有 x.ai 模板链接，装法是复制安装提示词，内容就是仓库里 bots/<slug>/ 的文件。
// 纯函数，不读盘：校验内核（浏览器、Function 也用）、摘要和页面共用。
export const GROK_BOT = 'Grok Bot'
export const OPENBOT = 'OpenBot'

/** 归一成两个取值之一：只有明确写了 OpenBot 才算 OpenBot。 */
export const platformOf = (data) => data?.platform === OPENBOT ? OPENBOT : GROK_BOT

// 两种「文件」权限各归各的平台：Grok Bot 读写云电脑，OpenBot 读写你自己的电脑。
export const CLOUD_FILES = '云电脑文件'
export const LOCAL_FILES = '本机文件'

// Grok Bot 一个群最多 6 个 Bot：Grok 小队的成员上限，也是 OpenBot 小队装进 Grok Bot 时最多建几个。
export const GROK_GROUP_MAX = 6

// OpenBot 小队装进 Grok Bot 时全队在哪台电脑上干活（squad.yaml 的 grokComputer，决策 84）。
// 本机是用户自己的电脑，要在 Grok Bot 的设置 → 权限 → 这台电脑里打开「在这里打开文件并运行任务」；云电脑是 Grok Bot 自己的那台。不写就是本机。
export const GROK_LOCAL = '本机'
export const GROK_CLOUD = '云电脑'
export const grokComputerOf = (data) => data?.grokComputer === GROK_CLOUD ? GROK_CLOUD : GROK_LOCAL

// Grok Bot 设置页里那一行：中文界面原文在前（1.11.3 的中文语言包，设置 → 权限 → 这台电脑），英文名放括号里，两种界面的用户都找得到。
// 官方文档叫它 Execution on this computer（中文「在这台电脑上执行」），设置页上显示的是下面这句。
export const GROK_LOCAL_SETTING = '设置 → 权限 → 这台电脑里的「在这里打开文件并运行任务」（英文界面叫 Open files and run tasks here）'
