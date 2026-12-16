export interface GrokSetup {
  intake?: { title: string; fields: { label: string; hint?: string; example: string }[] }
  tracker?: { title: string; columns: string[]; rows: number }
}

// 组队与开工分开复制。示例只作输入提示，空白项不能冒充客户事实。
export function intakeMessage(intake: NonNullable<GrokSetup['intake']>, values: string[], tryout?: string | null) {
  const body = intake.fields.map(({ label }, i) => `${label}：${values[i]?.trim() || '【待补】'}`)
  return [tryout, intake.title, ...body].filter(Boolean).join('\n')
}

// 每个输入只占一个单元格。用纯文本粘到表格时，开头的等号等字符也按文字保留。
function cell(text: string) {
  const plain = text.trim().replace(/[\t\r\n]+/g, ' ')
  return /^[=+\-@]/.test(plain) ? `'${plain}` : plain
}

export function trackerTsv(columns: string[], values: string[][]) {
  return [columns, ...values].map(row => row.map(cell).join('\t')).join('\n')
}
