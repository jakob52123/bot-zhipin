import { botFace, ownFace, type BotFace, type FaceSpec } from './face'
import { wearsShades } from './wear'

// 与默认头像共用确定性种子，舞台和 Hero 的颜色不会在 hydration 时变化。
export function avatarSeed(slug: string) {
  let value = 0x811c9dc5
  for (let i = 0; i < slug.length; i++) value = Math.imul(value ^ slug.charCodeAt(i), 0x01000193)
  return value >>> 0
}
export function avatarColor(slug: string) {
  return botFace(slug).color
}

/** 画一只 Bot 要的东西。face 是岗位自己配的脸（squad.yaml），没写就按 slug 取官方脸或种子脸；wear 是它戴的东西。 */
export interface AvatarBot { slug: string; avatar?: string | null; wear?: string | null; face?: FaceSpec | null }
export const faceOf = (bot: AvatarBot): BotFace => bot.face ? ownFace(bot.slug, bot.face) : botFace(bot.slug)
/** 用自定义头像图片还是画脸：图片上追不到眼睛，写了戴墨镜的一律画脸。 */
export const usesImage = (bot: AvatarBot) => !!bot.avatar && !wearsShades(bot)
/** 这只 Bot 的颜色：砖底的光、名牌、硬投影都用它；自定义头像没有 Bot 色，用中性灰。 */
export const portraitColor = (bot: AvatarBot) => usesImage(bot) ? '#8a8a93' : faceOf(bot).color

export interface PortraitMember { bot: string; name: string; nameZh?: string | null; avatar: string | null; wear?: string | null; face?: FaceSpec | null; custom?: boolean }
/**
 * 小队成员 → 头像要的字段。岗位不在货架上：slug 前面带上队名，不会撞上货架上同名的 Bot（也不会用到人家的官方脸、台词记录）。
 */
export const memberPortrait = (member: PortraitMember, squad: string) => ({
  slug: member.custom ? `${squad}/${member.bot}` : member.bot,
  name: member.name, nameZh: member.nameZh, avatar: member.avatar, wear: member.wear, face: member.face,
})
