# AI 接手 Eric Studio

先读 README，确认用户要改的是看板行为、视觉样式还是可选的 Mac 工具。在仓库根目录运行命令。沿用现有中文界面和无构建前端。给使用者说明改了什么、怎样验证及仍未测试的环境。

## 从哪里改

| 目标 | 入口 | 同步检查 |
| --- | --- | --- |
| 待办与日程 | board.py 的 Entry、static/js/board.js | 到期任务共用同一条记录。按本地日期分组，检查跨午夜刷新 |
| 项目详情 | board.py 的 Project、Record，static/js/projects.js | 列表计数、详情和独立窗口更新。文件只存引用 |
| 卡片布局 | static/js/organize.js、static/css/board.css | 新卡片要同时注册到 board.js 和 organize.js，保持旧卡片键稳定 |
| 导航与视觉 | static/index.html、static/js/core.js、static/css/glass.css | 主题和壁纸由浏览器管理。预览取消后恢复原值 |
| 新接口 | app.py、guard.py | 调用 local，写操作复用 board.check_write，保留同源限制 |
| Mac 工具 | metrics.py、process_manager.py、desktop_video.py、DesktopVideo.swift | 保持可选加载，进程操作要复核身份，不可只凭 PID |

## 读写约定

- GET /api/eric/board 返回条目数组。创建时向同一路径 POST JSON，例如 `{"kind":"task","title":"整理示例","group":"日常"}`。写完重新读取，取得服务端生成的 id 与 rev。
- 编辑和移入回收站须携带当前完整条目。移除用查询参数 remove=true。恢复时从 /api/eric/recycle 获取 id 和 rev，再 POST 空 JSON 到 /api/eric/recycle/{id}/restore?rev={rev}。
- 布局 /api/eric/layout 和项目详情 /api/eric/projects/{id} 独立维护版本。遇到 409 先重新读取并提示用户选择，避免覆盖另一个窗口的修改。
- 新字段提供兼容旧 JSON 的默认值。数据库迁移先用临时副本验证。用户输入插入 HTML 前用 PS.esc，外部网址只允许 HTTP(S)。

## 验收步骤

按 README 安装依赖，再用临时目录启动。若 8793 已占用，先确认现有进程用途，勿结束用户的服务。

```sh
python -m unittest discover -v
ERIC_DATA_DIR="$(mktemp -d)" python app.py
```

1. 用合成内容创建带日期的任务，编辑、勾选、删除、恢复并刷新。检查两个窗口提交旧版本时返回 409。
2. 在 390px 和 1280px 检查卡片拖动、隐藏恢复、项目详情、深浅色和背景取消。无 Mac 开关时应能正常使用核心页面。
3. 测试进程管理只使用测试创建的子进程。播放动态桌面前先得到使用者同意，它会改变真实桌面。
4. 提交前检查 git diff --cached。只加入源码、文档和合成样例。不要上传个人路径、真实任务、截图、视频、数据库、密钥、依赖目录或构建产物。

## 建议优先做的扩展

先加按项目和日期筛选，再做可预览冲突的 JSON 导入导出。若接入其他 AI，优先提供用户主动触发的单条任务摘要，展示将发出的字段并由用户决定是否发送。默认保持离线。
