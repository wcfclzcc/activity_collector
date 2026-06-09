# Electron 桌面应用技术调研

**Branch**: `004-electron-app` | **Date**: 2026-06-04

## 1. Electron + Next.js Standalone 集成

### Decision
使用 Next.js `output: 'standalone'` 模式生成独立服务器，通过 Electron 的 `child_process.spawn()` 启动本地 HTTP 服务器，BrowserWindow 加载 `http://127.0.0.1:<port>`。

### Rationale
- **Next.js standalone 模式**：生成 `.next/standalone` 目录，包含最小化的 `server.js`，无需完整 `node_modules`
- **HTTP 服务器方式**：比 `file://` 协议更可靠，支持 SSR、API Routes、热更新等完整功能
- **child_process.spawn()**：比 `fork()` 更适合启动外部 Node.js 服务器，避免 IPC 复杂性

### 关键配置

**next.config.ts**:
```typescript
const nextConfig: NextConfig = {
  output: 'standalone',
  // 其他配置...
};
```

**Electron 主进程**:
```typescript
import { spawn, ChildProcess } from 'child_process';
import { app } from 'electron';
import path from 'path';
import net from 'net';

let nextServer: ChildProcess | null = null;
let serverPort = 3000;

async function findAvailablePort(startPort: number): Promise<number> {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.listen(startPort, () => {
      const port = (server.address() as net.AddressInfo).port;
      server.close(() => resolve(port));
    });
    server.on('error', () => resolve(findAvailablePort(startPort + 1)));
  });
}

async function startNextServer(): Promise<number> {
  const port = await findAvailablePort(3000);
  const standalonePath = app.isPackaged
    ? path.join(process.resourcesPath, 'standalone')
    : path.join(__dirname, '../../activity-intelligence/.next/standalone');

  nextServer = spawn('node', ['server.js'], {
    cwd: standalonePath,
    stdio: 'pipe',
    env: {
      ...process.env,
      PORT: port.toString(),
      HOSTNAME: '127.0.0.1',
    },
  });

  nextServer.stdout?.on('data', (data) => console.log(`Next.js: ${data}`));
  nextServer.stderr?.on('data', (data) => console.error(`Next.js Error: ${data}`));

  return port;
}
```

### Alternatives Considered
1. **nextron 框架**：专门用于 Electron + Next.js 的脚手架工具，但增加了额外抽象层，且对 standalone 模式支持有限
2. **electron-next 库**：简化集成，但不够灵活，无法自定义服务器启动逻辑
3. **自定义 Express 服务器**：使用 Express 包装 Next.js，增加复杂性，standalone 模式已内置服务器

### 关键注意事项
- **ASAR 打包**：standalone 目录必须放在 `asarUnpack` 或 `extraResources` 中，因为 `child_process` 无法直接访问 ASAR 内的文件
- **静态资源**：需要手动将 `.next/static` 和 `public` 复制到 standalone 目录
- **端口冲突**：实现端口查找逻辑，避免与其他服务冲突
- **环境变量**：通过 `env` 传递 `PORT`、`HOSTNAME`、数据库路径等配置

---

## 2. PyInstaller 打包 Python 脚本

### Decision
使用 PyInstaller `--onefile` 模式打包 `activity_collector` CLI 工具，通过 `sys._MEIPASS` 访问打包资源，使用 `.spec` 文件精细控制打包过程。

### Rationale
- **单文件分发**：`--onefile` 生成单个 `.exe`，便于 Electron 应用打包
- **`sys._MEIPASS`**：PyInstaller 标准机制，自动处理临时解压目录
- **`.spec` 文件**：比命令行参数更易维护，支持复杂配置

### 关键配置

**activity_collector.spec**:
```python
# -*- mode: python ; coding: utf-8 -*-
import sys
from pathlib import Path

block_cipher = None
src_dir = Path(SPECPATH)

a = Analysis(
    [str(src_dir / 'activity_collector' / 'cli.py')],
    pathex=[str(src_dir)],
    binaries=[],
    datas=[
        # 如果有配置文件或数据文件需要打包
        # (str(src_dir / 'config' / '*.json'), 'config'),
    ],
    hiddenimports=[
        'pywin32',
        'mss',
        'PIL',
        'imagehash',
        'uiautomation',
    ],
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[],
    win_no_prefer_redirects=False,
    win_private_assemblies=False,
    cipher=block_cipher,
    noarchive=False,
)

pyz = PYZ(a.pure, a.zipped_data, cipher=block_cipher)

exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.zipfiles,
    a.datas,
    [],
    name='activity-collector',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    upx_exclude=[],
    runtime_tmpdir=None,
    console=True,  # CLI 工具需要控制台输出
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon=str(src_dir / 'build' / 'icon.ico'),
)
```

