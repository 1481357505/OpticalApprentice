# 光学学徒手札

一款二维透镜解谜游戏。学徒始终一样大，镜子改变他能走的路。

**[后续开发请看设计方案与原则](DESIGN_SPEC.md)**　·　[现有编辑器](dist/editor.html)　·　[原型试玩](dist/optical-apprentice-batch1.html)

设计方案与核心物理已更新至 **v3.0**（已完成平台载人与镜缘交接、点击下层主动下落、撤支撑自然下落与下落锁镜、有效门影通关及编辑器地形分类）。当前可玩 **1-1 矮门与断桥**、[**1-2 桥下的门**](dist/optical-apprentice-batch1.html#1-2) 和 **1-3 登台换位**。三关都可在[编辑器](dist/editor.html#1-2)中复制、改动和试玩。

## 打开与编辑

在本机用浏览器打开 `dist/editor.html` 或 `dist/optical-apprentice-batch1.html` 即可离线使用。

1. 选一关，点「复制关卡」。点击模块后点画布，或直接拖入。拖方点改尺寸，`Ctrl+D` 复制对象，`Delete` 删除，`Ctrl+Z` 撤销，`Ctrl+Y` 重做。
2. 按 `P` 试玩，`Esc` 返回编辑。需要对照时点「复测原解」。原解失败只说明这条走法失效。
3. 在前景与后景的同一位置放好路面和层门。学徒从前景出发，终点可以放到后景。试走到门口，站稳后再点门、点换景按钮或按 `E`。
4. 离开前点「另存」。单关 JSON 建议保存在 `D:\OpticalApprentice\data\drafts`，下次用「打开」继续编辑。浏览器若直接下载，请检查保存位置。未另存的修改会在刷新或关闭后丢失。
5. 「导出单关试玩包」生成独立 HTML，方便分享试玩。保留 JSON 供后续编辑。草稿不会自动加入[内置关卡](data/levels.json)。

## 当前操作规则（v3.0）

点路面行走，点同一场景下层平台可走到边缘迈步下落；拖镜框或镜柄移镜。**站在固定地形（岸、长廊）上移镜时人留原地，站上独立平台（浮石、升降台）则随板同点移动**，不再区分进镜先后或点脚绑定。撤去脚下支撑会触发竖直下落，下落期间锁定透镜；若下方无合法落台则自动无损恢复。换轨先收镜再点插座。`Z` 撤销或取消拖动，`R` 重开。关卡默认无解法提示。盲测模式关闭受阻文字和调试层，普通模式可按 `G` 查看调试层。

## 开发与核对

在 `D:\OpticalApprentice` 运行。源文件在 [js/core](js/core/)、[js/client](js/client/) 和 [js/editor](js/editor/)。开发时改源文件，离线包由脚本生成。

| 命令 | 用途 |
|---|---|
| `python -m http.server 8000 --bind 127.0.0.1` | 打开[本地开发页](http://127.0.0.1:8000/)，按 `H` 重读关卡数据 |
| `node tools/build-standalone.js` | 从源文件生成两个离线 HTML |
| `node tools/verify-solutions.js` | 回放内置关卡的解法、反例、恢复与撤销 |
| `node tools/verify-layers.js` | 检查双向换景、镜位、终点和撤销 |
| `node tools/verify-editor.js` | 检查导入、连通范围、镜位与回放 |
| `node tools/verify-v3.js` | 核对 v3.0 主稿全部验收场景与两项原型发现 |
| `python -B tools/verify-geometry.py` | 检查独立几何样例，不读取试玩数据 |

[原型回归基线](docs/玩法规则与测试.md)保留旧版数据与复测方法。新行为的预期结果统一查阅[主稿验收场景](DESIGN_SPEC.md#验收场景)。
