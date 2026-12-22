import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import type {
  AdminStorageResponse,
  StorageBackendStats,
  StorageDriver,
  StorageProbeResult,
  StorageSettings,
} from '../lib/protocol';

interface AdminStorageTabProps {
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

const DRIVER_LABELS: Record<StorageDriver, string> = {
  local: '本地存储',
  aliyun_oss: '阿里云 OSS',
  s3: 'S3 兼容',
};

const OSS_REGION_PRESETS: { value: string; label: string }[] = [
  { value: 'oss-cn-hangzhou', label: '华东 1（杭州） · oss-cn-hangzhou' },
  { value: 'oss-cn-shanghai', label: '华东 2（上海） · oss-cn-shanghai' },
  { value: 'oss-cn-beijing', label: '华北 2（北京） · oss-cn-beijing' },
  { value: 'oss-cn-shenzhen', label: '华南 1（深圳） · oss-cn-shenzhen' },
  { value: 'oss-cn-chengdu', label: '西南 1（成都） · oss-cn-chengdu' },
  { value: 'oss-cn-hongkong', label: '中国香港 · oss-cn-hongkong' },
  { value: 'oss-ap-southeast-1', label: '新加坡 · oss-ap-southeast-1' },
];

const S3_PRESETS: {
  id: string;
  label: string;
  endpoint: string;
  region: string;
  forcePathStyle: boolean;
  hint: string;
}[] = [
  {
    id: 'aws',
    label: 'AWS S3',
    endpoint: '',
    region: 'us-east-1',
    forcePathStyle: false,
    hint: '留空 Endpoint 由 SDK 按 Region 自动推导，通常关闭 Path-Style。',
  },
  {
    id: 'r2',
    label: 'Cloudflare R2',
    endpoint: 'https://<account-id>.r2.cloudflarestorage.com',
    region: 'auto',
    forcePathStyle: false,
    hint: '将 <account-id> 替换为 Cloudflare 账户 ID，Region 填 auto。',
  },
  {
    id: 'minio',
    label: 'MinIO',
    endpoint: 'http://127.0.0.1:9000',
    region: 'us-east-1',
    forcePathStyle: true,
    hint: '自建 MinIO 通常需要开启 Force Path Style。',
  },
  {
    id: 'cos',
    label: '腾讯云 COS',
    endpoint: 'https://cos.ap-guangzhou.myqcloud.com',
    region: 'ap-guangzhou',
    forcePathStyle: false,
    hint: '按实际地域修改 ap-guangzhou，默认使用 Virtual-Hosted Style。',
  },
];

const OSS_CORS_JSON = JSON.stringify(
  [
    {
      AllowedOrigin: ['https://your-web-domain.example'],
      AllowedMethod: ['GET', 'HEAD', 'PUT', 'POST'],
      AllowedHeader: ['Content-Type', 'Content-Length', 'Authorization', 'x-oss-*'],
      ExposeHeader: ['ETag'],
      MaxAgeSeconds: 3600,
    },
  ],
  null,
  2,
);

const S3_CORS_JSON = JSON.stringify(
  [
    {
      AllowedOrigins: ['https://your-web-domain.example'],
      AllowedMethods: ['GET', 'HEAD', 'PUT', 'POST'],
      AllowedHeaders: ['Content-Type', 'Content-Length', 'Authorization', 'x-amz-*'],
      ExposeHeaders: ['ETag'],
      MaxAgeSeconds: 3600,
    },
  ],
  null,
  2,
);

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function normalizeDraft(raw: StorageSettings): StorageSettings {
  return {
    driver: raw.driver || 'local',
    directUpload: Boolean(raw.directUpload),
    maxUploadMb: Number(raw.maxUploadMb || 25),
    allowedExtensions: Array.isArray(raw.allowedExtensions) ? raw.allowedExtensions : [],
    presignUploadTtlSec: Number(raw.presignUploadTtlSec || 300),
    presignDownloadTtlSec: Number(raw.presignDownloadTtlSec || 300),
    requireAuthDownload: raw.requireAuthDownload !== false,
    orphanCleanupHours: Number(raw.orphanCleanupHours || 24),
    local: {
      dir: raw.local?.dir || 'data/uploads',
    },
    aliyunOss: {
      region: raw.aliyunOss?.region || 'oss-cn-hangzhou',
      endpoint: raw.aliyunOss?.endpoint || '',
      bucket: raw.aliyunOss?.bucket || '',
      accessKeyId: raw.aliyunOss?.accessKeyId || '',
      accessKeySecret: '',
      clearAccessKeySecret: false,
      hasAccessKeySecret: Boolean(raw.aliyunOss?.hasAccessKeySecret),
      accessKeySecretMasked: raw.aliyunOss?.accessKeySecretMasked || '',
      uploadMode: raw.aliyunOss?.uploadMode === 'post' ? 'post' : 'put',
      keyPrefix: raw.aliyunOss?.keyPrefix ?? 'rushhush/',
      publicBaseUrl: raw.aliyunOss?.publicBaseUrl || '',
      imageProcessStyle: raw.aliyunOss?.imageProcessStyle ?? 'x-oss-process=image/resize,w_480,m_lfit',
    },
    s3: {
      endpoint: raw.s3?.endpoint || '',
      region: raw.s3?.region || 'auto',
      bucket: raw.s3?.bucket || '',
      accessKeyId: raw.s3?.accessKeyId || '',
      secretAccessKey: '',
      clearSecretAccessKey: false,
      hasSecretAccessKey: Boolean(raw.s3?.hasSecretAccessKey),
      secretAccessKeyMasked: raw.s3?.secretAccessKeyMasked || '',
      forcePathStyle: Boolean(raw.s3?.forcePathStyle),
      keyPrefix: raw.s3?.keyPrefix ?? 'rushhush/',
      publicBaseUrl: raw.s3?.publicBaseUrl || '',
      imageProcessStyle: raw.s3?.imageProcessStyle || '',
    },
  };
}

function buildSubmitPayload(draft: StorageSettings, extensionsText: string): StorageSettings {
  const allowedExtensions = Array.from(
    new Set(
      extensionsText
        .split(/[\s,;，；]+/)
        .map((s) => s.trim().replace(/^\./, '').toLowerCase())
        .filter(Boolean),
    ),
  );
  const ossSecret = (draft.aliyunOss.accessKeySecret || '').trim();
  const s3Secret = (draft.s3.secretAccessKey || '').trim();

  return {
    driver: draft.driver,
    directUpload: draft.directUpload,
    maxUploadMb: Math.max(1, Number(draft.maxUploadMb) || 25),
    allowedExtensions,
    presignUploadTtlSec: Math.max(30, Number(draft.presignUploadTtlSec) || 300),
    presignDownloadTtlSec: Math.max(30, Number(draft.presignDownloadTtlSec) || 300),
    requireAuthDownload: draft.requireAuthDownload,
    orphanCleanupHours: Math.max(1, Number(draft.orphanCleanupHours) || 24),
    local: {
      dir: draft.local.dir.trim() || 'data/uploads',
    },
    aliyunOss: {
      region: draft.aliyunOss.region.trim(),
      endpoint: draft.aliyunOss.endpoint.trim(),
      bucket: draft.aliyunOss.bucket.trim(),
      accessKeyId: draft.aliyunOss.accessKeyId.trim(),
      ...(ossSecret ? { accessKeySecret: ossSecret } : {}),
      ...(draft.aliyunOss.clearAccessKeySecret && !ossSecret ? { clearAccessKeySecret: true } : {}),
      uploadMode: draft.aliyunOss.uploadMode === 'post' ? 'post' : 'put',
      keyPrefix: draft.aliyunOss.keyPrefix.trim(),
      publicBaseUrl: draft.aliyunOss.publicBaseUrl.trim(),
      imageProcessStyle: draft.aliyunOss.imageProcessStyle.trim(),
    },
    s3: {
      endpoint: draft.s3.endpoint.trim(),
      region: draft.s3.region.trim(),
      bucket: draft.s3.bucket.trim(),
      accessKeyId: draft.s3.accessKeyId.trim(),
      ...(s3Secret ? { secretAccessKey: s3Secret } : {}),
      ...(draft.s3.clearSecretAccessKey && !s3Secret ? { clearSecretAccessKey: true } : {}),
      forcePathStyle: draft.s3.forcePathStyle,
      keyPrefix: draft.s3.keyPrefix.trim(),
      publicBaseUrl: draft.s3.publicBaseUrl.trim(),
      imageProcessStyle: draft.s3.imageProcessStyle.trim(),
    },
  };
}

export function AdminStorageTab({ onSuccess, onError }: AdminStorageTabProps) {
  const [loading, setLoading] = useState(true);
  const [locked, setLocked] = useState(false);
  const [availableDrivers, setAvailableDrivers] = useState<StorageDriver[]>(['local', 'aliyun_oss', 's3']);
  const [liveDriver, setLiveDriver] = useState<StorageDriver>('local');
  const [stats, setStats] = useState<Partial<Record<StorageDriver, StorageBackendStats>>>({});
  const [draft, setDraft] = useState<StorageSettings | null>(null);
  const [extensionsText, setExtensionsText] = useState('');
  const [editorTab, setEditorTab] = useState<StorageDriver>('local');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [probe, setProbe] = useState<StorageProbeResult | null>(null);
  const [s3Hint, setS3Hint] = useState('');
  const [copiedKey, setCopiedKey] = useState<'oss' | 's3' | null>(null);

  function applyResponse(res: AdminStorageResponse, keepEditorTab = false) {
    const normalized = normalizeDraft(res.settings);
    setLocked(Boolean(res.locked));
    setAvailableDrivers(
      res.availableDrivers && res.availableDrivers.length > 0
        ? res.availableDrivers
        : ['local', 'aliyun_oss', 's3'],
    );
    setLiveDriver(normalized.driver);
    setStats(res.stats || {});
    setDraft(normalized);
    setExtensionsText(normalized.allowedExtensions.join(', '));
    if (!keepEditorTab) {
      setEditorTab(normalized.driver);
    }
  }

  useEffect(() => {
    let alive = true;
    setLoading(true);
    void api
      .adminGetStorage()
      .then((res) => {
        if (alive) applyResponse(res, false);
      })
      .catch((e) => {
        if (alive) onError(e instanceof Error ? e.message : '加载存储配置失败');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  async function copyText(text: string, key: 'oss' | 's3') {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1800);
    } catch {
      onError('无法访问剪贴板，请手动复制模板 JSON');
    }
  }

  async function handleTestConnection() {
    if (!draft) return;
    setTesting(true);
    onError('');
    try {
      const payload = buildSubmitPayload(draft, extensionsText);
      const res = await api.adminTestStorage(payload, editorTab);
      setProbe(res);
      if (res.ok) {
        onSuccess(`连通性测试通过（${DRIVER_LABELS[res.driver] || res.driver}，耗时 ${res.latencyMs} ms）。`);
      } else {
        onError(res.error || `连通性测试失败（${DRIVER_LABELS[res.driver] || res.driver}）`);
      }
    } catch (e) {
      onError(e instanceof Error ? e.message : '执行连通性测试失败');
    } finally {
      setTesting(false);
    }
  }

  async function handleSave() {
    if (!draft || locked) return;
    setSaving(true);
    onError('');
    try {
      const payload = buildSubmitPayload(draft, extensionsText);
      const res = await api.adminUpdateStorage(payload);
      if (res && res.settings) {
        applyResponse(res, true);
      } else {
        const refreshed = await api.adminGetStorage();
        applyResponse(refreshed, true);
      }
      onSuccess(`存储配置已保存并热生效（当前写入后端：${DRIVER_LABELS[payload.driver]}）。`);
    } catch (e) {
      onError(e instanceof Error ? e.message : '保存存储配置失败');
    } finally {
      setSaving(false);
    }
  }

  async function handleCleanup() {
    setCleaning(true);
    onError('');
    try {
      const res = await api.adminCleanupStorage();
      onSuccess(`已清理 ${res.deletedCount} 个孤儿附件，释放 ${formatBytes(res.freedBytes)}。`);
      const refreshed = await api.adminGetStorage();
      setStats(refreshed.stats || {});
    } catch (e) {
      onError(e instanceof Error ? e.message : '清理孤儿附件失败');
    } finally {
      setCleaning(false);
    }
  }

  if (loading || !draft) {
    return (
      <div className="card" style={{ color: 'var(--text-secondary)', fontSize: 13 }}>
        {loading ? '正在加载存储后端配置...' : '未能读取存储配置，请检查服务端状态。'}
      </div>
    );
  }

  const drivers: StorageDriver[] = ['local', 'aliyun_oss', 's3'].filter((d) =>
    availableDrivers.includes(d as StorageDriver),
  ) as StorageDriver[];
  const ossRegionPresetMatch = OSS_REGION_PRESETS.some((p) => p.value === draft.aliyunOss.region);
  const derivedOssEndpoint = draft.aliyunOss.region.trim()
    ? `https://${draft.aliyunOss.region.trim()}.aliyuncs.com`
    : 'https://oss-cn-hangzhou.aliyuncs.com';
  const hasSvgExt = extensionsText
    .split(/[\s,;，；]+/)
    .some((s) => s.trim().replace(/^\./, '').toLowerCase() === 'svg');

  return (
    <>
      <div className="storage-topbar">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h1 style={{ margin: 0, fontSize: 22 }}>文件与对象存储</h1>
            <span className={`pill ${liveDriver === 'local' ? 'pill-sfu' : 'pill-p2p'}`}>
              生效中：{DRIVER_LABELS[liveDriver]}
            </span>
            {draft.driver !== liveDriver && (
              <span className="pill pill-relay">
                待保存切换 → {DRIVER_LABELS[draft.driver]}
              </span>
            )}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
            支持本地存储、阿里云 OSS 与 S3 兼容对象存储热切换；历史各后端附件按元数据自动路由读取。
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
          <button
            type="button"
            className="btn"
            disabled={testing}
            onClick={() => void handleTestConnection()}
          >
            {testing ? '测试中...' : `测试连接 (${DRIVER_LABELS[editorTab]})`}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={locked || saving}
            title={locked ? '已由环境变量 RUSHHUSH_STORAGE_LOCKED=true 锁定为只读' : '校验并原子热切换'}
            onClick={() => void handleSave()}
          >
            {saving ? '保存中...' : '保存并生效'}
          </button>
        </div>
      </div>

      {locked && (
        <div className="notice" style={{ borderColor: 'var(--status-relay)', background: 'var(--status-relay-soft)', color: 'var(--status-relay)' }}>
          <span>当前存储配置已由环境变量 <strong>RUSHHUSH_STORAGE_LOCKED=true</strong> 锁定为只读，以 config.yaml 与环境变量为准（仅可测试连接，禁止保存修改）。</span>
        </div>
      )}

      <div className="storage-stats-grid">
        {drivers.map((drv) => {
          const st = stats[drv] || { count: 0, bytes: 0 };
          const isLive = liveDriver === drv;
          return (
            <div key={drv} className={`card storage-stat-card ${isLive ? 'is-live' : ''}`}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
                  {DRIVER_LABELS[drv]} <span className="mono" style={{ fontSize: 10, color: 'var(--text-muted)' }}>({drv})</span>
                </span>
                {isLive && <span className="pill pill-p2p" style={{ padding: '1px 6px', fontSize: 10 }}>当前写入</span>}
              </div>
              <div className="storage-stat-metrics mono">
                <div>
                  <span style={{ fontSize: 22, fontWeight: 700, color: 'var(--text-primary)' }}>{st.count}</span>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 5 }}>个附件</span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{formatBytes(st.bytes)}</div>
              </div>
            </div>
          );
        })}
      </div>

      {probe && (
        <div className={`card storage-probe-card ${probe.ok ? 'ok' : 'fail'}`}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className={`pill ${probe.ok ? 'pill-p2p' : 'pill-danger'}`}>
                {probe.ok ? '探测通过' : '探测失败'}
              </span>
              <strong style={{ fontSize: 13 }}>{DRIVER_LABELS[probe.driver] || probe.driver}</strong>
              <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                耗时 {probe.latencyMs} ms
              </span>
            </div>
            <button type="button" className="btn" style={{ padding: '2px 8px', fontSize: 11 }} onClick={() => setProbe(null)}>
              关闭
            </button>
          </div>

          <div className="storage-probe-checks">
            {(['write', 'stat', 'presign', 'delete'] as const).map((k) => {
              const passed = Boolean(probe.checks?.[k]);
              return (
                <div key={k} className={`storage-check-chip mono ${passed ? 'ok' : 'fail'}`}>
                  <span>{passed ? '✓' : '×'}</span>
                  <span>{k}</span>
                </div>
              );
            })}
          </div>

          {probe.error && (
            <div className="storage-probe-error mono">{probe.error}</div>
          )}

          {probe.warnings && probe.warnings.length > 0 && (
            <ul className="storage-probe-warnings">
              {probe.warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="storage-editor-head">
          <div className="seg" style={{ width: 'auto' }}>
            {drivers.map((drv) => (
              <button
                key={drv}
                type="button"
                className={editorTab === drv ? 'active' : ''}
                onClick={() => setEditorTab(drv)}
              >
                {DRIVER_LABELS[drv]}
                {draft.driver === drv ? ' · 已选' : ''}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {draft.driver === editorTab ? (
              <span className="pill pill-p2p">已选为当前写入后端</span>
            ) : (
              <button
                type="button"
                className="btn btn-p2p"
                disabled={locked}
                style={{ padding: '5px 12px' }}
                onClick={() => setDraft({ ...draft, driver: editorTab })}
              >
                设为当前写入后端
              </button>
            )}
          </div>
        </div>

        {editorTab === 'local' && (
          <div className="storage-form-grid">
            <label className="field-label" style={{ gridColumn: '1 / -1' }}>
              本地存储目录（local.dir）
              <input
                className="input mono"
                disabled={locked}
                value={draft.local.dir}
                onChange={(e) => setDraft({ ...draft, local: { ...draft.local, dir: e.target.value } })}
                placeholder="data/uploads"
              />
            </label>
            <div className="storage-info-banner" style={{ gridColumn: '1 / -1' }}>
              本地存储固定通过服务端中转上传与流式下载（<span className="mono">mode: &quot;proxy&quot;</span>），无需额外凭证或 CORS 配置，适合零配置自托管部署。
            </div>
          </div>
        )}

        {editorTab === 'aliyun_oss' && (
          <div className="storage-form-grid">
            <label className="field-label">
              地域预设（Region）
              <select
                className="input"
                disabled={locked}
                value={ossRegionPresetMatch ? draft.aliyunOss.region : '__custom__'}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === '__custom__') return;
                  setDraft({ ...draft, aliyunOss: { ...draft.aliyunOss, region: val } });
                }}
              >
                {OSS_REGION_PRESETS.map((p) => (
                  <option key={p.value} value={p.value}>{p.label}</option>
                ))}
                <option value="__custom__">自定义地域...</option>
              </select>
            </label>
            <label className="field-label">
              Region ID（可自定义）
              <input
                className="input mono"
                disabled={locked}
                value={draft.aliyunOss.region}
                onChange={(e) => setDraft({ ...draft, aliyunOss: { ...draft.aliyunOss, region: e.target.value } })}
                placeholder="oss-cn-hangzhou"
              />
            </label>
            <label className="field-label">
              Endpoint（可选覆盖）
              <input
                className="input mono"
                disabled={locked}
                value={draft.aliyunOss.endpoint}
                onChange={(e) => setDraft({ ...draft, aliyunOss: { ...draft.aliyunOss, endpoint: e.target.value } })}
                placeholder={`留空自动推导：${derivedOssEndpoint}`}
              />
            </label>
            <label className="field-label">
              Bucket 名称
              <input
                className="input mono"
                disabled={locked}
                value={draft.aliyunOss.bucket}
                onChange={(e) => setDraft({ ...draft, aliyunOss: { ...draft.aliyunOss, bucket: e.target.value } })}
                placeholder="my-rushhush-bucket"
              />
            </label>
            <label className="field-label">
              AccessKey ID
              <input
                className="input mono"
                disabled={locked}
                value={draft.aliyunOss.accessKeyId}
                onChange={(e) => setDraft({ ...draft, aliyunOss: { ...draft.aliyunOss, accessKeyId: e.target.value } })}
                placeholder="LTAI5t..."
              />
            </label>
            <div className="field-label">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>AccessKey Secret</span>
                {draft.aliyunOss.hasAccessKeySecret && (
                  <label className="inline-check" style={{ fontSize: 11 }}>
                    <input
                      type="checkbox"
                      disabled={locked}
                      checked={Boolean(draft.aliyunOss.clearAccessKeySecret)}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          aliyunOss: {
                            ...draft.aliyunOss,
                            clearAccessKeySecret: e.target.checked,
                            ...(e.target.checked ? { accessKeySecret: '' } : {}),
                          },
                        })
                      }
                    />
                    <span>清空已保存密钥</span>
                  </label>
                )}
              </div>
              <input
                className="input mono"
                type="password"
                autoComplete="new-password"
                disabled={locked}
                value={draft.aliyunOss.accessKeySecret || ''}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    aliyunOss: {
                      ...draft.aliyunOss,
                      accessKeySecret: e.target.value,
                      clearAccessKeySecret: false,
                    },
                  })
                }
                placeholder={
                  draft.aliyunOss.hasAccessKeySecret && !draft.aliyunOss.clearAccessKeySecret
                    ? `已配置 (${draft.aliyunOss.accessKeySecretMasked || '****'})，留空保持不变`
                    : '请输入 RAM 子账号 AccessKey Secret'
                }
              />
            </div>
            <label className="field-label">
              直传方式（Upload Mode）
              <select
                className="input"
                disabled={locked}
                value={draft.aliyunOss.uploadMode}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    aliyunOss: { ...draft.aliyunOss, uploadMode: e.target.value === 'post' ? 'post' : 'put' },
                  })
                }
              >
                <option value="put">PUT 预签名（通用推荐）</option>
                <option value="post">POST PostObject Policy（表单直传）</option>
              </select>
            </label>
            <label className="field-label">
              对象前缀（Key Prefix）
              <input
                className="input mono"
                disabled={locked}
                value={draft.aliyunOss.keyPrefix}
                onChange={(e) => setDraft({ ...draft, aliyunOss: { ...draft.aliyunOss, keyPrefix: e.target.value } })}
                placeholder="rushhush/"
              />
            </label>
            <label className="field-label">
              自定义域名 / CDN（Public Base URL，可选）
              <input
                className="input mono"
                disabled={locked}
                value={draft.aliyunOss.publicBaseUrl}
                onChange={(e) => setDraft({ ...draft, aliyunOss: { ...draft.aliyunOss, publicBaseUrl: e.target.value } })}
                placeholder="https://cdn.example.com"
              />
            </label>
            <label className="field-label">
              缩略图样式（Image Process Style）
              <input
                className="input mono"
                disabled={locked}
                value={draft.aliyunOss.imageProcessStyle}
                onChange={(e) => setDraft({ ...draft, aliyunOss: { ...draft.aliyunOss, imageProcessStyle: e.target.value } })}
                placeholder="x-oss-process=image/resize,w_480,m_lfit"
              />
            </label>