**资源访问辅助函数**:
```python
import sys
import os
from pathlib import Path

def get_resource_path(relative_path: str) -> Path:
    """获取资源文件的绝对路径，兼容开发环境和 PyInstaller 打包环境"""
    if getattr(sys, 'frozen', False):
        # PyInstaller 打包环境
        base_path = Path(sys._MEIPASS)
    else:
        # 开发环境
        base_path = Path(__file__).parent.parent
    return base_path / relative_path

def get_data_dir() -> Path:
    """获取用户数据目录（持久化存储）"""
    if sys.platform == 'win32':
        app_data = os.environ.get('APPDATA', Path.home() / 'AppData' / 'Roaming')
        return Path(app_data) / 'ActivityCollector'
    else:
        return Path.home() / '.activity-collector'
```

### Alternatives Considered
1. **`--onedir` 模式**：启动更快（无需解压），但生成目录结构，不便打包
2. **Nuitka**：编译为原生代码，性能更好，但配置复杂，对 Windows API 支持有限
3. **cx_Freeze**：跨平台替代方案，但社区活跃度低，文档较少

### 关键注意事项
- **数据目录分离**：打包资源（只读）使用 `sys._MEIPASS`，用户数据（读写）使用 `APPDATA` 目录
- **隐藏导入**：`pywin32`、`uiautomation` 等 Windows 特有库需要显式声明
- **杀毒软件误报**：`--onefile` 模式容易触发误报，需要代码签名或添加白名单
- **启动时间**：`--onefile` 首次启动较慢（需解压），考虑使用 `--onedir` + 打包为安装程序
- **构建命令**：`pyinstaller activity_collector.spec --clean`

---

## 3. Electron 子进程管理

### Decision
使用 `child_process.spawn()` 启动子进程，实现带指数退避的自动重启机制，通过 `before-quit` 事件实现优雅关闭，使用 `tree-kill` 确保进程树完整终止。

### Rationale
- **spawn() vs fork()**：`spawn()` 更适合启动外部可执行文件，`fork()` 专用于 Node.js IPC 通信
- **指数退避**：防止进程崩溃后无限重启，给系统恢复时间
- **tree-kill**：Windows 上 `child.kill()` 只终止主进程，子进程可能残留

### 关键实现

**ProcessManager 类**:
```typescript
import { spawn, ChildProcess } from 'child_process';
import { app } from 'electron';
import treeKill from 'tree-kill';

interface ProcessConfig {
  name: string;
  command: string;
  args: string[];
  cwd: string;
  env?: Record<string, string>;
  maxRestarts?: number;
  restartDelay?: number;
}

class ProcessManager {
  private processes: Map<string, ChildProcess> = new Map();
  private restartCounts: Map<string, number> = new Map();
  private isShuttingDown = false;

  constructor(private configs: ProcessConfig[]) {}

  start(name: string): Promise<void> {
    const config = this.configs.find(c => c.name === name);
    if (!config) throw new Error(`Process config not found: ${name}`);

    return new Promise((resolve, reject) => {
      const child = spawn(config.command, config.args, {
        cwd: config.cwd,
        env: { ...process.env, ...config.env },
        stdio: 'pipe',
        windowsHide: true,
      });

      child.stdout?.on('data', (data) => {
        console.log(`[${name}] ${data.toString().trim()}`);
      });

      child.stderr?.on('data', (data) => {
        console.error(`[${name}] Error: ${data.toString().trim()}`);
      });

      child.on('error', (error) => {
        console.error(`[${name}] Failed to start:`, error);
        reject(error);
      });

      child.on('exit', (code, signal) => {
        console.log(`[${name}] Exited with code ${code}, signal ${signal}`);
        this.processes.delete(name);

        if (!this.isShuttingDown) {
          this.handleRestart(name, config);
        }
      });

      this.processes.set(name, child);
      this.restartCounts.set(name, 0);

      // 等待进程启动
      setTimeout(() => resolve(), 1000);
    });
  }

  private handleRestart(name: string, config: ProcessConfig): void {
    const maxRestarts = config.maxRestarts ?? 5;
    const baseDelay = config.restartDelay ?? 1000;
    const count = this.restartCounts.get(name) ?? 0;

    if (count >= maxRestarts) {
      console.error(`[${name}] Max restart attempts (${maxRestarts}) reached`);
      return;
    }

    const delay = baseDelay * Math.pow(2, count); // 指数退避
    console.log(`[${name}] Restarting in ${delay}ms (attempt ${count + 1}/${maxRestarts})`);

    setTimeout(() => {
      this.restartCounts.set(name, count + 1);
      this.start(name).catch(console.error);
    }, delay);
  }

  async stop(name: string): Promise<void> {
    const child = this.processes.get(name);
    if (!child || child.killed) return;

    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        if (child.pid) {
          treeKill(child.pid, 'SIGKILL');
        }
        resolve();
      }, 5000); // 5秒超时后强制终止

      child.on('exit', () => {
        clearTimeout(timeout);
        resolve();
      });

      // Windows: child.kill() 会终止进程树
      child.kill('SIGTERM');
    });
  }

  async stopAll(): Promise<void> {
    this.isShuttingDown = true;
    const names = Array.from(this.processes.keys());
    await Promise.all(names.map(name => this.stop(name)));
  }

  getProcess(name: string): ChildProcess | undefined {
    return this.processes.get(name);
  }

  isRunning(name: string): boolean {
    const child = this.processes.get(name);
    return child !== undefined && !child.killed;
  }
}
```

