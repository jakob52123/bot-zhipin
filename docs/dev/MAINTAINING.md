# 维护者手册：审核投稿

## 投稿从哪来

| 来源 | 样子 | 说明 |
|---|---|---|
| 网站投稿（默认） | PR 作者是 `bot-zhipin-submit[bot]`，分支 `submission/web-<数字id>-<slug>`，标题「新增 Bot：…」或「更新 Bot：…」；提交作者是投稿人本人；已开启自动合并 | 投稿人在 `/submit` 登录后提交，`functions/api/submit/` 建 PR。CI 自动运行，不用点批准运行 |
| Issue 表单（备用） | Issue 带 `投稿` 标签，几十秒后 Issue 下出现自动回复；通过的会开一个 `submission/issue-<号>` 分支的 PR，作者是 github-actions | `.github/workflows/submission.yml`。网站投稿关闭或投稿人打不开投稿页时用 |
| 自己 fork 提 PR | 普通 PR，只改 `bots/<slug>/`，或只改 `squads/<slug>/squad.yaml`（投稿小队） | 外部贡献者改了这两处以外的文件（包括 `curation/`），CI 的范围检查会直接失败 |

fork PR 只要改了 `bots/<slug>/`、`squads/<slug>/squad.yaml` 以外的任何文件（特别是 `.github/`、`scripts/`），不论 CI 结果如何，一律不合并：`pull_request` 跑的是 PR 自己那份 CI 和检查脚本，可以被一起改掉。

## 审核一个网站投稿 PR

1. 打开 PR，等 `validate-and-build` 通过（网站投稿的 PR 会自动跑，不需要点批准运行）。校验会对疑似手机号、邮箱、身份证号打提醒，看到提醒要点开对应文件核对。
2. **标题以「⚠ 更新已上架 Bot」开头的要多看一眼**：这个 Bot 之前没有绑定作者的数字 ID，系统只按 GitHub 用户名核对，要确认提交的人确实是原作者（对照原 PR、他的 GitHub 个人页）。
3. 人工核对机器判断不了的：
   - DESIGN.md 是不是真实情况（没有编造效果数据）；
   - 「实际效果」里摘的原文像不像这个 Bot 的真实输出，有没有露出密钥、内部信息、隐私（投稿不再带截图，DECISIONS 第 43 条）；
   - `permissions` 是否如实（对照 ROLE.md 和 SKILL.md 看它会做什么）；
   - `templateUrl` 在**无痕窗口**里能打开；
   - 有没有借投稿夹带推广、引流内容；
   - 名字（`name`）不是中文的，看有没有给中文叫法（`nameZh`）、起得像不像岗位名、会不会和货架上别的 Bot 混。没给不算错（它是可选的），页面会直接显示原名；想让它在货架上好认，请投稿人补一个，或者合并后由维护者补。外部收录的英文名 Bot，收录时一并起好。
4. 没问题就点 **Approve**。检查通过后会**自动合并**（变基合并：主分支上只留投稿人自己的提交，不产生 App 署名的合并提交），不用再点 Merge。约 1 分钟后网站更新，`上线通知` 工作流会在 PR 里评论「已上线」并 @ 投稿人，然后删掉投稿分支。
5. 合并新 Bot 后，在仓库根运行 `node scripts/sync-faces.mjs`，检查每个 Bot 的颜色、形状和警告，再运行 `node scripts/sync-faces.mjs --check` 做**离线校验**；确认后把 `site/.vitepress/data/faces.json` 的改动提交上去。抓取失败保留旧条目，没有旧数据则继续 seed 回退，不能把警告当成功。构建不联网，不把抓取加进 build。
6. 有问题就在 PR 里留言（不要点 Approve）。投稿人把意见发给他的 AI，改好后用新链接再提交一次，会更新同一个 PR；推送新提交会让之前的批准自动作废，需要重新看过再批准。

## 审核 Issue 表单投稿的 PR（备用链路）

1. 页面提示有工作流**等待批准**时，先点 **Approve and run workflows**，等 `validate-and-build` 通过（自动投稿另外派发的那次 CI 不能代替 PR 上这次）。
2. 人工核对同上。
3. **Approve**，再 **Merge**（普通合并，保留投稿人的提交）。上线后同样会收到「已上线」评论。