            <details className="storage-cors-details" style={{ gridColumn: '1 / -1' }}>
              <summary>一键复制阿里云 OSS CORS 配置（Web 端直传必需）</summary>
              <div className="storage-cors-body">
                <pre className="mono">{OSS_CORS_JSON}</pre>
                <button type="button" className="btn" onClick={() => void copyText(OSS_CORS_JSON, 'oss')}>
                  {copiedKey === 'oss' ? '已复制 ✓' : '复制 OSS CORS JSON'}
                </button>
              </div>
            </details>
          </div>
        )}

        {editorTab === 's3' && (
          <div className="storage-form-grid">
            <div style={{ gridColumn: '1 / -1', display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>快捷预设（填充推荐 Endpoint / Region / Path-Style）</span>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {S3_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="btn"
                    disabled={locked}
                    style={{ padding: '5px 12px' }}
                    onClick={() => {
                      setDraft({
                        ...draft,
                        s3: {
                          ...draft.s3,
                          endpoint: preset.endpoint,
                          region: preset.region,
                          forcePathStyle: preset.forcePathStyle,
                        },
                      });
                      setS3Hint(preset.hint);
                    }}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              {s3Hint && <div style={{ fontSize: 11, color: 'var(--accent-sfu)' }}>{s3Hint}</div>}
            </div>

            <label className="field-label">
              Endpoint
              <input
                className="input mono"
                disabled={locked}
                value={draft.s3.endpoint}
                onChange={(e) => setDraft({ ...draft, s3: { ...draft.s3, endpoint: e.target.value } })}
                placeholder="https://<id>.r2.cloudflarestorage.com / http://127.0.0.1:9000"
              />
            </label>
            <label className="field-label">
              Region
              <input
                className="input mono"
                disabled={locked}
                value={draft.s3.region}
                onChange={(e) => setDraft({ ...draft, s3: { ...draft.s3, region: e.target.value } })}
                placeholder="auto / us-east-1 / ap-guangzhou"
              />
            </label>
            <label className="field-label">
              Bucket 名称
              <input
                className="input mono"
                disabled={locked}
                value={draft.s3.bucket}
                onChange={(e) => setDraft({ ...draft, s3: { ...draft.s3, bucket: e.target.value } })}
                placeholder="rushhush-media"
              />
            </label>
            <label className="field-label">
              对象前缀（Key Prefix）
              <input
                className="input mono"
                disabled={locked}
                value={draft.s3.keyPrefix}
                onChange={(e) => setDraft({ ...draft, s3: { ...draft.s3, keyPrefix: e.target.value } })}
                placeholder="rushhush/"
              />
            </label>
            <label className="field-label">
              Access Key ID
              <input
                className="input mono"
                disabled={locked}
                value={draft.s3.accessKeyId}
                onChange={(e) => setDraft({ ...draft, s3: { ...draft.s3, accessKeyId: e.target.value } })}
                placeholder="AKIA... / R2 Access Key"
              />
            </label>
            <div className="field-label">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>Secret Access Key</span>
                {draft.s3.hasSecretAccessKey && (
                  <label className="inline-check" style={{ fontSize: 11 }}>
                    <input
                      type="checkbox"
                      disabled={locked}
                      checked={Boolean(draft.s3.clearSecretAccessKey)}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          s3: {
                            ...draft.s3,
                            clearSecretAccessKey: e.target.checked,
                            ...(e.target.checked ? { secretAccessKey: '' } : {}),
                          },
                        })
                      }
                    />
                    <span>清空已保存密钥</span>
                  </label>
                )}
              </div>
              <input
                className="input mono"
                type="password"
                autoComplete="new-password"
                disabled={locked}
                value={draft.s3.secretAccessKey || ''}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    s3: {
                      ...draft.s3,
                      secretAccessKey: e.target.value,
                      clearSecretAccessKey: false,
                    },
                  })
                }
                placeholder={
                  draft.s3.hasSecretAccessKey && !draft.s3.clearSecretAccessKey
                    ? `已配置 (${draft.s3.secretAccessKeyMasked || '****'})，留空保持不变`
                    : '请输入 Secret Access Key'
                }
              />
            </div>

            <label className="inline-switch-row" style={{ gridColumn: '1 / -1' }}>
              <div>
                <div style={{ fontSize: 13 }}>Force Path Style（路径风格访问）</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>MinIO / 自建 Ceph RGW 通常需开启；AWS S3 / Cloudflare R2 / 腾讯云 COS 通常关闭。</div>
              </div>
              <input
                type="checkbox"
                disabled={locked}
                checked={draft.s3.forcePathStyle}
                onChange={(e) => setDraft({ ...draft, s3: { ...draft.s3, forcePathStyle: e.target.checked } })}
              />
            </label>

            <label className="field-label">
              自定义域名 / CDN（Public Base URL，可选）
              <input
                className="input mono"
                disabled={locked}
                value={draft.s3.publicBaseUrl}
                onChange={(e) => setDraft({ ...draft, s3: { ...draft.s3, publicBaseUrl: e.target.value } })}
                placeholder="https://files.example.com"
              />
            </label>
            <label className="field-label">
              缩略图样式（Image Process Style，可选）
              <input
                className="input mono"
                disabled={locked}
                value={draft.s3.imageProcessStyle}
                onChange={(e) => setDraft({ ...draft, s3: { ...draft.s3, imageProcessStyle: e.target.value } })}
                placeholder="可选，如 COS imageMogr2 参数"
              />
            </label>

            <details className="storage-cors-details" style={{ gridColumn: '1 / -1' }}>
              <summary>一键复制 S3 CORS 配置（Web 端直传必需）</summary>
              <div className="storage-cors-body">
                <pre className="mono">{S3_CORS_JSON}</pre>
                <button type="button" className="btn" onClick={() => void copyText(S3_CORS_JSON, 's3')}>
                  {copiedKey === 's3' ? '已复制 ✓' : '复制 S3 CORS JSON'}
                </button>
              </div>
            </details>
          </div>
        )}
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 600 }}>通用上传与安全策略</div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
              控制直传分流、单文件上限、扩展名白名单、预签名 TTL 与孤儿附件自动清理。
            </div>
          </div>
          <button
            type="button"
            className="btn"
            disabled={cleaning}
            onClick={() => void handleCleanup()}
          >
            {cleaning ? '清理中...' : '立即清理孤儿附件'}
          </button>
        </div>

        <label className="inline-switch-row" style={draft.driver === 'local' ? { opacity: 0.65 } : undefined}>
          <div>
            <div style={{ fontSize: 13 }}>启用客户端直传对象存储（directUpload）</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              {draft.driver === 'local'
                ? '当前已选后端为 local（本地存储），不支持直传，将固定走服务端中转。'
                : '关闭后所有附件均经服务端流式中转；开启后客户端使用预签名 URL 直传云端。'}
            </div>
          </div>
          <input
            type="checkbox"
            disabled={locked || draft.driver === 'local'}
            checked={draft.driver === 'local' ? false : draft.directUpload}
            onChange={(e) => setDraft({ ...draft, directUpload: e.target.checked })}
          />
        </label>

        <label className="inline-switch-row">
          <div>
            <div style={{ fontSize: 13 }}>下载附件要求登录鉴权（requireAuthDownload）</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>推荐保持开启，防止附件逻辑 URL 被匿名枚举访问。</div>
          </div>
          <input
            type="checkbox"
            disabled={locked}
            checked={draft.requireAuthDownload}
            onChange={(e) => setDraft({ ...draft, requireAuthDownload: e.target.checked })}
          />
        </label>

        <div className="storage-policy-grid">
          <label className="field-label">
            单文件大小上限（MB）
            <input
              className="input mono"
              type="number"
              min={1}
              max={1024}
              disabled={locked}
              value={draft.maxUploadMb}
              onChange={(e) => setDraft({ ...draft, maxUploadMb: Number(e.target.value) })}
            />
          </label>
          <label className="field-label">
            上传预签名有效期（秒）
            <input
              className="input mono"
              type="number"
              min={30}
              max={3600}
              disabled={locked}
              value={draft.presignUploadTtlSec}
              onChange={(e) => setDraft({ ...draft, presignUploadTtlSec: Number(e.target.value) })}
            />
          </label>
          <label className="field-label">
            下载预签名有效期（秒）
            <input
              className="input mono"
              type="number"
              min={30}
              max={3600}
              disabled={locked}
              value={draft.presignDownloadTtlSec}
              onChange={(e) => setDraft({ ...draft, presignDownloadTtlSec: Number(e.target.value) })}
            />
          </label>
          <label className="field-label">
            孤儿附件清理阈值（小时）
            <input
              className="input mono"
              type="number"
              min={1}
              max={720}
              disabled={locked}
              value={draft.orphanCleanupHours}
              onChange={(e) => setDraft({ ...draft, orphanCleanupHours: Number(e.target.value) })}
            />
          </label>
        </div>

        <label className="field-label">
          允许的扩展名白名单（逗号或空格分隔，统一小写；默认禁止 svg 防 XSS）
          <input
            className="input mono"
            disabled={locked}
            value={extensionsText}
            onChange={(e) => setExtensionsText(e.target.value)}
            placeholder="png, jpg, jpeg, gif, webp, txt, pdf, zip"
          />
          {hasSvgExt && (
            <span className="error-text">安全提醒：不建议允许 svg 扩展名，以防范存储型 XSS 风险。</span>
          )}
        </label>
      </div>
    </>
  );
}
