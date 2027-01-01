# 光学学徒手札 · Optical Apprentice

**[在线试玩](https://1481357505.github.io/OpticalApprentice/)**　·　[下载九关离线版（约 53 MB）](https://github.com/1481357505/OpticalApprentice/releases/latest/download/OpticalApprentice-offline.zip)　·　[打开关卡编辑器](https://1481357505.github.io/OpticalApprentice/dist/editor.html)

**小人不会跳，能让桥走过来吗？**

尺度司把 01 号画在图纸上，用他证明此路不通。你手里有两枚镜片，可以放大门下的缝隙，也可以缩短两岸之间的距离。小人始终一样高，脚下的路却会跟着你的手移动。

这是一款用 JavaScript 和 Canvas 2D 制作的绘本解谜游戏。三章九关，最后一页有两种结局。打开链接即可游玩，支持鼠标和触屏，手机建议横屏。

[![《初见》实机画面。黑白庭院里，透镜让断桥和日晷显出颜色。点击进入第一关。](docs/images/first-sight.jpg)](https://1481357505.github.io/OpticalApprentice/#1-1-first)

## 第一次玩

从 [1-1《初见》](https://1481357505.github.io/OpticalApprentice/#1-1-first) 开始。先点一下矮门右侧的路面，再把镜片拖到门下，看看同一条路发生了什么变化。

- **走路**　点击路面。点下方可达的平台，小人会走到边缘再落下。
- **移镜**　拖动镜框、镜内或小人。站在带刻痕的独立平台上，试着慢慢挪动镜片。手机竖屏时，页眉会放大显示手指附近的画面。
- **看远处**　宽关里用鼠标左键拖镜外画面。按住 Shift 拖动或用中键拖动，即使选好了镜片也能随处平移。还可以点左右箭头或「全图」，点「回到学徒」恢复跟随。
- **收镜与换镜**　轻点镜柄圆环或「收镜」。长按收镜按钮可以先看脚下的变化，松手还原。选好镜片后，在画面上按住预览，松开放下。
- **卡住时**　先试「撤销」或「提示」。提示分三步展开，部分步骤还可以在画面上标出建议镜位。

每走出一页，颜色就从小人身边慢慢洇开。打开手札，可以回看彩画和黑白版画。进度保存在当前浏览器，在线版与离线版分别记录。

## 也可以直接翻到这两页

| [2-3　门曾经来过](https://1481357505.github.io/OpticalApprentice/#2-3-door) | [3-2　纸的背面](https://1481357505.github.io/OpticalApprentice/#3-2-paper) |
| --- | --- |
| [![绿窗书房里的凹镜与星门](docs/images/green-window.jpg)](https://1481357505.github.io/OpticalApprentice/#2-3-door) | [![浑仪天文台的双层机关与透镜](docs/images/reverse.jpg)](https://1481357505.github.io/OpticalApprentice/#3-2-paper) |
| **绿窗书房 · 凹镜**　门一开始就在眼前。走过长廊，再回头看看它和脚下的浮板。 | **浑仪天文台 · 双镜**　正面是一堵绝壁。留意纸上透出的虚线，另一面也有路。 |

## 设计与实现

- **镜片改变了哪些路？** [光学变换](js/core/optics.js)计算镜片覆盖区域的几何变化，[导航与碰撞](js/core/nav-graph.js)据此判断踏面、净空和落点。小人半只脚踩在平台边缘就能站稳，穿过矮门时仍需留出足够的净空。
- **镜片移动时，背景为什么不会晃？** [画稿渲染](js/client/plates.js)让远景在原位显色，前景随镜片缩放。日晷和窗格保持稳定，玩家能看清哪些边界真的变了。
- **编辑器和实机怎样保持一致？** [关卡编辑器](js/editor/)与游戏共用[世界状态](js/core/world-state.js)。编辑器可检查初始可达范围、回放原解，也能把修改后的关卡导出成独立 HTML。

<details>
<summary>键盘操作与关卡编辑</summary>

| 按键 | 操作 |
| --- | --- |
| `Z` / `R` | 撤销 / 重开当前页 |
| `?` | 查看提示 |
| `M` / `←` `→` | 宽图全览 / 移动视野 |
| `Q` / `E` | 按住查看另一面 / 在层门处换景 |

在 [编辑器](https://1481357505.github.io/OpticalApprentice/dist/editor.html) 选择模板，点「复制关卡」，拖动地形或门。按 `P` 试玩，按 `Esc` 返回。用「复测原解」检查原路线。复测失败只说明这条路线走不通。另存 JSON 可以继续编辑，也可以直接导出单关试玩包。

</details>

<details>
<summary>本地运行、打包与验证</summary>

网页运行不需要安装依赖。在仓库根目录启动静态服务器，访问 [本地试玩页](http://127.0.0.1:8000/)。

```sh
python -m http.server 8000 --bind 127.0.0.1
```

用 Node.js 打包离线文件。正式关卡数据在 [data/drafts](data/drafts/)，定稿图层在 [assets/levels](assets/levels/) 的各关 `v6` 子目录。

```sh
# 九关合集及各单关
node tools/build-standalone.js --art

# 只生成指定的单关
node tools/build-standalone.js --art --level 2-3

# 同时重建编辑器和原型包
node tools/build-standalone.js
```

构建后可双击 `dist/光学学徒手札-九关合集.html`。下载现成离线包时，解压后双击 `OpticalApprentice.html` 即可。

```sh
node tools/verify-footing.js
node tools/verify-hints.js --level 1-1
node tools/verify-editor.js
node tools/verify-solutions.js
```

更多材料见[设计与验收场景](DESIGN_SPEC.md)、[原型测试记录](docs/玩法规则与测试.md)和[各关验证脚本](tools/)。界面字体使用 Noto Serif SC 的子集 Apprentice Song，见[字体许可](assets/folio/OFL.txt)。

</details>

---

**游戏制作 · [1481357505](https://github.com/1481357505)**

我正在寻找游戏开发相关的工作机会。欢迎通过 [GitHub](https://github.com/1481357505) 了解我的其他项目，也欢迎在 [Issues](https://github.com/1481357505/OpticalApprentice/issues) 留下试玩反馈。
