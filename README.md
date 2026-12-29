# AI 评测研习社 · 从 0 学 Evals

多邻国式的 AI 评测（Evals）自学应用：把《Evals for AI Engineers》与一批经典文章拆成 **13 个单元、74 节课时**的中文知识卡与自测题，配错题本、间隔重复和单元知识脑图。

纯静态页面：无框架、无构建、无后端、无第三方 CDN，双击 `index.html` 就能学。

在线地址：<https://jingyi22.github.io/ai-evals-learning/>

## 怎么用

- **直接打开**：双击 `index.html`（`file://` 下全部功能可用，只是无法启用离线缓存与"安装为应用"）。
- **起一个静态服务器**（想用 PWA 离线时）：`npx serve .` 或 `python -m http.server 8000`，再访问 `http://localhost:8000`。
- **进度**保存在本机浏览器的 localStorage 里。换电脑或清缓存前，先到「我的 → 导出进度」备份；导入时会先做结构校验，格式不对的文件会被拒绝，不影响现有进度。

## 内容规模

| # | 单元 | 主要来源 | 课时 | 知识卡 | 题目 | 术语 |
|---|---|---|---|---|---|---|
| 1 | 评测是什么 | Ch.1 · Anthropic | 4 | 12 | 24 | 10 |
| 2 | Agent 的构件与两种评测 | Ch.2 | 5 | 19 | 28 | 17 |
| 3 | 错误分析 | Ch.3 · Field Guide | 5 | 27 | 23 | 15 |
| 4 | 协作评测与一致性 | Ch.4 | 6 | 26 | 28 | 15 |
| 5 | 自动评分器 | Ch.5 · LLM-as-a-Judge | 6 | 31 | 27 | 19 |
| 6 | 多轮对话 | Ch.6 | 5 | 21 | 24 | 15 |
| 7 | RAG 评测 | Ch.7 | 6 | 25 | 27 | 19 |
| 8 | 工具与复杂 Agent | Ch.8 · Anthropic | 6 | 28 | 28 | 21 |
| 9 | CI/CD 与持续评测 | Ch.9 | 6 | 29 | 29 | 21 |
| 10 | 人审界面 | Ch.10 | 6 | 27 | 30 | 18 |
| 11 | 轨迹数据分析 | Ch.11 | 6 | 22 | 29 | 17 |
| 12 | 改进 Agent：准确率与成本 | Ch.12 | 6 | 36 | 34 | 26 |
| 13 | FAQ 精华与能力边界 | Hamel 评测 FAQ · METR | 7 | 44 | 38 | 29 |
| | **合计** | | **74** | **347** | **369** | **242** |

每个单元卡片底部附有该单元原始资料的链接。

## 功能

- **学习路径**：单元 → 课时 → 知识卡 + 自测题，每单元末尾有单元测验；中途退出会记住位置，下次顶部出现"继续学习"。
- **五种题型**：单选、判断、填空、配对、排序，选项与词库每次随机打乱；每题都带解析。
- **后退回看**：课时里随时点「← 上一步」重温走过的知识卡或题目（只读，不重复计分），可以连续后退，点「继续学习」回到原来的位置。
- **单元总结 + 知识脑图**：学完一个单元自动弹出总结（要点 + 术语 + 整单元知识脑图），脑图可切换"只看课时 / 展开全部"，点节点直接跳到对应知识卡；单元头部也可随时手动打开。
- **错题本与间隔重复**：答错的题在第 1 / 3 / 7 天回到复习队列，连对 3 次才移出；知识卡按 10 分钟 / 1 / 3 / 7 / 21 天循环。
- **错题集**：答错的题自动进来并记住当时选错的答案，随时翻看解析、逐题重做、移出或清空；和按间隔移出的错题本互不影响。
- **综合测验**：优先抽最久没做过的题。
- **全文检索**：一次搜遍术语、知识卡与题目，可收藏。
- **跨设备同步**：手机和电脑各填一次同一个 GitHub token，进度自动存到你账号下的私有 Gist，学完自动上传、打开自动拉取，两边都学过会逐条合并（详见下文）。
- **笔记、朗读、Anki 导出**：知识卡可写笔记；术语可朗读；术语与收藏的卡片可导出为 Anki 可导入的 TSV。
- **无障碍**：全键盘操作、读屏播报、尊重"减少动效"设置。
- **PWA**：可安装到桌面/手机，Service Worker 缓存全部资源，断网可学。
- **红心机制默认关闭**：答错不再扣心；想加压可在「我的 → 设置」里重新打开。锁定的单元可以"直接进入"。

## 目录结构

