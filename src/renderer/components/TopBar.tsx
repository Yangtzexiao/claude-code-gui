interface Props {
  workspace: string
  running: boolean
  claudeOk: boolean | null
  status: string
  activeApiName: string
  activeModel?: string
  onSelectFolder: () => void
  onStart: () => void
  onStop: () => void
  onOpenSettings: () => void
}

export default function TopBar({ workspace, running, claudeOk, status, activeApiName, activeModel, onSelectFolder, onStart, onStop, onOpenSettings }: Props) {
  return (
    <div className="top-bar">
      <div className="top-bar-title">
        Claude Code GUI
        {activeModel && <span className="top-bar-model"> | {activeModel}</span>}
      </div>
      <div className="top-bar-controls">
        <div className="workspace-info">
          <span className="workspace-label">工作目录:</span>
          <span className="workspace-path" title={workspace}>{workspace || '未选择'}</span>
        </div>
        <div className="button-group">
          <button className="btn btn-primary" onClick={onSelectFolder}>选择工作文件夹</button>
          <button className="btn btn-secondary" onClick={onOpenSettings}>
            API 配置 {activeApiName && `(${activeApiName})`}
          </button>
          {running ? (
            <button className="btn btn-danger" onClick={onStop}>停止会话</button>
          ) : (
            <button className="btn btn-success" onClick={onStart} disabled={!workspace || claudeOk === false}>
              启动 Claude Code
            </button>
          )}
        </div>
      </div>
      {status && <div className="status-message">{status}</div>}
      {claudeOk === false && (
        <div className="error-message">未检测到 Claude Code，请确认已安装并加入 PATH</div>
      )}
    </div>
  )
}
