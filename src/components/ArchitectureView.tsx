export function ArchitectureView({ mode }: { mode: 'structure' | 'deploy' }) {
  if (mode === 'structure') {
    return (
      <div className="max-w-4xl mx-auto space-y-6">
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-lg font-semibold text-slate-900">
            单仓库双端一体结构与更新机制
          </h2>
          <p className="text-sm text-slate-600 mt-2 leading-relaxed">
            整个项目直接放置在 SillyTavern 的第三方扩展目录中。通过酒馆扩展管理器执行{' '}
            <code className="px-1.5 py-0.5 rounded bg-slate-100 text-xs">git pull</code>{' '}
            时，前端扩展与配套服务端插件同步更新，无需维护多个独立仓库。
          </p>

          <pre className="mt-4 p-4 rounded-xl bg-slate-900 text-slate-100 text-xs overflow-x-auto leading-relaxed">
{`SillyTavern/public/scripts/extensions/third-party/st-vault/
├── manifest.json             # 指向 frontend-extension/index.js 与 style.css
├── frontend-extension/
│   ├── index.js              # 原生 #extensions_settings2 抽屉入口 + 仓库弹窗
│   └── style.css             # 沿用 --SmartTheme* 主题变量与竖屏触控布局
├── server-plugin/
│   ├── package.json          # ESM 模块标记
│   ├── manifest.json         # 服务端插件清单
│   ├── index.js              # /api/plugins/st-vault/* 路由注册
│   └── lib/
│       ├── security.js       # 路径穿越防护、白名单校验、动态用户目录解析
│       ├── png-metadata.js   # 纯 JS PNG chara/ccv3 元数据解析
│       ├── vault-logic.js    # 世界书联动、共用/全局冲突、charLore 无损恢复
│       └── vault-service.js  # 文件安全迁移与 index.json 持久化
└── tests/                    # 13 项纯逻辑与服务端路由自动化单元测试`}
          </pre>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <h3 className="text-base font-semibold text-slate-900">
            核心零冲突、持久化与安全边界
          </h3>
          <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4 text-sm text-slate-700">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
              <div className="font-semibold text-slate-900">零全局请求劫持</div>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                不重写 <code className="font-mono">window.fetch</code>，不拦截{' '}
                <code className="font-mono">/api/characters/*</code>、
                <code className="font-mono">/api/worldinfo/*</code> 或{' '}
                <code className="font-mono">/api/settings/*</code>，与{' '}
                st-turbo-lite、bgkeeper、cocktail、JS-Slash-Runner 等插件完全共存。
              </p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
              <div className="font-semibold text-slate-900">动态用户目录与防覆盖</div>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                通过 <code className="font-mono">req.user.directories</code>{' '}
                动态解析路径并将冷仓库隔离在{' '}
                <code className="font-mono">.st-vault/</code>，绝不触碰{' '}
                <code className="font-mono">chats/</code>，出仓重名必提示重命名或跳过。
              </p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
              <div className="font-semibold text-slate-900">零后台占用与按需自愈</div>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                无定时任务、无文件监听、无启动扫描、不自动备份角色卡与世界书，前端刷新时不发请求也不加载额外模块；仅在主动打开仓库管理时按需读取，若{' '}
                <code className="font-mono">index.json</code> 缺失或损坏才重建并仅保留一份{' '}
                <code className="font-mono">index.corrupt.bak.json</code>。
              </p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
              <div className="font-semibold text-slate-900">角色描述预览与触控适配</div>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                外部和仓库内角色卡均可点开查看完整角色描述并直接入仓/取出；针对 Android Chrome 适配底部抽屉、安全区边距及 16px 防自动缩放输入框。
              </p>
            </div>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Termux + Android Chrome 部署说明
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            只需三步即可在 SillyTavern 1.19.1 中启用冷仓库扩展与服务端插件。
          </p>
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-slate-900">
            01. 开启 SillyTavern 服务端插件
          </h3>
          <p className="text-xs text-slate-600">
            编辑 <code className="font-mono">~/SillyTavern/config.yaml</code>，确认开启：
          </p>
          <pre className="p-3.5 rounded-xl bg-slate-900 text-slate-100 text-xs overflow-x-auto">
            enableServerPlugins: true
          </pre>
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-slate-900">
            02. 拉取扩展并建立服务端插件软链接
          </h3>
          <pre className="p-3.5 rounded-xl bg-slate-900 text-slate-100 text-xs overflow-x-auto leading-relaxed">
{`cd ~/SillyTavern/public/scripts/extensions/third-party
git clone <你的GitHub仓库URL> st-vault

# 建立一条软链接即可，后续通过酒馆「扩展更新」可同步更新双端代码
ln -sfn ~/SillyTavern/public/scripts/extensions/third-party/st-vault/server-plugin ~/SillyTavern/plugins/st-vault`}
          </pre>
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-slate-900">
            03. 重启服务并在手机浏览器使用
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            在 Termux 重启 SillyTavern 后，打开 Android Chrome 进入「扩展程序」面板，展开默认折叠的{' '}
            <strong>ST Vault</strong> 下拉栏，点击「打开仓库管理」即可在竖屏弹窗中批量入仓或取出。
          </p>
        </div>
      </section>
    </div>
  );
}