**优雅关闭集成**:
```typescript
import { app } from 'electron';

const processManager = new ProcessManager([...]);

app.on('before-quit', async (event) => {
  if (!processManager.isShuttingDown) {
    event.preventDefault();
    await processManager.stopAll();
    app.quit(); // 重新触发 quit
  }
});

// Windows: 窗口关闭时最小化到托盘而非退出
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    // 不退出，保持托盘运行
    // app.quit();
  }
});
```

### Alternatives Considered
1. **utilityProcess (Electron 24+)**：沙箱化的 V8 隔离进程，但仅适用于 Node.js 脚本，不适用于外部可执行文件
2. **forever-monitor**：进程监控库，但增加额外依赖，Electron 已有足够 API
3. **PM2**：生产级进程管理器，过于重量级，不适合桌面应用

### 关键注意事项
- **Windows 进程树**：使用 `tree-kill` 确保子进程及其衍生进程被完整终止
- **日志管理**：子进程的 stdout/stderr 需要重定向或记录，便于调试
- **健康检查**：可选实现 HTTP 健康检查端点，定期验证服务状态
- **端口等待**：Next.js 服务器启动需要时间，实现端口监听检测后再加载 BrowserWindow

---

## 4. Electron 系统托盘（Windows）

### Decision
使用 Electron 的 `Tray` API 实现系统托盘，支持右键菜单、图标状态切换（运行中/暂停/错误）、双击显示窗口。

### Rationale
- **原生 API**：Electron 内置 `Tray` 类，无需额外依赖
- **Windows 优化**：`.ico` 格式图标，支持高 DPI，集成 Windows 11 通知区域
- **事件驱动**：通过 `click`、`double-click`、`right-click` 事件实现交互

### 关键实现

**TrayManager 类**:
```typescript
import { Tray, Menu, nativeImage, BrowserWindow, app } from 'electron';
import path from 'path';

type TrayState = 'running' | 'paused' | 'error';

class TrayManager {
  private tray: Tray | null = null;
  private mainWindow: BrowserWindow | null = null;
  private currentState: TrayState = 'running';

  constructor(private iconDir: string) {}

  create(window: BrowserWindow): void {
    this.mainWindow = window;
    const iconPath = path.join(this.iconDir, 'tray-running.ico');
    const icon = nativeImage.createFromPath(iconPath);

    this.tray = new Tray(icon);
    this.tray.setToolTip('Activity Intelligence');

    // 双击显示窗口
    this.tray.on('double-click', () => {
      this.showWindow();
    });

    // 左键点击显示窗口（Windows）
    this.tray.on('click', () => {
      this.showWindow();
    });

    // 右键菜单
    this.updateContextMenu();

    // 图标状态
    this.setState('running');
  }

  setState(state: TrayState): void {
    if (!this.tray) return;
    this.currentState = state;

    const iconFile = `tray-${state}.ico`;
    const iconPath = path.join(this.iconDir, iconFile);
    const icon = nativeImage.createFromPath(iconPath);
    this.tray.setImage(icon);

    this.updateContextMenu();
  }

  private updateContextMenu(): void {
    if (!this.tray) return;

    const contextMenu = Menu.buildFromTemplate([
      {
        label: '显示主窗口',
        click: () => this.showWindow(),
      },
      { type: 'separator' },
      {
        label: this.currentState === 'paused' ? '继续采集' : '暂停采集',
        click: () => this.toggleCollection(),
      },
      { type: 'separator' },
      {
        label: '退出',
        click: () => {
          app.quit();
        },
      },
    ]);

    this.tray.setContextMenu(contextMenu);
  }

  private showWindow(): void {
    if (this.mainWindow) {
      if (this.mainWindow.isMinimized()) {
        this.mainWindow.restore();
      }
      this.mainWindow.show();
      this.mainWindow.focus();
    }
  }

  private toggleCollection(): void {
    // 通过 IPC 通知渲染进程切换采集状态
    if (this.mainWindow) {
      this.mainWindow.webContents.send('toggle-collection');
    }
  }

  destroy(): void {
    if (this.tray) {
      this.tray.destroy();
      this.tray = null;
    }
  }
}
```

