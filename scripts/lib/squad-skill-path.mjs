// 岗位技能的固定公开路径：纯函数，不读盘。摘要从这里引，发布器从 squad-skills.mjs 原样转出。
import { SITE } from '../../site/.vitepress/meta.mjs'

export const SQUAD_SKILLS_PATH = '/squad-skills'
export const squadSkillPath = (squad, role) => `${SQUAD_SKILLS_PATH}/${squad}/${role}/SKILL.md`
export const squadSkillUrl = (squad, role) => `${SITE.url}${squadSkillPath(squad, role)}`