注意：维护者自己提的 PR（比如改网站代码）作者是你本人，GitHub 不允许自己批准自己，只能用管理员身份绕过规则合并。投稿 PR 的作者不是你，走正常的批准流程即可。规则集要求代码所有者（`.github/CODEOWNERS`）批准。

## 审核一个小队 PR

外部投稿走 fork + PR，只收 Grok 模板队，改动限 `squads/<slug>/squad.yaml`。带 `grokSetup` 的原创 Grok 小队和 OpenBot 小队由维护者收录。前者参考 `squads/geo-team/squad.yaml`，逐个核对岗位名称和指令，确认页面、机读详情和搜库技能交出的组队口令一致。

1. 等 `validate-and-build` 通过：机器已经查过格式、成员都在货架上且不重复、`flow` 两头都是成员或 `you`、「带队」恰好一个队长。
2. 人工核对：分工和交接是不是真的跑得通（对照各成员的详情页）；`kickoff`、`setup` 里有没有密钥、内部链接；`origin` 写得对不对（投稿人自己编的写「社区投稿」，照搬原作者成套发布的写「原作者成套」）。
3. `author.github` 不是 PR 作者时，CI 会报错；只有 `origin: 原作者成套` 放行，但会打 ⚠ 警告。警告会作为黄色注释出现在 PR 的 Files changed 和 CI 运行摘要里。看到警告要核对：作者确实是这支队的原设计者。合并后它会出现在该作者的作者主页上，主页昵称也可能被这条的 `author.name` 换掉。
4. 已有小队被修改时，`addedAt` 和 `author.github` 不能变（CI 会拦）。

## 策展（只有维护者能改）

首页主推、推荐排序、专题和编辑点评都在 `curation/shelf.yaml`，文件里每一段都有注释；规则见 `schema/curation.schema.json`。改完运行 `npm run validate`：

- `featured` 最多 3 个，每项只写 `- bot: <slug>`（主推卡不带点评，决策 79；写了 `note` 校验会报不认识的字段）；`picks` 是「推荐」排序的置顶顺序，写在前面的先出现；`collections` 按写的顺序显示，每个 2 到 12 个 Bot；`editorNotes` 是 slug 对一句话。
- 里面的 slug 必须是货架上的 Bot。写错了，或者那个 Bot 已经下架，校验会报错并指到具体位置（比如 `collections.1.bots.3`）。

## 收录或下架 Prompt / Skill（仅维护者）

1. 查重，打开原始文章、具体文件或 skill 目录，核实作者和许可（单条 / 子目录优先），保留精确出处及许可证原文链接。不要根据仓库首页的许可推断转载权。
2. 在 `prompts/` 或 `skills/` 新建 `<slug>.yaml`，文件名与 `slug` 一致。对照对应 schema 选分类，写中文用途、场景、作者、许可和 `addedAt`。Prompt 不分许可，原文放在 `body`，英文另配本站译文 `bodyZh`；`copyright` 照原页填写（单行 1–200 字），原页没写就填「版权归原作者，原页未声明许可」。摘要和用法用自己的话写。Skill 写原名、确认支持的 agents、自写摘要、按顺序列 1–3 个安装命令（说明放 note）、必要依赖，不收 SKILL.md。
3. 跑 `npm run check`，在列表点进详情核对分类、署名、来源与复制值；有中文译文时，核对主按钮复制译文，展开「英文原文」可单独复制原文；没有正文时仍显示仅摘要。原作者要求下架时删除对应 YAML 后重新校验、构建；列表、静态路径及下架兜底清单一起更新，无需改 Bot 计数。给 AI 用的 `/data/prompts/<slug>.json`、`/data/skills/<slug>.json` 由 `functions/data/*/[slug].ts` 按同一份清单兜底，删了 YAML 就立即 404，不用另外处理；装了 bot-zhipin skill 的人本机索引最多缓存 24 小时，这段时间里搜索结果还可能列出这条，但取详情会是 404。

## 收录一个 OpenBot 的 Bot（仅维护者）

决策 76：网站投稿暂时只收 Grok Bot，OpenBot 的 Bot 由维护者收录。

