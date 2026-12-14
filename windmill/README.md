# 小绿和小冉的家 · 风车海湾岛

Three.js、TypeScript 和 Vite 构建的实时海岛场景。浏览器需要支持 WebGL 2。默认从岛南边的小家开始，可以和小绿、小冉一起出门，也可以自由漫游整座岛。

小冉（左）和小绿（右）的模型预览来自岛上使用的 [3D 场景](public/models/cottage-home.glb)。可查看[双人全身图](docs/residents/full.png)和[面部近景](docs/residents/portrait.png)。

## 运行和验证

```bash
pnpm install --frozen-lockfile
pnpm dev
pnpm build
node --test scripts/*.test.mjs
```

开发服务器默认使用 5173 端口。构建命令执行 TypeScript 检查并生成 `dist/`。测试用 Node.js 24 运行，覆盖合演模型、双人构图、章节与镜头、步行避障、跟随、营造布局和存档读写。

需要重新生成岛上的 25 个模型或地表纹理时，先核对 [导出脚本](scripts/run_blender_assets.sh) 中的 WSL 临时目录和 Windows Blender 路径，配置好 Python 后执行 `pnpm assets`。小屋的[场景模型](public/models/cottage-home.glb)从 `video_space` 中「午后三点半」合演版生成，两张合照取自 `characters/couple/3d`。这些文件已随项目保存在本地，运行时无需访问原项目。

### 重建小绿和小冉

人物以 `characters/couple/3d/couple-3d-master.jpg` 和单人全身图为造型参考。[生成脚本](scripts/refine-residents.mjs)修整脸型、头发和鞋头，分开袖子和衣身，修正裙摆和袖缝的骨骼权重，给户外动作补齐空手姿势与眨眼。[表面细化脚本](scripts/surface-detail.mjs)从 `couple_cottage/assets/residents/` 下的 `xiaoran-motion-wave.glb` 与 `xiaolv-motion-wave.glb` 采样头发、衣物、手和鞋的表面起伏，保留表情和修整过的轮廓。

重建需要合演场景和这两个高精度模型，脚本校验三个源文件的 SHA-256。下面的命令假设两个项目位于同一父目录，只会重写本项目的 `public/models/cottage-home.glb`。

```bash
node scripts/refine-residents.mjs "../video_space/projects/couple_cottage/out/午后三点半-合演版/场景.glb"
node --test scripts/residents.test.mjs
```

### 重建走路动作

小绿的 Tripo 原始动作 `walk.glb` 有两个完整步态周期。用 Blender 5.3 运行[提取脚本](scripts/blender_walk.py)，可以把这两个周期合成一组 35 帧的[步态曲线](src/world/walkCycle.json)。脚本按脚跟落地对齐左右脚，在世界空间采样髋部、肩膀、手臂和脚的动作，移除沿路前进的位移。游戏按角色腿长、鞋底轮廓和地面坡度分别计算落脚点，地图负责移动人物。

在 WSL 中使用 dsh 已配置的 Windows Blender，可以在项目根目录执行以下命令。它只读取本地模型，无需调用 Tripo 服务。

```bash
blender=$(node -p "require(process.env.HOME+'/.dsh/dsh-blender.config.json').blenderExe")
"$blender" -b --factory-startup --disable-autoexec --python-exit-code 2 \
  --python "$(wslpath -w "$PWD/scripts/blender_walk.py")" -- \
  "$(wslpath -w "$(realpath ../video_space/characters/xiaolv/3d/model/anim/walk.glb)")" \
  "$(wslpath -w "$PWD/src/world/walkCycle.json")"
node --test scripts/residents.test.mjs scripts/walk.test.mjs scripts/island.test.mjs
```

## 两个人的日常

点「一起喝茶」或屋内的人物靠近茶桌，点「我们家」回到全屋。到小花园或海边栈桥可以挥手，在樱花树下可以一起跳舞。点击室外的小屋也能回家。

点沙发、厨房、墙上的合照或花园的信箱翻开回忆册。两张照片可以分别留言，点「保存纸条」保存两页。纸条只保存在当前浏览器的同一站点，清空内容再保存即可删除。

[ourHome.ts](src/world/ourHome.ts) 在原版喝茶合演和户外动作间切换。[duet.ts](src/world/duet.ts) 按移动速度和两人的肢体长度调整步态、手势和双人姿势。[garden.ts](src/world/garden.ts) 搭建花园、野餐区、栈桥和小屋，进屋时保留屋顶，打开面向镜头的前墙。位置和镜头见 [tour.ts](src/tour.ts)。可直接使用 `?cam=home`、`?cam=tea`、`?cam=garden`、`?cam=picnic` 或 `?cam=pier&preset=night`。

