import { useState, useEffect } from 'react'
import type { ApiConfig } from '../../shared/types'
import { DEFAULT_API_BASE_URL, DEFAULT_MODEL } from '../../shared/constants'

interface Props {
  onClose: () => void
}

export default function SettingsPanel({ onClose }: Props) {
  const [configs, setConfigs] = useState<ApiConfig[]>([])
  const [activeIndex, setActiveIndex] = useState(0)
  const [editingIndex, setEditingIndex] = useState<number | null>(null)
  const [form, setForm] = useState<ApiConfig>({ name: '', apiKey: '', model: '', baseUrl: '' })
  const [detectedUrl, setDetectedUrl] = useState<{ url: string; source: string }>({ url: '', source: '' })

  useEffect(() => {
    window.electronAPI.getApiConfigs().then(({ configs, activeIndex }) => {
      setConfigs(configs)
      setActiveIndex(activeIndex)
    })
    window.electronAPI.detectLocalApiUrl().then(setDetectedUrl)

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const handleSelect = (index: number) => {
    setActiveIndex(index)
    window.electronAPI.saveApiConfigs(configs, index)
  }

  const handleEdit = (index: number) => {
    setEditingIndex(index)
    setForm({ ...configs[index] })
  }

  const handleAdd = () => {
    setEditingIndex(-1)
    setForm({ name: '新配置', apiKey: '', model: DEFAULT_MODEL, baseUrl: detectedUrl.url || DEFAULT_API_BASE_URL })
  }

  const handleSave = () => {
    const newConfigs = [...configs]
    if (editingIndex === -1) {
      newConfigs.push(form)
    } else if (editingIndex !== null) {
      newConfigs[editingIndex] = form
    }
    setConfigs(newConfigs)
    setEditingIndex(null)
    window.electronAPI.saveApiConfigs(newConfigs, activeIndex)
  }

  const handleDelete = (index: number) => {
    if (configs.length <= 1) return
    const newConfigs = configs.filter((_, i) => i !== index)
    const newActive = activeIndex >= newConfigs.length ? newConfigs.length - 1 : activeIndex
    setConfigs(newConfigs)
    setActiveIndex(newActive)
    window.electronAPI.saveApiConfigs(newConfigs, newActive)
  }

  const handleSyncFromLocal = () => {
    window.electronAPI.detectLocalApiUrl().then((detected) => {
      setDetectedUrl(detected)
      if (detected.url && editingIndex !== null) {
        setForm((prev) => ({ ...prev, baseUrl: detected.url }))
      }
    })
  }

  const maskKey = (key: string) => {
    if (!key) return '(未设置)'
    if (key.length <= 8) return '****'
    return key.substring(0, 4) + '****' + key.substring(key.length - 4)
  }

  return (
    <div className="settings-overlay">
      <div className="settings-panel">
        <div className="settings-header">
          <h2>API 配置管理</h2>
          <button className="btn btn-small" onClick={onClose}>✕</button>
        </div>

        <div className="settings-content">
          <div className="detected-api">
            <div className="detected-api-label">本地 Claude Code API 地址:</div>
            <div className="detected-api-url">{detectedUrl.url || '(未检测到)'}</div>
            <div className="detected-api-source">来源: {detectedUrl.source}</div>
          </div>

          <div className="config-list">
            <div className="config-list-header">
              <span>配置列表</span>
              <button className="btn btn-small btn-primary" onClick={handleAdd}>+ 添加</button>
            </div>
            {configs.map((config, index) => (
              <div
                key={index}
                className={`config-item ${index === activeIndex ? 'active' : ''}`}
                onClick={() => handleSelect(index)}
              >
                <div className="config-item-info">
                  <div className="config-item-name">{config.name}</div>
                  <div className="config-item-detail">
                    {config.model} | {config.baseUrl || '(默认)'} | {maskKey(config.apiKey)}
                  </div>
                </div>
                <div className="config-item-actions">
                  <button className="btn btn-small" onClick={(e) => { e.stopPropagation(); handleEdit(index) }}>
                    编辑
                  </button>
                  {configs.length > 1 && (
                    <button className="btn btn-small btn-danger" onClick={(e) => { e.stopPropagation(); handleDelete(index) }}>
                      删除
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {editingIndex !== null && (
            <div className="config-form">
              <h3>{editingIndex === -1 ? '添加新配置' : '编辑配置'}</h3>
              <div className="form-group">
                <label>配置名称</label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="例如：我的 API"
                />
              </div>
              <div className="form-group">
                <label>API Key</label>
                <input
                  type="password"
                  value={form.apiKey}
                  onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
                  placeholder="输入 API Key..."
                />
              </div>
              <div className="form-group">
                <label>模型</label>
                <select
                  value={form.model}
                  onChange={(e) => setForm({ ...form, model: e.target.value })}
                >
                  <option value="mimo-v2.5-pro">MiMo V2.5 Pro</option>
                  <option value="claude-sonnet-4-6">Claude Sonnet 4.6</option>
                  <option value="claude-opus-4-7">Claude Opus 4.7</option>
                  <option value="claude-haiku-4-5-20251001">Claude Haiku 4.5</option>
                  <option value="claude-sonnet-4-20250514">Claude Sonnet 4 (旧)</option>
                  <option value="claude-opus-4-20250514">Claude Opus 4 (旧)</option>
                  <option value="claude-3-5-sonnet-20241022">Claude 3.5 Sonnet</option>
                  <option value="claude-3-5-haiku-20241022">Claude 3.5 Haiku</option>
                </select>
              </div>
              <div className="form-group">
                <label>
                  API Base URL
                  <button className="btn btn-small btn-secondary btn-sync" onClick={handleSyncFromLocal}>
                    从本地同步
                  </button>
                </label>
                <input
                  type="text"
                  value={form.baseUrl}
                  onChange={(e) => setForm({ ...form, baseUrl: e.target.value })}
                  placeholder="留空则自动检测本地 Claude Code 配置"
                />
                {detectedUrl.url && (
                  <div className="form-hint">检测到: {detectedUrl.url} ({detectedUrl.source})</div>
                )}
              </div>
              <div className="form-actions">
                <button className="btn btn-primary" onClick={handleSave}>保存</button>
                <button className="btn" onClick={() => setEditingIndex(null)}>取消</button>
              </div>
            </div>
          )}
        </div>

        <div className="settings-footer">
          <div className="settings-note">
            * API Key 仅存储在本地，不会上传到任何服务器<br />
            * 默认 API 端点: {DEFAULT_API_BASE_URL} (MiMo V2.5 Pro)<br />
            * 留空 Base URL 时，启动 Claude Code 会自动使用本地检测到的地址
          </div>
        </div>
      </div>
    </div>
  )
}
