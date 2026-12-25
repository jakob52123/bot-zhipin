/** 安装提示词写入失败时直接弹手动复制框；短句先尝试旧浏览器的复制方式。 */
export async function writeClipboard(text: string, fallback: 'selection' | 'dialog' = 'selection') {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    if (fallback === 'dialog') return false
    const field = document.createElement('textarea')
    field.value = text
    field.readOnly = true
    field.style.cssText = 'position:fixed;top:0;left:0;opacity:0'
    document.body.append(field)
    try {
      field.select()
      return document.execCommand('copy')
    } catch {
      return false
    } finally {
      field.remove()
    }
  }
}