**图标文件准备**:
```
build/
├── icons/
│   ├── tray-running.ico    # 运行状态（绿色）
│   ├── tray-paused.ico     # 暂停状态（黄色）
│   └── tray-error.ico      # 错误状态（红色）
└── icon.ico                # 应用图标
```

### Alternatives Considered
1. **第三方托盘库**：如 `electron-traywindow`，增加依赖，功能有限
2. **自定义通知区域**：使用 Windows API 直接操作，过于复杂
3. **仅使用任务栏**：不满足最小化到托盘的需求

### 关键注意事项
- **图标格式**：Windows 推荐 `.ico` 格式，包含 16x16 和 32x32 尺寸
- **高 DPI 支持**：`.ico` 文件应包含多分辨率，Windows 自动选择
- **Windows 11 兼容**：图标可能被放入溢出区域，用户需手动固定
- **休眠恢复**：监听 `resume` 事件，必要时重建托盘图标
- **气泡通知**：可使用 `tray.displayBalloon()` 显示系统通知

---

## 5. Electron 单实例锁

### Decision
使用 `app.requestSingleInstanceLock()` 确保单实例运行，通过 `second-instance` 事件激活现有窗口。

### Rationale
- **官方 API**：Electron 内置单实例机制，跨平台兼容
- **可靠锁定**：基于系统级互斥锁，防止竞态条件
- **事件通知**：`second-instance` 事件传递命令行参数，支持深链接

### 关键实现

```typescript
import { app, BrowserWindow } from 'electron';

let mainWindow: BrowserWindow | null = null;

const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  // 已有实例运行，退出当前实例
  app.quit();
} else {
  // 注册 second-instance 事件处理
  app.on('second-instance', (event, commandLine, workingDirectory) => {
    // 用户尝试启动第二个实例，激活现有窗口
    if (mainWindow) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      mainWindow.show();
      mainWindow.focus();

      // 可选：处理从第二个实例传递的命令行参数
      // 例如深链接: activity-intelligence://some-action
      const deepLink = commandLine.find(arg => arg.startsWith('activity-intelligence://'));
      if (deepLink) {
        mainWindow.webContents.send('deep-link', deepLink);
      }
    }
  });

  // 正常启动应用
  app.whenReady().then(() => {
    createWindow();
  });
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    show: false, // 先隐藏，加载完成后显示
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  // 加载完成后显示窗口
  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  // 窗口关闭时隐藏到托盘而非退出
  mainWindow.on('close', (event) => {
    if (!app.isQuitting) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });
}
```

### Alternatives Considered
1. **文件锁**：使用 `lockfile` 模块创建锁文件，但不够可靠，需要清理残留
2. **TCP 端口监听**：监听固定端口判断实例，但可能与其他应用冲突
3. **Windows Mutex**：直接调用 Windows API，但不跨平台

### 关键注意事项
- **启动顺序**：必须在 `app.whenReady()` 之前调用 `requestSingleInstanceLock()`
- **macOS 差异**：macOS 使用 `open-file` 和 `open-url` 事件处理深链接
- **命令行参数**：`second-instance` 的 `commandLine` 数组可用于传递文件路径或深链接
- **窗口状态**：激活时恢复窗口状态（最小化/最大化），保持用户体验连续性

---

## 6. Windows 开机自启

### Decision
使用 `app.setLoginItemSettings()` 配置开机自启，通过 `--hidden` 参数实现启动时最小化到托盘。

### Rationale
- **官方 API**：Electron 内置，写入 Windows 注册表 `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`
- **用户可控**：可通过设置界面随时开启/关闭
- **参数传递**：支持自定义启动参数，实现静默启动

