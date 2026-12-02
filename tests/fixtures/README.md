# 测试用示例数据

`tests/fixtures/bots/` 是三条测试共用的示例 Bot，内容都是虚构的，截图是纯色占位图：

- `demo-prd-reviewer`（分组：产品）：完整的普通 Bot，有头像、一句 pitch、`about`（介绍、能做的事、第一句话、适合谁）、两个技能、定时任务
- `demo-weekly-digest`（分组：内容）：没有头像、pitch 和 `about`，有两张截图，`forkedFrom: demo-prd-reviewer`
- `demo-external`（分组：管家）：外部收录（`external: true`），只有 bot.yaml；有两句 pitch，`about` 里带自带技能和定时任务。三个里只有它的名字是英文（`name: Demo External Helper`，写满 20 个字符）并带中文叫法（`nameZh: 示例·外部收录`），用来测「中文叫法为主、原名跟在后面」

旁边两个目录是配套的小队和策展：

- `tests/fixtures/squads/demo-squad/squad.yaml`：三个示例 Bot 组成的小队，带队队形，所有可选字段都写了
- `tests/fixtures/curation/shelf.yaml`：3 个主推、2 个专题、1 条编辑点评

`tests/fixtures/dev-team/` 是另一支示例小队：OpenBot 的，七个岗位各带一份示例技能，其中杂工和方案复核可选，验收员不戴墨镜。它不在 `squads/` 里，上面几条测试数到的队数不变；只有 `tests/e2e/dev-team.spec.mjs` 用它：把示例数据复制到临时目录，加上这支队，再给两只示例 Bot 戴上墨镜，单独构建一份网站来测。

`tests/fixtures/squad-reference/tiny.webm` 是 20 秒的测试图样，没有声音内容：`tests/e2e/squad-reference.spec.mjs` 用它顶替 H.264 的参考片，因为 Playwright 自带的 Chromium 放不了 H.264。

用法：设置环境变量 `BOTS_DIR=tests/fixtures/bots`，校验器、构建和本地预览就会读这里而不是 `bots/`；
小队和策展会自动跟着取它的兄弟目录（`tests/fixtures/squads`、`tests/fixtures/curation/shelf.yaml`），不用另外设。
要单独指定，用 `SQUADS_DIR`、`CURATION_FILE`。例如 `BOTS_DIR=tests/fixtures/bots npm run dev:full`。

改这里的数据会影响多个测试，改之前 grep 一下谁在用。
