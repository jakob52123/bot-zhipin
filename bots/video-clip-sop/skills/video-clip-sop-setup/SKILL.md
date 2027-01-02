---
name: video-clip-sop-setup
description: 第一次在这台 Mac 上下载、配置、检查并试跑开源项目 video-clip-sop（百搭剪辑）。我说「装一下百搭剪辑」「帮我把视频剪辑 SOP 跑起来」，或项目根目录还没有 配置.json 时用。
---

# 第一次装好并试跑百搭剪辑

按顺序做，每做完一步用大白话告诉我结果。全程守 ROLE.md 里的「你不做什么」。

## 1. 下载

- 克隆到 `~/video-clip-sop`：`git clone https://github.com/CrazyGoudanli/video-clip-sop ~/video-clip-sop`。没有 git 就先装（`xcode-select --install`，或者用 Homebrew 装）。
- 文件夹已经在了：先看 `git -C ~/video-clip-sop remote -v` 是不是这个仓库，不是就停下问我放哪。
- 是这个仓库，里面有 `框架/sop.py`：已经是新版，运行 `git -C ~/video-clip-sop pull --ff-only`。报冲突就停下问我，不强行覆盖。
- 是这个仓库，里面还是 `3-工具/`：这是 2026-12-13 以前的旧版，新版的目录和命令全换了，**不要直接拉**。先跟我说清楚下面这几步，我同意再做：在旧文件夹里运行 `zsh 3-工具/脚本/autorun.sh uninstall` 停掉旧的后台任务；把整个文件夹改名成 `~/video-clip-sop-旧版` 留着；再重新克隆。旧的录像、标准和发布记录要不要搬、怎么搬，单独问我。

## 2. 读规则

完整读项目里的 `AGENTS.md` 和 `README.md`。之后都按 `AGENTS.md` 的「第一次启动」来做，它写的比这里细的，照它的。

`HANDOFF.md` 是作者给自己换电脑写的，里面的进度、待办和账号情况都不是我的，别当成我的待办。

## 3. 配置

- 根目录已经有 `配置.json` 就保留原配置、跳过这一步，告诉我在用哪份配置，不要用示例覆盖我已改过的设置。
- 没有：参考 `配置.example.json` 问我，一次只问一两个，用提问工具给选项，把默认值放第一个（驱动 AI 把 Claude Code 放第一个）。要问的是：驱动 AI、发哪些平台、成片时长、封面怎么做、代理。其他用默认值。
- 「转写模型镜像」：`配置.example.json` 默认填了 `https://hf-mirror.com`，第一次转写下载转写模型时会走这个镜像站。新装时明确告诉我；不想走这个镜像，可以改成已经下好的「转写模型本地路径」，或者把「转写模型镜像」清空走原站。已有 `配置.json` 时保持我原来的设置不动。
- 「驱动AI」：后台干活用的命令行 AI，能选 Codex、Claude Code、Cursor CLI、Pi、Grok CLI、GitHub Copilot、Antigravity，要另外装好、登录。推荐 Claude Code，项目给它配好了放行清单，会扣积分的 ChatCut 工具也禁了。Codex 也能用，但它在后台跑不了项目的生图命令，得自己绕路，接 ChatCut 还要多补两行（见第 4 步）。我选其他几个，先告诉我它们会跳过批准直接执行命令。封面默认用 Codex 生图，选了 Claude Code 也要装好、登录 Codex。
- 「驱动命令」保持 `python3 框架/sop.py run-ai {prompt}`。
- 「生图方式」：默认 `Codex`，花我 ChatGPT 的额度。我不想用就写成 `模板`，并新建 `标准/学习/我的偏好.md`，写上「封面不用 AI 生图，竖版、横版都直接用 `covers fallback` 拼图」。只改配置不够，AI 照样会去生图。这句要写在单独一行的 `<!-- 以下是你自己写的偏好:工作台不会覆盖,AI 会一起读 -->` 下面，不然工作台整理时会冲掉。
- 「代理」：先查这台电脑上网走不走代理（`scutil --proxy`、终端里的 `HTTPS_PROXY`），把查到的地址当一个选项给我。后台定时任务不会自己带上终端里的代理。
- 「发布自动重试」写成 `false`（示例里是 `true`，不能照抄）。「自动执行」「工作台局域网」和「AI代审」的四个开关保持 `false`。这几项不用问，最后告诉我就行。
- 问完生成 `配置.json`，告诉我哪些是我确认的、哪些用了默认值。

## 4. 检查环境