### 关键实现

**AutoLaunch 管理类**:
```typescript
import { app } from 'electron';

class AutoLaunchManager {
  private readonly appName = 'ActivityIntelligence';
  private readonly hiddenFlag = '--hidden';

  isEnabled(): boolean {
    const settings = app.getLoginItemSettings();
    return settings.openAtLogin;
  }

  enable(): void {
    app.setLoginItemSettings({
      openAtLogin: true,
      path: app.getPath('exe'),
      args: [this.hiddenFlag],
      name: this.appName,
    });
  }

  disable(): void {
    app.setLoginItemSettings({
      openAtLogin: false,
      name: this.appName,
    });
  }

  toggle(): void {
    if (this.isEnabled()) {
      this.disable();
    } else {
      this.enable();
    }
  }

  isLaunchedAtStartup(): boolean {
    return process.argv.includes(this.hiddenFlag);
  }
}
```

**主进程集成**:
```typescript
import { app, BrowserWindow } from 'electron';

const autoLaunch = new AutoLaunchManager();

app.whenReady().then(() => {
  createWindow();

  // 如果是开机自启启动的，最小化到托盘
  if (autoLaunch.isLaunchedAtStartup()) {
    mainWindow?.minimize();
    // 或者直接隐藏到托盘
    // mainWindow?.hide();
  }
});

// IPC: 渲染进程请求切换自启设置
ipcMain.handle('toggle-auto-launch', () => {
  autoLaunch.toggle();
  return autoLaunch.isEnabled();
});

ipcMain.handle('get-auto-launch-status', () => {
  return autoLaunch.isEnabled();
});
```

**渲染进程设置界面**:
```typescript
// React 组件示例
function SettingsPage() {
  const [autoLaunch, setAutoLaunch] = useState(false);

  useEffect(() => {
    window.electron.ipc.invoke('get-auto-launch-status').then(setAutoLaunch);
  }, []);

  const handleToggle = async () => {
    const newState = await window.electron.ipc.invoke('toggle-auto-launch');
    setAutoLaunch(newState);
  };

  return (
    <Switch checked={autoLaunch} onCheckedChange={handleToggle} />
  );
}
```

### Alternatives Considered
1. **Windows 任务计划程序**：更灵活，但需要管理员权限，用户体验差
2. **启动文件夹快捷方式**：传统方式，但需要手动管理，容易被用户删除
3. **Windows 服务**：后台服务方式，但增加复杂性，不适合桌面应用

### 关键注意事项
- **注册表位置**：`HKCU\Software\Microsoft\Windows\CurrentVersion\Run`（当前用户）
- **打包应用路径**：使用 `app.getPath('exe')` 获取正确的可执行文件路径
- **开发环境**：开发时 `app.getPath('exe')` 指向 Electron 二进制，需要条件判断
- **用户权限**：`setLoginItemSettings` 不需要管理员权限，写入当前用户注册表
- **MSIX 限制**：如果使用 MSIX 打包，需要使用 Windows Startup Task API

---

## 7. Electron Builder NSIS 配置

### Decision
使用 electron-builder 的 NSIS 安装程序，配置自定义安装目录、桌面快捷方式，排除用户数据目录。

### Rationale
- **NSIS 成熟稳定**：Windows 最流行的安装程序框架，electron-builder 原生支持
- **用户友好**：支持自定义安装路径、卸载程序、自动更新
- **灵活配置**：通过 `installer.nsh` 自定义安装逻辑

### 关键配置

**package.json**:
```json
{
  "name": "activity-intelligence",
  "version": "1.0.0",
  "main": "dist/main/index.js",
  "build": {
    "appId": "com.activity-intelligence.app",
    "productName": "Activity Intelligence",
    "directories": {
      "output": "release",
      "buildResources": "build"
    },
    "files": [
      "dist/**/*",
      "package.json"
    ],
    "extraResources": [
      {
        "from": "activity-intelligence/.next/standalone",
        "to": "standalone",
        "filter": ["**/*", "!.next/cache/**"]
      },
      {
        "from": "activity-intelligence/.next/static",
        "to": "standalone/.next/static"
      },
      {
        "from": "activity-intelligence/public",
        "to": "standalone/public"
      },
      {
        "from": "dist/collector/activity-collector.exe",
        "to": "collector/activity-collector.exe"
      }
    ],
    "asarUnpack": [
      "**/node_modules/better-sqlite3/**/*"
    ],
    "win": {
      "target": [
        {
          "target": "nsis",
          "arch": ["x64"]
        }
      ],
      "icon": "build/icon.ico",
      "artifactName": "${productName}-${version}-Setup.${ext}"
    },
    "nsis": {
      "oneClick": false,
      "perMachine": false,
      "allowToChangeInstallationDirectory": true,
      "allowElevation": true,
      "createDesktopShortcut": true,
      "createStartMenuShortcut": true,
      "shortcutName": "Activity Intelligence",
      "deleteAppDataOnUninstall": false,
      "installerIcon": "build/icon.ico",
      "uninstallerIcon": "build/icon.ico",
      "installerHeaderIcon": "build/icon.ico",
      "include": "installer.nsh",
      "license": "LICENSE.txt"
    }
  }
}
```