1. 建 `bots/<slug>/`：`bot.yaml` 写 `platform: OpenBot`，**不写** `templateUrl`、`templateVersion`；照着别人的开源项目做的写 `external: true`，`author` 填项目作者（有 GitHub 就填 `github`，会有作者主页和头像）。
2. 一定要有 `ROLE.md`（「复制安装提示词」让 OpenBot 或 Grok Bot 读它来建 Bot），技能放 `skills/<名字>/SKILL.md`，可以没有。用「对 Agent 说话」的口吻写，提问走提问工具、批准走确认卡。
3. 权限里读写本机文件的用「本机文件」，不要用「云电脑文件」（校验会拦）。
4. 照着开源项目做的，`projectUrl` 写成 `https://github.com/<owner>/<repo>/tree/<审过的提交号>`：每天的上游核对会把它放进「OpenBot 源项目改过」一节，作者改了就复核；复核完把提交号换成新的。
5. Grok Bot 的小队编不进 OpenBot 的 Bot（校验会拦）；OpenBot 的队另有一种写法，见下一节。
6. 安装提示词改动前先问用户（`meta.mjs` 的 `installPrompt`）。这段话 OpenBot 和 Grok Bot 共用（决策 84）：Grok Bot 里这个 Bot 一律在用户自己的电脑上干活，要用户在 设置 → 权限 → 这台电脑里打开「在这里打开文件并运行任务」，`prerequisites` 里写一句。ROLE.md 和技能照本机写，不用为 Grok Bot 另写一份。
7. 上线后最好在 OpenBot 和 Grok Bot 里各照提示词装一遍。

## 收录一支 OpenBot 的小队（仅维护者）

决策 80。OpenBot 的队不引用货架上的 Bot，成员是队内岗位，每个岗位带一份公开技能。目录：

```text
squads/<slug>/squad.yaml
squads/<slug>/skills/<岗位>/SKILL.md     # 一个岗位一份，不多不少
squads/<slug>/media/<文件名>.mp4         # 可选参考片，和 YAML 的 reference 对应
squads/<slug>/media/<文件名>.jpg         # 参考片封面
```

1. `squad.yaml` 写 `platform: OpenBot`。成员写 `role`（队内短名，`flow` 用它），不写 `bot`；必填 `name`、`title`、`does`、`engine`（模型名），可选 `face`（形状和颜色）、`wear: 墨镜`、`quotaCost`、`permissions`、`prerequisites`、`lead`。不写 `kickoff`：构建时按成员和交接关系生成一段通用提示词。当前会话按需分工，常驻建队保留 OpenBot 和 Grok Bot 两种做法（决策 84、91）。文件权限用「本机文件」。
   - `grokComputer`：装进 Grok Bot 时全队在哪台电脑上干活，`本机` 或 `云电脑`，不写是本机。要动用户自己的项目、用本机软件（git、pi 这类）的写本机，用户要打开「在这里打开文件并运行任务」；其余写云电脑。有例行任务又要读队里文件的，优先云电脑：例行任务只在云上跑，读不到用户电脑上的文件。
   - Grok Bot 一个群最多 6 个。超过 6 个岗位时，多出来的要是 `optional: true`，装进 Grok Bot 时从后往前不建（校验会拦不够数的）；技能里找这个岗位的那一步，Grok Bot 里会跳过。