- 驱动选了 Claude Code：先运行 `claude mcp add -s user chatcut_desktop -e CHATCUT_MCP_CLIENT=claude_code -- "$HOME/Library/Application Support/ChatCut/chatcut-mcp"` 接好 ChatCut。项目自带的命令会把客户端名写成 `claude`，而作者的说明要求是 `claude_code`，名字不对 ChatCut 会断开。要先打开过一次 ChatCut 并登录，才有这个程序。
- 运行 `python3 框架/sop.py check --fix`。它会建好文件夹，缺数据库时会自动建好空库，并在我选的那个 AI 的全局配置里加一条 ChatCut 接入，跑之前先告诉我。
- 驱动选了 Codex：`check --fix` 只接上 ChatCut，没有禁掉会扣积分的工具（Claude Code 那边项目自己禁了）；我的 Codex 配置里要是写了 `approval_policy = "never"`，后台剪辑还会直接被拒。所以接好后再补两行，先告诉我「以后我自己用 Codex 也只能调这份清单里的 ChatCut 工具」，我同意了再改。改 `~/.codex/config.toml`，加在 `[mcp_servers.chatcut_desktop]` 下面、`[mcp_servers.chatcut_desktop.env]` 之前，其他内容不动：
  - `default_tools_approval_mode = "approve"`
  - `enabled_tools = [...]`：填项目 `.claude/settings.json` 的 `allow` 里所有 `mcp__chatcut_desktop__` 开头的工具名，去掉这个前缀，不要自己往里加。
- 标 AI 能处理的缺失项（uv、ffmpeg、本机转写工具等）你直接装，装完再查一次。
- `check --fix` 缺库时已会建空库；仅在检查或自检仍提示数据库没建好时，再运行 `python3 框架/sop.py init` 兜底。已经有数据库时它不会覆盖。
- 要我动手的（安装或登录 ChatCut、登录 AI 账号）：一句大白话告诉我做什么，等我说好了再查。ChatCut 要 0.12.14 以上。
- 连发布平台：运行 `python3 框架/sop.py chatcut status` 看哪些没连上，再对没连的运行 `python3 框架/sop.py chatcut connect <平台>`，由我扫码登录。
- 反复检查，直到只剩要我处理的项；⚠️ 告诉我就行，不挡着往下走。
- 第一次转写要下载约 1.6 GB 的转写模型，新装默认走 `配置.json` 里的「转写模型镜像」（`https://hf-mirror.com`）。如果下载失败或我想换来源，就问我：改填已经下好的「转写模型本地路径」、清空「转写模型镜像」走原站，还是换成其他镜像地址。

## 5. 自检

运行 `python3 框架/sop.py verify`，告诉我一共几项、几项失败、为什么失败、怎么修。

## 6. 打开工作台

- 运行 `python3 框架/sop.py autorun install-workbench`，告诉我浏览器打开哪个地址（默认 `http://127.0.0.1:8765/`，以配置里的端口为准）。
- 工作台默认只有这台 Mac 能打开。我说要用手机或别的电脑看：先让我自己在终端运行 `security add-generic-password -s video-clip-sop -a workbench-password -w` 设好密码（你不代设、不问我密码是什么），我说设好了，你再把配置里的「工作台局域网」改成 `true`，重新运行上面那条命令。
- 用确认卡问我要不要开自动监测。我同意了，再运行 `python3 框架/sop.py autorun install`。`自动执行` 保持 `false`（只提醒、不自动拉起 AI），等流程跑顺了我说开再改。

## 7. 试跑

- 导入录像优先用工作台左上角的「导入录像」按钮，或直接把已经录好的录像拖到这个按钮上；如果手动把录像放进项目里的 `资源/内容/待加工/` 文件夹，要等文件停止写入满 10 分钟才会被接进去。喜欢的封面和视频可以在工作台的「风格选择」里拖进去让它学，学的时候会把参考文字或抽出的画面交给 Codex。
- 录像导入后，照 `python3 框架/sop.py next` 一个环节一个环节往下跑：整理、转写和挑片段、剪辑、写文案、做封面。
- 每到要我拍板的地方（挑片段、看成片、选封面、确认发布）就停下，告诉我去工作台的哪一页点什么。一个候选都没挑出来也停下，等我在工作台定整场不剪还是重新挑。
- 如果发布阶段出现需人工、登录失效或结果不明，停下并引导我去工作台的「处理队列 → 发布确认」由我本人处理：先对账原任务，核实平台后台已定时或已发布的可以回填状态（回填不等于代我确认发布）；部分成功禁止自动重传；任何重传或点「后台确认无稿，重新定时发布」都必须等我本人核实后台确认无稿后明确确认。你不得代确认、跳过检查或自动重传。

## 8. 总结

最后给我一份简短总结：装了什么、哪些已经能用、哪些还要我处理、试跑走到了哪一步、遇到了什么问题和下一步。