**installer.nsh** (自定义安装脚本):
```nsis
; 自定义安装逻辑
!macro customInit
  ; 安装前检查
  ; 检查是否正在运行，如果是则提示关闭
  nsExec::ExecToLog 'tasklist /FI "IMAGENAME eq Activity Intelligence.exe" /NH'
  Pop $0
  ${If} $0 == "0"
    MessageBox MB_OKCANCEL|MB_ICONINFORMATION "检测到 Activity Intelligence 正在运行，安装前请先关闭应用。" IDOK continue IDCANCEL abort
    abort:
      Abort
    continue:
  ${EndIf}
!macroend

!macro customInstall
  ; 安装后操作
  ; 创建数据目录
  CreateDirectory "$APPDATA\ActivityIntelligence"
  CreateDirectory "$APPDATA\ActivityIntelligence\data"
  CreateDirectory "$APPDATA\ActivityIntelligence\captures"
  CreateDirectory "$APPDATA\ActivityIntelligence\logs"

  ; 写入默认配置文件
  FileOpen $0 "$APPDATA\ActivityIntelligence\config.json" w
  FileWrite $0 '{"db_path": "$APPDATA\\ActivityIntelligence\\data\\activity.sqlite"}'
  FileClose $0
!macroend

!macro customUnInit
  ; 卸载前确认
  MessageBox MB_YESNO|MB_ICONQUESTION "是否保留用户数据（数据库、截图、日志）？" IDYES keepData IDNO removeData
  keepData:
    ; 跳过数据目录删除
    Goto done
  removeData:
    RMDir /r "$APPDATA\ActivityIntelligence"
  done:
!macroend

!macro customUnInstall
  ; 卸载后清理
  ; 删除开机自启注册表项
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "ActivityIntelligence"
!macroend
```

### Alternatives Considered
1. **Squirrel.Windows**：GitHub Desktop 使用的安装程序，但不支持自定义安装界面
2. **WiX Toolset**：企业级 MSI 安装程序，过于复杂
3. **Inno Setup**：类似 NSIS，但 electron-builder 原生支持 NSIS
4. **MSIX**：现代 Windows 打包格式，但限制较多（如注册表访问）

### 关键注意事项
- **extraResources vs extraFiles**：
  - `extraResources`：复制到 `resources/` 目录，通过 `process.resourcesPath` 访问
  - `extraFiles`：复制到可执行文件同级目录
  - Next.js standalone 推荐使用 `extraResources`
- **asarUnpack**：原生模块（如 better-sqlite3）必须从 ASAR 中解压
- **用户数据目录**：使用 `$APPDATA` 环境变量，确保数据在卸载时可选保留
- **代码签名**：生产环境需要代码签名证书，避免 SmartScreen 警告
- **自动更新**：可集成 `electron-updater`，支持 GitHub Releases 或自定义更新服务器
- **构建命令**：`electron-builder --win --x64`

---

## 总结

| 主题 | 决策 | 关键 API/工具 |
|------|------|---------------|
| Next.js 集成 | standalone 模式 + spawn 子进程 | `output: 'standalone'`, `child_process.spawn()` |
| PyInstaller 打包 | `--onefile` + `.spec` 文件 | `sys._MEIPASS`, `resource_path()` |
| 子进程管理 | ProcessManager 类 + tree-kill | `child_process.spawn()`, `tree-kill` |
| 系统托盘 | Tray API + 状态图标 | `Tray`, `nativeImage`, `.ico` |
| 单实例锁 | requestSingleInstanceLock | `app.requestSingleInstanceLock()` |
| 开机自启 | setLoginItemSettings | `app.setLoginItemSettings()` |
| NSIS 安装程序 | electron-builder + installer.nsh | `nsis.include`, `extraResources` |
