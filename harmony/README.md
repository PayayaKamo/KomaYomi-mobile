# KomaYomi 鸿蒙 NEXT

这是独立的 ArkTS / ArkUI 阅读器，使用系统文件选择器、原生解压和应用沙箱。工程解析、页序、分格排序、对齐和图钉坐标与 Android、iOS 共用同一套 TypeScript 代码。

## 打开工程

1. 在桌面版或网页版把工程保存为包含图片的 **打包工程**（`.mnproj`），将文件传到手机或平板。
2. 在书库点 **打开工程…**，选择该文件。导入完成后，点章节和缩略图开始阅读。
3. 平板横屏可选 **并排对照**，手机竖屏可选 **上下对照**。点单个语言看原版。点 **下一格** 进入逐格阅读，点中间的格数返回整页。支持双指缩放、单指平移、双击复位。
4. 点 **笔记** 或图片上的图钉查看笔记。重新打开工程后，可在目录点 **继续阅读** 恢复页、格、语言和对照布局。

## 书签与看图复习

- 阅读时点 **+ 书签** 收藏整页。进入逐格阅读后，同一按钮收藏当前格。整页和其中的每一格可以分别收藏。点 **已收藏** 可移除当前书签。
- 在工程目录点 **我的书签**，最新收藏的条目排在最前。点缩略图或标题回到收藏时的页、格、语言和布局。返回时仍会看到书签列表。
- 点 **看图复习**，先读收藏时所选语言的画面。如果收藏的是多语对照，会先显示排序最靠前且有图的语言。点 **查看笔记和译文** 后可以切换版本、核对笔记。点 **下一张** 继续，复习不会改变 **继续阅读** 的位置。

书签和进度按导入的本地副本分别保存。移除工程时一并删除该副本、书签及本机进度，原始文件保持不变。应用无需网络权限。

## 构建和安装

本项目使用 Stage 模型，面向手机和平板，最低 API 12，目标 API 26。请使用配套的 DevEco Studio 和 HarmonyOS SDK。打包时需要保留仓库根目录的 `src/`。

- 在 DevEco Studio 中打开当前 `harmony/` 目录。连接设备或启动已安装镜像的模拟器，配置开发签名后使用 Run。
- 已将 `ohpm` 和 `hvigorw` 加入 PATH 时，可在仓库根目录运行 `npm run harmony:build`，也可在当前目录直接执行以下命令。

```sh
ohpm install
hvigorw assembleHap --mode module -p product=default -p module=entry@default -p buildMode=debug
```

未配置签名时产物为 [entry-default-unsigned.hap](entry/build/default/outputs/default/entry-default-unsigned.hap)，不能直接安装到普通真机。签名使用本机开发配置，凭据和证书请留在本机。

## 共享代码与测试

`entry/hvigorfile.ts` 在构建时将依赖的纯 TypeScript 模块复制到 `entry/src/main/ets/generated/`。此目录由构建生成并被 Git 忽略。修改公共代码时，请编辑仓库根目录的 `src/lib/`，桌面版同步文件由 `npm run sync:shared` 更新。鸿蒙构建无需启动 Metro。

在仓库根目录安装 npm 依赖后，运行 `npm test -- --runInBand` 可验证工程迁移、语言顺序、分格跨页、裁剪与笔记位置，以及进度恢复。

在 `harmony/` 目录运行以下命令，可通过 SDK 自带的 Previewer 执行 [ArkTS 本地单元测试](entry/src/test/List.test.ets)，无需连接设备。

```sh
ohpm install
hvigorw test -p module=entry -p coverage=false
```

测试报告位于 `entry/.test/default/intermediates/test/coverage_data/test_result.txt`。设备验收建议使用本地桌面仓库的 `resources/demo-project.mnproj`，检查导入、重启续读、旋转和缩放、笔记、取消文件选择、移除副本，以及无效文件导入后书库是否保持原样。

## 当前范围

- 简体中文界面，支持工程中的多种内容语言。书内笔记只读，按原始文本显示。
- 暂不支持引用文件夹、示例下载、笔记编辑、批注绘制、叠加对照和工程导出。
- 单个工程的压缩包及解压总量分别上限 1 GiB，文件与目录合计上限 16,000 项。清单、目录配置与页面 JSON 共用 32 MiB 限额。
- 当前代码已通过 API 26 命令行编译和 7 项 ArkTS 本地单元测试，涵盖书签去重、旧进度恢复和复习时的语言与笔记筛选。签名安装及真机交互仍待验证。