```
index.html            入口，按顺序加载 js 与 data
css/app.css           全部样式
js/core.js            状态、进度、间隔重复、导入导出
js/sync.js            跨设备同步：GitHub Gist 读写与逐条合并
js/mindmap.js         单元知识脑图（HTML 节点 + SVG 连线）
js/player.js          课时播放器（知识卡与五种题型）
js/views.js           四个标签页：学习 / 复习 / 检索 / 我的
js/pwa.js             Service Worker 注册
data/u01.js … u13.js  课程内容，每单元一个文件
manifest.webmanifest、sw.js、icon*.{svg,png}   PWA 与图标
tools/check.js        内容与结构校验
tools/test-sync.js    同步模块单测（合并规则 + Gist 读写流程）
tools/smoke.js        浏览器内冒烟测试（需先打开本地页面）
tools/make-icons.js   生成 PNG 图标
```

## 跨设备同步

学习记录默认只存在当前浏览器的 localStorage 里，换设备或换浏览器就看不到。要跨设备同步：

1. 在 GitHub 创建一个**经典** personal access token，只勾选 `gist` 权限（<https://github.com/settings/tokens/new?scopes=gist>）。
2. 在每台设备上打开「我的 → 跨设备同步」，粘贴同一个 token，点「连接」。

之后每次同步都是「拉取 → 逐条合并 → 回写」：本机改动约 8 秒后自动上传，回到页面时自动拉取。合并规则：

- **课时**：做过就算做过，分数与次数取大。
- **题目与闪卡**：以最近一次作答／看得最多的一侧为准。
- **收藏、成就、已放行的单元**：取并集。
- **错题集**：取并集；同一题次数取大、时间取新。
- **笔记**：同一条在两边都改过时，保留最近活动那一侧。
- **XP 与统计**：取大；连对天数、红心、每日目标跟最近活动的一侧。
- **设置**（音效、是否自动下一题等）：每台设备各自保留。

token 只保存在这台设备的浏览器里，只发给 `api.github.com`；它不在导出的进度文件里。清空全部进度时会连云端一起清空（会先确认）。断开连接不会删除云端那份，需要时到 GitHub 的 Gist 页面手动删除。

## 校验

```bash
node tools/check.js       # 内容与结构
node tools/test-sync.js   # 同步模块（合并规则 + Gist 读写流程，用假服务器）
```

`check.js` 会在沙箱里加载全部内容并检查：单元与课时 id 唯一、题型合法、每题都有题干与解析、选项与答案下标有效、填空题含空位、配对与排序结构正确、测验课不含知识卡、学习课至少 1 张卡且至少 3 道题、每单元有总结与至少 3 条要点。有问题时会逐条打印并以非零状态退出。

改完 `data/uXX.js` 后跑一遍即可；同样的检查也在 GitHub Actions（`.github/workflows/check.yml`）里对每次 push 与 PR 自动执行。

> 注意：改动任何被缓存的文件后，把 `sw.js` 里的 `VERSION` 加 1，否则老用户会一直看到旧版本。

## 内容来源

内容是**中文原创摘要与自编练习题**，不是原文转载；具体数字与结论以原书、原文为准。

- Shreya Shankar & Hamel Husain · *Evals for AI Engineers*（O'Reilly）—— <https://learning.oreilly.com/library/view/evals-for-ai/9798341660717/>
- Anthropic · Demystifying Evals for AI Agents
- Hamel Husain · A Field Guide to Rapidly Improving AI Products / Your AI Product Needs Evals / Using LLM-as-a-Judge For Evaluation / AI Evals: Everything You Need to Know
- Shankar et al. · Who Validates the Validators?（arXiv:2404.12272）、Steering Semantic Data Processing With DocWrangler（arXiv:2504.14764）
- Zheng et al. · Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena（arXiv:2306.05685）
- Laban et al. · LLMs Get Lost In Multi-Turn Conversation（arXiv:2505.06120）
- Liu et al. · Lost in the Middle（arXiv:2307.03172）；Cormack et al. · Reciprocal Rank Fusion
- Yao et al. · τ-bench（arXiv:2406.12045）
- Chen et al. · How is ChatGPT Behavior Changing over Time?（arXiv:2307.09009）、FrugalGPT（arXiv:2305.05176）
- Khattab et al. · DSPy（arXiv:2310.03714）；Ong et al. · RouteLLM（arXiv:2406.18665）
- METR · Task-Completion Time Horizons of Frontier AI Models（含 1.1 与后续更新）
- Nielsen Norman Group · 10 Usability Heuristics

## 许可

本仓库暂未附许可证，默认保留所有权利。需要开源许可时自行添加 `LICENSE`。