2. 岗位的脸写在这里，**不要**写进 `site/.vitepress/data/faces.json`（那里只放官方脸）。
3. 技能是公开的，逐份读一遍正文：不能有密钥、账号和别名、本机路径、内部链接、Agent 编号、别人的隐私。机器会扫密钥（报错）和疑似隐私（提醒），扫不出的靠人。`SKILL.md` 的 `name` 会出现在组队提示词里，和提示词对得上。
4. 有权公开的参考片才写 `reference: { video, poster, tags, lines }`（决策 81）。`video`、`poster` 只填文件名：小写字母、数字、短横线，分别以 `.mp4`、`.jpg` 结尾；`media/` 只放这两个真实文件（最多 5,000,000 / 512,000 字节）。`lines` 各条写 `at`（秒，0–600 且严格递增）、`en`、`zh`，页面上的秒数向下取整。没写 `reference` 就不要建 `media/`；外部投稿不能加这个字段或改含参考片的小队。
5. `npm run check` 通过后看一遍 `/squads/<slug>`：没有「导入」和模板链接，模型逐行对得上，「复制组队提示词」和第一步是同一段，每个岗位的地址在构建产物的 `squad-skills/` 里都有、和源文件一字不差。参考片发布到 `/squad-media/<slug>/<文件名>`，原字节复制，不转码；在 `wrangler pages dev` 核对 MP4 的 `Range: bytes=0-99` 返回 `206`，并用真浏览器检查播放、点台词跳转。
6. 合并上线后打开每个 `https://bot.jiachengbo.com/squad-skills/<slug>/<岗位>/SKILL.md` 核对全文；有条件的话在 OpenBot 和 Grok Bot 上各照提示词真建一遍，Grok Bot 里核对成员数、每个成员存下的技能和群。
7. 组队提示词的写法（`scripts/lib/squad-prompt.mjs`）改动前先问用户。改后核对开发队的全文样本 `tests/fixtures/dev-team-kickoff.txt`，检查两种方式互斥、离线可用、独立验收不虚报、同名成员不重复建。用 `tests/e2e/dev-team.spec.mjs` 验证两处复制、剪贴板拒绝、搜索回贴和模板队原有入口。
8. 首页球池只给 `dev-team` 留名额（`HeroBallpit.vue` 的 `ROLE_SQUAD`）；一个岗位占一个名额（现在七个，含可选的杂工和方案复核）；这支队改名或下架，这些名额自动还给货架。

货架上的 Bot 也能戴墨镜：`bot.yaml` 写 `wear: 墨镜`。只有写了的那只戴，它走到哪都戴；有自定义头像图片的会改成画脸。别给别人的 Bot 加，先问作者。

## 上游核对

每天北京时间 09:17 核对一次，待复核项集中在带 `upstream-watch` 标签的 issue；本地只读核对用 `npm run upstream`。不会自动下架。

- Bot `changed`：官方市场看 `https://x.ai/bot/marketplace/bots/<slug>` 的公开内容；社区模板在 Grok Bot 里导入新版，读一遍配置（可让 Codex computer use 代劳，只导入，不改已有 Bot，读完删除刚导入的副本）。没问题就提 PR 把 `templateVersion` 改为新版本；有问题按下节下架。带敏感权限的先看。
- Bot `missing`：按 `npm run upstream -- --json` 的 `current` 补上版本。`gone`、`unpublished`：先在无痕窗口打开 `templateUrl` 复核。确认已经打不开、但仓库里还有 `ROLE.md` 可以靠安装提示词装上的，不要先下架：在该 Bot 的 `bot.yaml` 里加上 `templateUnavailable: true`，**不要删** `templateUrl`、作者和说明。页面会收起导入，改显示「模板暂不可用」。确认条目本身也不该再挂着，再按下节下架。
- Bot `restored`：已经标了 `templateUnavailable` 的模板重新公开了。打开模板页，核对照旧的版本和权限；没问题就删掉 `templateUnavailable` 这一行，导入按钮会回来。脚本不会自动改文件。
- Skill `changed`：打开对比页，读落在该 Skill 路径下的改动，复核通过后将 `source.url` 的提交号换为复核过的新 SHA。`gone` 下架；`moved` 核实新地址；`archived` 判断是否仍适合安装；`unparsed` 补成固定提交的 tree 链接。
- `error` 不是上游变动的证据，不改基线，也不据此标 `templateUnavailable`。重跑确认网络、限流和接口格式；任一类至少半数失败也会开 issue。
- 标不可用、恢复可用，都只由维护者改 `bots/<slug>/bot.yaml`。投稿人不能填 `templateUnavailable`；OpenBot 的 Bot 也不能填。

## 下架

提一个 PR 删掉 `bots/<slug>/`，合并后约 1 分钟首页消失；详情页由 `functions/bots/[slug].ts` 兜底，立即返回 404；给 AI 用的 `/data/bots/<slug>.json` 由 `functions/data/bots/[slug].ts` 按同一份清单兜底。

