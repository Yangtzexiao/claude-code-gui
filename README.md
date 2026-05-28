# Claude Code GUI

> **版本：v1.0.0（初步版本）** — 这是初始发布版本，后续有修改将发布新版本。

Claude Code 的 Windows GUI 包装器，用于减少直接使用 cmd 的不便。

## 项目简介

这是一个基于 Electron + React + TypeScript 构建的 Claude Code GUI 包装器。它提供了一个图形界面，让用户可以更方便地与 Claude Code 交互，无需手动操作命令行。

## 功能特性

- 图形化聊天界面
- 内置终端显示 Claude Code 输出
- 工作文件夹选择与管理
- 自动生成 CLAUDE.md
- 文件附件支持（PDF/Word/图片自动解析）
- API 配置管理（支持多配置切换）
- 深色主题界面

## 安装依赖

```bash
npm install
```

**注意：** `node-pty` 是原生模块，需要编译环境。如果安装失败，请确保已安装：

1. **Windows Build Tools**：以管理员身份运行 PowerShell，执行：
   ```powershell
   npm install -g windows-build-tools
   ```

2. **或者安装 Visual Studio Build Tools**：选择"使用 C++ 的桌面开发"工作负载。

## 开发运行

```bash
npm run dev        # 启动 Vite 开发服务器
npm run electron:dev  # 构建并启动 Electron
```

## 打包 exe

```bash
npm run dist
```

打包完成后，exe 文件位于：
```
dist\Claude Code GUI-win32-x64\Claude Code GUI.exe
```

## 使用方法

1. 双击 exe 文件启动 GUI
2. 点击"选择工作文件夹"（Ctrl+O）
3. 点击"启动 Claude Code"
4. 在底部输入框输入问题，Enter 发送，Shift+Enter 换行

## 项目结构

```
Claude Code GUI/
├── package.json
├── vite.config.ts
├── tsconfig.json
├── tsconfig.electron.json
├── build/
│   ├── icon.ico
│   └── icon.png
├── src/
│   ├── shared/
│   │   ├── types.ts          # 共享类型定义
│   │   └── constants.ts      # 共享常量
│   ├── main/
│   │   ├── main.ts            # Electron 主进程
│   │   ├── ptyManager.ts      # PTY 终端管理
│   │   └── utils.ts           # 工具函数
│   ├── preload/
│   │   └── preload.ts         # 预加载脚本
│   └── renderer/
│       ├── index.html
│       ├── main.tsx
│       ├── App.tsx
│       ├── styles.css
│       └── components/
│           ├── TopBar.tsx
│           ├── TerminalPanel.tsx
│           ├── InputBox.tsx
│           ├── SettingsPanel.tsx
│           └── ContextMenu.tsx
└── dist/                       # 打包输出（已 gitignore）
```

## 技术栈

- Electron 28
- React 18
- TypeScript 5
- Vite 5
- node-pty
- xterm.js
- electron-packager

## 常见问题

### Q: 启动时提示"未检测到 Claude Code"

请确保 `claude` 命令已加入系统 PATH，在命令行中运行 `claude --version` 能正常输出。

### Q: node-pty 安装失败

请安装 Windows Build Tools：
```powershell
npm install -g windows-build-tools
```

## 许可证

MIT