## 一起散步

点「一起散步」带小绿出门。从屋里出发会来到院门，从野餐垫或栈桥出发会留在原地。散步时由你操控小冉，小绿会跟着走。方向以镜头为准，按相反方向时人物会先转身再迈步。

| 想做的事 | 操作 |
| --- | --- |
| 自由走动 | 点地面自动绕路，或用 WASD、方向键、手机摇杆走动。按住 Shift 快走，拖动画面环视，滚轮或双指缩放 |
| 走到地标 | 在「走到…」里选地点。按 Esc、点行进中的停止按钮或手动走动可以中断路线 |
| 分开和会合 | 点「让小绿等我」让她留在原地，点「叫回小绿」让她走过来。直接点小绿也能切换 |
| 使用物件 | 点物件上方的图标会自动走近并互动。也可以自己走过去，点屏幕下方的动作或按 E |

### 和小绿一起

- 点「牵手」，小绿会靠近小冉，接下来可以并肩散步。掉头时两人原地转身，换另一只手牵。遇到窄路时两人会先后通过，走到宽敞的地方再牵上。点「松手」恢复跟随。
- 点「拥抱」，两人会走近、转身抱在一起。点「松开拥抱」继续散步。
- 在散步栏或「海边栈桥」点「看日落」，两人会走到栈桥尽头并肩坐下。天空会切换到晴朗的日落，暂停昼夜流转。拖动画面可以换角度，点「起身」回到散步，保留日落光照。

按 Esc 可以取消邀请或结束互动。刷新时只恢复散步位置和跟随状态，双人动作会结束。[步行逻辑](src/sim/walk.ts)负责两人的路线与站位，[双人动作](src/world/duet.ts)在行走和待机动画上调整四肢、肩膀和头部姿势。

### 沿途互动

在院里给花浇水，再采一束带回家，茶桌上会多一瓶花。院门旁的红信箱能翻开回忆册，点家门图标可以进屋喝茶。樱花树下可以分享水果，栈桥能开关串灯，麦田和广场能控制风车和喷泉。

### 本地存档

[海岛存档](src/world/save.ts)使用当前浏览器、当前站点的 `localStorage`，键名为 `windmill.island.world`。移动中定期保存，停步、切换跟随、互动和营造后立即保存。刷新散步页或用 `?cam=walk` 可以接着走。临时切到导览或营造后，从「目的地」点「一起散步」可回到原处。回家或切到其他日常场景会结束这次散步，保留物件状态和营造布局。

「重置海岛」会恢复默认布局、风车和喷泉，保留花园、茶桌花束、野餐水果、栈桥灯和回忆册。存档无法读取或版本不兼容时，原内容会保留，本次更改仅在页面内有效。清除站点数据会删除本地存档和纸条。

## 漫游

点击底部「环岛漫游」播放 90 秒导览。路线经过海湾、风车麦田、喷泉石桥、樱花水榭和灯塔，最后拉远到全岛。点击章节跳转，拖动时间条定位并暂停。拖动画面可随时接管镜头。左上角「回家」返回小屋。

| 操作 | 鼠标、触控与键盘 |
| --- | --- |
| 播放与跳转 | T 播放或暂停，1–5 跳至对应章节，回转箭头回到起点 |
| 观察 | 左键或单指拖动环视，滚轮或双指缩放，空格切换环绕 |
| 移动 | 右键拖动、WASD、方向键或手机摇杆。Q 降低，E 升高，Shift 加速 |
| 光照与天气 | 右上角切换日间、日落和夜晚。天气按钮或 C 切换晴空、薄雾和飘雪 |
| 画面 | P 保存纯场景 PNG，F 切换全屏，H 隐藏或显示界面 |
| 场景设置 | 调节柔焦，切换昼夜流转、室内透视和居民对话气泡 |

左上角「目的地」提供地标、全岛俯瞰和街区视角。选择居民可以跟随、查看近况并传话。进入「海岛营造」后，先选择物件，再点击陆地放置。选择「移除」可以清理附近的物件。下次散步会按新布局重新规划路线。

链接中的 `cam` 记录章节或额外视角，`preset` 记录光照预设，`weather` 可指定叠加天气，`xray=1` 开启室内透视，`select` 指定跟随的居民。例如 `/?cam=harbor&preset=sunset` 打开日落时的灯塔。自由移动后的坐标和精确播放秒数不写入链接。

镜头路径、章节和取景参数集中在 [src/tour.ts](src/tour.ts)，键盘与触控逻辑见 [src/navigation.ts](src/navigation.ts)。
