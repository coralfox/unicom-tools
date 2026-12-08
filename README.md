# unicom-tools

在联通工作时积攒的一些东西：针对联通网校 / 在线考试平台 / 客服系统的浏览器脚本（Tampermonkey / 脚本猫 用户脚本），以及配套的图文教程、离线安装包。

每个子目录是一个独立小项目，各自带脚本、教程和本地安装资源。**主仓库在 GitHub，Gitee 是面向国内网络的镜像**（脚本头部的更新地址一律写 Gitee，`raw.githubusercontent.com` 在国内不可达）。

## 目录结构

| 子项目 | 用途 | 当前版本 | 在线发布 |
| --- | --- | --- | --- |
| [联通网上学院](./联通网上学院/) | 联通网上学院「主题专栏」自动刷课，支持倍速时长提交 | 开发版 3.9 / 稳定版 2.48 | Gitee / 脚本猫 / Greasy Fork / GitHub |
| [考试答题助手](./考试答题助手/) | 在线考试页解除防作弊限制 + AI 一键答题 | 5.11 | 加密分发（问答解锁） |
| [智慧法治平台](./智慧法治平台/) | 联通智慧法治平台自动阅读刷积分，面板可配目标分与间隔 | 2026-12-08.3 | Gitee / Greasy Fork / GitHub |
| 水滴取数增强（开发中） | 水滴数据库终端增强：三栏浏览、七类对象速查、SQL 工作台、表格采集 | 2.6.38 | 🚧 仅本地，未入库 |
| CDAS取数增强（开发中） | CDAS 数据库终端增强：SQL 工作台、多结果集、结果分页、state 取数 | 2.0.91 | 🚧 仅本地，未入库 |
| 自助取数平台优化助手（开发中） | 自助取数平台新界面、自动翻译与词条管理、人员检索与批量授权 | 8.29.1 | 🚧 仅本地，未入库 |
| [客服自动转单](./客服自动转单/)（作废） | 客服热线系统自动登录、多账号轮询、验证码本地识别 | 2.3 | ❌ 仅仓库源码 |
| [通通惠答](./通通惠答/)（作废） | 通通惠答对话循环自动化，含配置面板与保活 | 4.6 | ❌ 仅仓库源码 |

> `联通网上学院/` 与 `考试答题助手/` 在本机是指向工作目录的软链接（分别指向 `E:\云\工作JS\Projects\联通网上学院` 和 `E:\云\工作JS\Projects\联通考试助手`）。仓库实际跟踪的是链接背后那些实体文件的内容，克隆下来是普通目录，不影响使用。

## 安装渠道

站点部署在 Cloudflare Pages（域名待定），页面上**只给在线安装入口**，不提供「下载到本地再导入」——仓库里的文件不是分发介质。

渠道优先级固定为 **Gitee → 脚本猫 → Greasy Fork → GitHub（备选）**，每个脚本只列它真有的渠道：