**下架前先搜一下这个 slug 有没有被引用**：`grep -rn "<slug>" squads curation`。被小队或策展引用的 Bot 不能单独删，`npm run validate` 会失败。要在同一个 PR 里一起处理：从 `curation/shelf.yaml` 里删掉它；它所在的小队，要么去掉这个成员（剩下不到 2 个就整支下架），要么把它记到 `missing` 里。

小队下架同理：提 PR 删掉 `squads/<slug>/`，小队页由 `functions/squads/[slug].ts` 兜底返回 404；成员 Bot 不受影响。OpenBot 的队连 `skills/` 一起删，`/data/squads/<slug>.json` 同一份清单兜底；已发布的技能文件随这次部署从静态产物里消失，已经照着装过的人不受影响。

作者的 Bot 和小队全部下架后，`/authors/<登录名>` 由 `functions/authors/[login].ts` 立即返回 404，头像接口也随白名单停掉。删掉 `author.github` 只适用于外部收录的 Bot（`external: true`）和小队；投稿人自己投的 Bot，schema 要求必须有 `author.github`，目前没有不下架作品就撤掉作者主页的办法，遇到这种请求先问维护者。

## 网站投稿的开关与排障

- **临时关掉网站投稿**：在 Cloudflare 后台 Pages → bot-zhipin → 设置 → 变量与密钥，删掉 `OAUTH_CLIENT_SECRET`，重新部署后 `/api/auth/*` 和 `/api/submit*` 返回 503，投稿页自动显示「改用 GitHub Issue 投稿」。恢复时从本机 `~/.config/bot-zhipin/oauth-app.json` 取回原值写回去。
- **限流**（D1 `rate_limits` 表，见 `docs/dev/SUBMIT.md` §3.8）：每人每天最多 10 次提交、60 张截图，全站每小时 20 次提交，同时最多 3 个未合并的投稿 PR。被刷时先看这张表。
- **状态查询**有缓存（D1 `pr_status`），每小时最多真正问 GitHub 600 次；投稿人看到「状态暂时刷新不了」一般过一会儿就好。
- **作者绑定**：D1 `bot_owners` 记录每个 slug 的作者数字 ID，网站首投成功时写入。要把一个 Bot 转给别人，在 D1 Console 改这一行。
- 密钥在 Cloudflare：`GITHUB_APP_PRIVATE_KEY`、`OAUTH_CLIENT_SECRET`、`SESSION_SECRET`；原件在维护者本机 `~/.config/bot-zhipin/`。换 `SESSION_SECRET` 时先把旧值放进 `SESSION_SECRET_PREV`，24 小时后删掉。

## 更新日志

访客页 `/changelog` 的正文只写在 `site/.vitepress/changelog.ts`。按北京时间的发布日期倒序，同一天的改动写在同一条；不要编 Git 标签，也不要写还没上线的记录。版本号由日期生成，例如 `2026-12-28` 对应 `v26.12.28`。页眉只读取最新一条的版本号，记录正文由更新日志页自己加载。类型只用「新功能」「优化」「修复」「新上架」。指向 Bot 或小队时写 `target`；条目下架后页面会去掉链接。改完运行 `npm run check`。

## 搜索和 AI索引