| 优先级 | 渠道 | 联通网上学院 | 智慧法治平台 |
| --- | --- | --- | --- |
| 1 | Gitee 直链 | [v3.9](https://gitee.com/coralfox/unicom-tools/raw/main/联通网上学院/unicom-course.user.js) | [2026-12-08.3](https://gitee.com/coralfox/unicom-tools/raw/main/智慧法治平台/联通内网-智慧法治平台.user.js) |
| 2 | 脚本猫 | [8899](https://scriptcat.org/zh-CN/script-show-page/8899)（上游稳定版） | — |
| 3 | Greasy Fork | [475725](https://greasyfork.org/scripts/475725)（上游稳定版） | [532019](https://greasyfork.org/scripts/532019) |
| 4 | GitHub（备选） | [raw](https://raw.githubusercontent.com/coralfox/unicom-tools/main/联通网上学院/unicom-course.user.js) | [raw](https://raw.githubusercontent.com/coralfox/unicom-tools/main/智慧法治平台/联通内网-智慧法治平台.user.js) |

补充：

- **订阅**：网上学院的 [unicom-course.user.sub.js](https://gitee.com/coralfox/unicom-tools/raw/main/联通网上学院/unicom-course.user.sub.js) 装一次就跟着 Gitee 更新，优先级等同 Gitee 渠道。
- **Gitee raw 会 302 到 `raw.giteeusercontent.com`**，内容缓存约 60 秒，改完不会立刻生效；GitHub raw 在国内经常拉不动，所以排最后当备选。
- **Gitee raw 有防盗链**：在 GitHub / Gitee 网页里直接点 raw 链接，会带着来源域名过去，被拦成 `{"code":"40310014","msg":"invalid Referer header"}`。复制链接新开标签页就行；导航页已经设了 `<meta name="referrer" content="no-referrer">`，从那儿点不会触发。
- **脚本猫 8899 / Greasy Fork 475725 是上游版本**（ZouYs 那条线，稳定版 2.48），不是本仓库的 3.9 开发版；要 3.9 只能走 Gitee 或 GitHub。
- **图文教程**：仓库里 `联通网上学院挂课(插件脚本).html` 会被一起部署，页面上直接可看；另有一份蓝奏云副本 <https://coralfox.lanzouo.com/b0uktcq7a> 密码 `1234`。

- **开发中的三个只在本机留档**：水滴、CDAS、自助取数都是内网系统用的，**没有进这个仓库**（`.gitignore` 忽略了它们），导航页只标注「开发中」，按钮是禁用的占位。`自助取数平台优化助手` 本地版本是 8.29.1，而它头部原来挂的 Greasy Fork 496525 停在 **4.0**——从那儿装会装到很老的版本，所以这个项目在页面上也不给 Greasy Fork 入口（那一行 `@updateURL` 已从本地副本删除）。

**考试助手没有在线安装地址**：它没进仓库（`.gitignore` 忽略 `考试答题助手/`），旧的两条 `raw/main/考试答题助手/…` 已 404，脚本头部也刻意不带 `@updateURL`。所以它走加密分发，见 [加密分发](./docs/加密分发方案.md)。

## 联通网上学院

脚本名「联通网上学院-刷课程，可倍速」，作者 ZouYs / coralfox / CountZero，上游地址 <https://greasyfork.org/scripts/475725>。
适用站点 `campus.chinaunicom.cn` 的「主题专栏」内页与课程播放页。

- 不模拟点击，直接调用站内接口拉课程、提交学习时长，不需要真的把视频播完
- 自动识别网站分页条高亮页码，翻页自动跟随；「全部学习」可一次性刷完整个专栏
- 三种刷课模式：非并发（最稳）/ 并发（一批 5 章节）/ 激进（最快）
- 面板支持完整、迷你、隐藏三种形态，位置记忆，运行日志保留最近 5 条

主要文件：

| 文件 | 说明 |
| --- | --- |
| `unicom-course.user.js` | 当前开发版脚本（v3.9），也是 Gitee 直链指向的文件 |
| `unicom-course.user.sub.js` | 订阅文件（v1.0.1），装它即可自动跟随上面的直链更新 |
| `联通网上学院-刷课程，可倍速(开发版).txt` | 分发用文本副本，与开发版同版本（v3.9） |
| `联通网上学院-刷课程，可倍速(稳定版).txt` | 稳定版脚本（v2.48），保守可用 |
| `联通网上学院挂课(插件脚本).html` | 完整图文教程（分发版，可直接发人 / 离线看） |
| `网上学院自动刷课.rar` | 打包好的分发压缩包 |
| `历史版本/` | v3.7、v3.8、v2.44 旧快照，留档备查 |
| `01.tampermonkey_stable(高版本).crx` / `02.tampermonkey_legacy(低版本).crx` / `scriptcat-v1.5.2-chrome.crx` | 离线安装用的扩展包 |

使用前必看：脚本只能在专栏内页生效，需要已登录，且扩展弹出跨域授权时要选「总是允许」（`@connect app.campus.chinaunicom.cn`）。

> 注意：本脚本统一称为「联通网上学院-刷课程，可倍速」。`历史版本/` 里的旧快照仍保留当时的命名（如 `联通党校刷课-dev_v2.44.js`），它们是同一款脚本的前代实现，无需另建项目。

## 考试答题助手（联通考试助手）

脚本名「联通考试助手 - 防作弊拦截+自动答题」，作者 Coralfox，适用站点 `campus.chinaunicom.cn/training/pc/*`，考试列表页和试卷页都生效。

- 解除防作弊限制：切窗口不再提示离开考试、不强制全屏、不屏蔽右键和复制
- AI 一键答题：内置爱思 Agnes / DeepSeek / 通义千问 / 智谱 GLM / Kimi 等接口预设，答案标注在题目旁，可选自动点选
- 支持上传本地题库 / 讲义（`.txt .md .csv .json .tsv .log`）作为参考，提高答对率
- 手动粘贴答案批量填写；一键抓取全部题目（自动翻页）

> 脚本本身不带 AI，需要自备 API Key；Key 只存浏览器 `localStorage`，只发送给面板中配置的那一个接口。

主要文件：

| 文件 | 说明 |
| --- | --- |
| `联通考试助手.user.js` | 主脚本（v5.11），拖进油猴即可安装 |
| `联通考试助手使用教程.html` | 图文教程（分发版，含接口申请、答疑附录） |
| `README.md` | 项目说明（功能、支持的接口、常见问题、隐私与免责） |
| `tutorial-assets/` | 教程里用到的配图 |

安装方式：**没有公开安装地址**，走加密分发——导航页点「回答问题获取」，在 [解锁页](./联通考试助手/) 输入答案，本地解开安装包。脚本头部不带 `@updateURL` / `@downloadURL`，装好之后不会自动更新，得回来重新解一次。原理与备选方案见 [加密分发](./docs/加密分发方案.md)。

## 智慧法治平台

脚本名「联通内网 - 智慧法治平台」，作者 easterNday / coralfox，适用站点 `lawplatform.chinaunicom.cn`，上游发布页 <https://greasyfork.org/scripts/532019>（自带 `@updateURL`，从那边装的会自动更新）。

- 直接调站内阅读与积分接口，串行逐篇处理，不模拟点击、不需要把文章真的看完
- 面板可配：目标分（默认 8000）、篇数上限（默认 500）、阅读间隔（默认 0–1 秒）、积分刷新周期（默认 5 分钟）
- 运行态写在 `localStorage`，页面刷新或跳转后能接着跑；面板带日志折叠、「拉取积分」「一键重置」
- 请求体用站点自己的 AES 加密（脚本内置密钥），需要已登录并拿到 `authorization`

主要文件：

| 文件 | 说明 |
| --- | --- |
| `联通内网-智慧法治平台.user.js` | 主脚本，版本号是日期式（当前 `2026-12-08.3`） |

> 文件名带 `.user.js`，扩展才认得出这是可安装的脚本（`.js` 结尾只会显示成一段代码）。从导航页点，或把 raw 链接粘到地址栏新开——别在 GitHub / Gitee 网页里直接点，会被 Gitee 的防盗链拦掉。

## 其它两个脚本（作废）

这两个是内部系统用的工具，已经标为作废，只在源码层面留在仓库里，没有打包、没有发布页，也不建议对外分发。

| 项目 | 说明 |
| --- | --- |
| `客服自动转单/联通客服自动转单助手.js`（v2.3） | 自动登录联通客服热线系统（`http://xx.xkf.unicom.local/cs/*`），支持 Cookie 隔离、湖北分公司自动选择、验证码本地 OCR 识别（tesseract.js）、多账号轮询。依赖 jQuery 3.6 与 tesseract.js 5（走 jsdelivr CDN），需要 `GM_cookie` 等权限，只适合 Tampermonkey。 |
| `通通惠答/通通惠答自动化助手.js`（v4.6） | 定时自动执行通通惠答对话循环（`aiportal.chinaunicom.cn` / `tongtong.chinaunicom.cn`），带配置面板、进度追踪、保活机制。 |

## 通用安装流程

**推荐脚本猫（ScriptCat）**：官网 `https://scriptcat.org` 国内可直接访问，扩展和脚本更新都不需代理。Tampermonkey 也可用，但在国内商店 / 更新时常需代理，故另留离线 `.crx`。

1. 装扩展：脚本猫从官网或应用商店装；Tampermonkey 走 Chrome 商店，连不上就开「开发者模式」把 `.crx` 拖进扩展页（高版本装不上时换低版本，奇安信、老版 360 常见）。
2. 装脚本：网上学院可直接点上面的 Gitee 直链或订阅链接在线安装；考试助手只能把 `.user.js` 拖进扩展的管理面板本地安装；脚本猫也可以「添加新脚本」后粘贴全文。
3. 打开对应站点页面，按各项目教程检查面板是否出现、跨域授权是否放行。
4. 两个扩展**只启用一个**，同时启用会导致脚本注入两次、出现重复面板。

## 生成导航页（site/）

[index.html](./index.html) 和 [README-lite.md](./README-lite.md) 都是生成出来的，别直接手改：

```
node site/gen.js            # 扫描仓库 → 生成 index.html + README-lite.md
node site/gen.js --scan     # 只看扫描结果：版本、在线地址、订阅链接对不对得上
node site/gen.js --serve    # 生成后在 8080 起本地预览
```

Windows 上也可以直接**双击 `site\gen.cmd`**。注意**不要双击 `site\gen.js`**——`.js` 默认关联到 Windows Script Host（JScript），它会拿 Node 语法去解析，第 1 行就报 `无效字符 800A03F6`；那是跑错了程序，不是脚本坏了。

| 文件 | 作用 |
| --- | --- |
| `site/gen.js` | 扫描 + 渲染：读每个脚本头部（`@name` `@version` `@match` `@grant` `@description`）、列文件、算体积和最后修改时间、用 `git ls-files` 判断脚本是否真的在仓库里（决定能不能生成在线直链）、校验订阅文件的 `@scriptUrl` 与在线地址是否一致 |
| `site/site.config.json` | **只写要覆盖的部分**：标题、副标题、主题色、每张卡片的 `title` / `summary` / `badges` / `order` / `hide` / `note`，以及额外的 `sections`（steps / table / notice / html）、页脚。安装按钮不在这里手写：写 `scriptcat: {id}`、`greasyfork: {id}`、`gitee: false`、`github: false` 这类渠道开关，生成器按 `install.order`（Gitee → 脚本猫 → Greasy Fork → GitHub）自动排好 |
| `site/template.html` | 版式与样式，改配色、加区块动这里，不用碰 JS |

新增一个子项目时，只要目录里有带 `==UserScript==` 头的脚本，再跑一次 `node site/gen.js` 就会自动多出一张卡片：Gitee 渠道按 `git ls-files` 判断（没跟踪就没有这个按钮），Greasy Fork 从脚本头部的 `@updateURL` 自动认出脚本 ID，脚本猫要你在配置里给个 show-page id。

> `README-lite.html` 是用 Typora 从 `README-lite.md` 导出的独立版本，不参与生成，需要时自己重新导出。

生成器和配置只在本机：`site/`、`README-lite.md`、`build-release.js` 都已写进 `.gitignore`，不随仓库发布。仓库里只有生成出来的 `index.html` 和这份 README，所以别人克隆下来看到的是成品，改不了卡片——要加项目就回来跑一次生成器。

## 仓库说明

- 每个子目录是一个独立小项目，各自带脚本、教程和本地安装资源。
- 脚本的 `@version` 会随更新变化，上面表格里的版本号与当前文件一致，改动脚本时请同步更新本 README。
- 发布与打包流程见 [发布与更新规范.md](./发布与更新规范.md)；构建脚本 `build-release.js` 只在本机保留，已从仓库移除。
- 静态导航页 [index.html](./index.html) 与精简版 [README-lite.md](./README-lite.md) 由 `site/gen.js` 生成，见上一节。

## 声明

这些工具只为节省无效挂机 / 翻资料的时间，请勿用于恶意刷课或作弊；优质课程和真实考试还是建议认真学习。