- 首页和两库的搜索标题、描述在 `scripts/lib/share.mjs`。`scripts/lib/structured-data.mjs` 从原有公开摘要生成 JSON-LD；不写猜测的评分、价格、授权等。查构建目录 HTML 的 `<head>`：`application/ld+json` 能解析成 JSON；投稿页检查浏览器控制台，不得用放宽 CSP 来修报错。
- `sitemap.xml` 的详情日期优先用内容里的上架／更新日期，缺少时查源文件最后一次 Git 提交；作者页用旗下已上架作品的最新日期。首页、两库和 `/changelog` 用本次构建时间；没有 Git 历史也没有内容日期时用构建时间兜底。`site/public/` 文件只原样发布，例如 `/squad-skills/<队>/<岗位>/SKILL.md`，不要给它新建 Markdown 页面。`_headers` 用 [Pages 文档](https://developers.cloudflare.com/pages/configuration/headers/) 的绝对主机规则给 `bot-zhipin.pages.dev` 和 `:version.bot-zhipin.pages.dev` 的静态响应加 `X-Robots-Tag: noindex`，正式域不变。
- IndexNow 由 GitHub 的「IndexNow 上线通知」工作流处理：仅本站 `main` 的推送，等正式域 `/api-data/build.json` 指向这一提交，并核对站点根的公开验证文件 `bot-zhipin-indexnow.txt`，再按正式 sitemap 推送。验证文件是 [IndexNow 协议](https://www.indexnow.org/documentation) 的公开信物，不是密钥；路径改动要同步 `scripts/indexnow.mjs`。PR、预览和本地不推。失败只记日志；先查正式部署标记、sitemap 和验证文件是否就绪，下次部署会重试。接收不代表搜索引擎已收录。
- 推送按 `api.indexnow.org` → `www.bing.com/indexnow` → `yandex.com/indexnow` 依次退路，任一家回 200/202 就算已通知；对 403、422、429、5xx 和网络错误，同一家隔 30 秒重试，最多再试 2 次再换下一家。请求显式带 `User-Agent: bot-zhipin-indexnow/1 (+https://bot.jiachengbo.com)`，不靠运行环境的默认 UA。每次 POST 都在运行日志里留下端点、HTTP 状态、响应体前 500 字和这个 UA，所以出现 403 时先去日志看对方给的原因和是哪一家。
- 脚本自己只用 840 秒：部署等待、每次 GET/POST 的单次 25 秒、重试间隔都从同一个截止时间算剩余（请求时限按剩余缩短），给工作流 15 分钟上限留出作业准备和最后警告输出的余量。改这几个数时同时核对 `.github/workflows/indexnow.yml` 的 `timeout-minutes`。
- Google Search Console 和 Bing Webmaster Tools 用 HTML meta 标签验证站点：`google-site-verification`、`msvalidate.01` 两条写在 `site/.vitepress/config.mts` 的全站 `head` 里，每个页面都带。验证通过后也要一直保留，删掉或改值会掉验证；这两个值本来就公开在网页里，不是密钥。

## 分享图

构建日志出现「[分享图] 缺字」时，在维护机上安装 FontTools（`pip install fonttools==4.60.1`），确认 `pyftsubset` 和 `curl` 在 PATH 中，运行 `npm run gen:og-fonts`，重新构建核对，再将更新的字体子集纳入版本管理。只有这个手动命令会下载并校验字体，正常构建不需要 Python、系统中文字体或联网。若原版字体也没有这个字，更新子集不能补出字形，需要另选用字或字体。

改了分享图版式、配色或字体，要把 `scripts/lib/share.mjs` 的 `OG_LAYOUT_VERSION` 加 1，让平台重新抓图。

## 埋点报告

设计和口径见 `TRACKING.md`。

```
npm run report                 # 最近 7 天，和前 7 天比，只读查线上库
npm run report -- --days 30
npm run report -- --local      # 查 dev:full 的本地库
npm run report -- --json
```

- 第一次上线前要先迁移，顺序见 `TRACKING.md` 第 8 节：备份 → 应用 `0005` → 合并 → 线上点几下 → `--days 1` 能看到数字。
- 报错「events 表不存在」：线上还没应用迁移 0005。
- 加事件或字段只改 `functions/_lib/events.ts` 和 `TRACKING.md` 第 3 节，不用迁移。删字段、改字段含义会影响旧数据的报表，改之前先想清楚。
- 清空埋点（比如上线前清掉测试数据）：D1 控制台执行 `DELETE FROM events;`。不影响热度。

## 计数数据

Cloudflare D1 `bot-zhipin` 的 `click_counts` 按 `(slug, kind)` 存累计数，`click_dedupe` 存去重窗口。查开场白和口令的复制点击次数（已去重，不计入热度；`starter` 的 slug 是 Bot，`kickoff` 的是小队）：

```sql
SELECT slug, kind, n FROM click_counts
WHERE kind IN ('starter', 'kickoff')
ORDER BY kind, n DESC, slug;
```

要清零全部计数（比如上线前清掉测试点击），在 Cloudflare 控制台 D1 → bot-zhipin → Console 执行：

```sql
DELETE FROM click_counts;
DELETE FROM click_dedupe;
```
