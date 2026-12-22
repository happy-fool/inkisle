import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import jsQR from 'jsqr';
import {
  Camera,
  ImageUp,
  RefreshCw,
  SwitchCamera,
  X,
} from 'lucide-react';
import {
  INK_MODAL_ANIMATE,
  INK_MODAL_EXIT,
  INK_MODAL_INITIAL,
  INK_MODAL_TRANSITION,
} from '@/lib/motion';
import { parsePairingCode } from '@/stores/syncStore';

interface QrScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDecoded: (raw: string) => void;
  onPickGalleryImage: () => void;
}

const MAX_SCAN_EDGE = 640;
const SCAN_INTERVAL_MS = 160;

export function QrScannerModal({
  open,
  onClose,
  onDecoded,
  onPickGalleryImage,
}: QrScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const decodedOnceRef = useRef(false);

  const [status, setStatus] = useState<'starting' | 'scanning' | 'error'>('starting');
  const [errorText, setErrorText] = useState('');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [deviceIds, setDeviceIds] = useState<string[]>([]);
  const [deviceIdx, setDeviceIdx] = useState<number>(-1);
  const [retryNonce, setRetryNonce] = useState(0);

  const stopTracks = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    if (!open) {
      stopTracks();
      decodedOnceRef.current = false;
      return;
    }

    let cancelled = false;
    decodedOnceRef.current = false;
    setStatus('starting');
    setErrorText('');

    const startCamera = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus('error');
        setErrorText('当前运行环境不支持直接调用摄像头，请使用下方「相册识别二维码」或粘贴连接码。');
        return;
      }

      stopTracks();

      const pickedDeviceId =
        deviceIdx >= 0 && deviceIds[deviceIdx] ? deviceIds[deviceIdx] : undefined;

      const attempts: MediaStreamConstraints[] = pickedDeviceId
        ? [
            {
              video: {
                deviceId: { exact: pickedDeviceId },
                width: { ideal: 1280 },
                height: { ideal: 720 },
              },
              audio: false,
            },
            { video: true, audio: false },
          ]
        : [
            {
              video: {
                facingMode: { ideal: facingMode },
                width: { ideal: 1280 },
                height: { ideal: 720 },
              },
              audio: false,
            },
            { video: { facingMode }, audio: false },
            { video: true, audio: false },
          ];

      let stream: MediaStream | null = null;
      let lastErr: unknown = null;
      for (const constraints of attempts) {
        try {
          stream = await navigator.mediaDevices.getUserMedia(constraints);
          break;
        } catch (err) {
          lastErr = err;
        }
      }

      if (cancelled) {
        stream?.getTracks().forEach((t) => t.stop());
        return;
      }

      if (!stream) {
        setStatus('error');
        const detail =
          lastErr instanceof Error ? lastErr.message : String(lastErr ?? '');
        setErrorText(
          detail
            ? `无法开启摄像头（${detail}）。请确认已授予 InkIsle 相机权限，或改用「相册识别二维码」。`
            : '未能获取摄像头权限，请确认系统设置中已允许 InkIsle 使用相机，或改用「相册识别二维码」。',
        );
        return;
      }

      streamRef.current = stream;

      // 枚举可用摄像头列表，支持多摄手机/平板一键切换清晰镜头
      if (navigator.mediaDevices.enumerateDevices) {
        try {
          const all = await navigator.mediaDevices.enumerateDevices();
          const cams = all
            .filter((d) => d.kind === 'videoinput' && d.deviceId)
            .map((d) => d.deviceId);
          if (!cancelled && cams.length > 0) {
            setDeviceIds(cams);
          }
        } catch {
          // 忽略枚举异常
        }
      }

      const video = videoRef.current;
      if (!video) {
        stopTracks();
        return;
      }
      video.srcObject = stream;
      try {
        await video.play();
      } catch {
        // 部分 WebView 在 metadata 就绪后自动播放
      }

      if (cancelled) {
        stopTracks();
        return;
      }
      setStatus('scanning');

      // 定时采样（160ms + 限宽 640px + 支持暗色反相二维码），避免阻塞安卓 WebView 主线程
      timerRef.current = setInterval(() => {
        if (decodedOnceRef.current) return;
        const v = videoRef.current;
        const canvas = canvasRef.current;
        if (!v || !canvas || v.readyState < 2 || v.videoWidth <= 0) return;

        const scale = Math.min(1, MAX_SCAN_EDGE / Math.max(v.videoWidth, v.videoHeight));
        const w = Math.max(1, Math.round(v.videoWidth * scale));
        const h = Math.max(1, Math.round(v.videoHeight * scale));
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;
        ctx.drawImage(v, 0, 0, w, h);
        const imgData = ctx.getImageData(0, 0, w, h);
        const decoded = jsQR(imgData.data, imgData.width, imgData.height, {
          inversionAttempts: 'attemptBoth',
        });
        if (decoded?.data && parsePairingCode(decoded.data)) {
          decodedOnceRef.current = true;
          stopTracks();
          onDecoded(decoded.data);
          onClose();
        }
      }, SCAN_INTERVAL_MS);
    };

    void startCamera();

    return () => {
      cancelled = true;
      stopTracks();
    };
  }, [open, facingMode, deviceIdx, deviceIds.length, retryNonce, onClose, onDecoded, stopTracks]);

  const handleSwitchCamera = () => {
    if (deviceIds.length > 1) {
      setDeviceIdx((prev) => (prev < 0 ? 1 : (prev + 1) % deviceIds.length));
    } else {
      setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
    }
  };

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          key="inkisle-qr-scanner-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.14 } }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 backdrop-blur-sm"
          style={{ backgroundColor: 'var(--backdrop-scrim)' }}
        >
          <motion.div
            initial={INK_MODAL_INITIAL}
            animate={INK_MODAL_ANIMATE}
            exit={INK_MODAL_EXIT}
            transition={INK_MODAL_TRANSITION}
            onClick={(e) => e.stopPropagation()}
            className="flex w-full max-w-[440px] flex-col overflow-hidden rounded-[22px] p-4 sm:p-5"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-strong)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Camera
                  className="h-4 w-4"
                  style={{ color: 'var(--color-loc)' }}
                />
                <h4
                  className="font-serif-literary m-0 text-[16px] font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  扫码配对 InkIsle 设备
                </h4>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭扫码弹窗"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
                style={{ color: 'var(--text-muted)' }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* 相机预览取景框 */}
            <div
              className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-[16px]"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <video
                ref={videoRef}
                playsInline
                autoPlay
                muted
                className="h-full w-full object-cover"
              />
              <canvas ref={canvasRef} className="hidden" />

              {/* 扫描对焦引导框 */}
              {status === 'scanning' ? (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div
                    className="h-[58%] w-[58%] max-w-[220px] rounded-[18px]"
                    style={{
                      border: '2px dashed var(--color-loc)',
                      boxShadow: 'var(--shadow-sm)',
                    }}
                  />
                </div>
              ) : null}

              {status === 'starting' ? (
                <div
                  className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center text-[12px]"
                  style={{
                    backgroundColor: 'var(--bg-glass)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <span className="breath-dot" />
                  <span>正在请求摄像头并启动扫码取景…</span>
                </div>
              ) : null}

              {status === 'error' ? (
                <div
                  className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-5 text-center text-[12px]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <p className="m-0 leading-relaxed" style={{ color: 'var(--danger-color)' }}>
                    {errorText}
                  </p>
                  <button
                    type="button"
                    onClick={() => setRetryNonce((n) => n + 1)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-medium"
                    style={{
                      backgroundColor: 'var(--text-primary)',
                      color: 'var(--bg-surface)',
                    }}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    重试打开摄像头
                  </button>
                </div>
              ) : null}
            </div>

            <p
              className="mt-2.5 mb-0 text-center text-[11.5px]"
              style={{ color: 'var(--text-muted)' }}
            >
              请将另一台设备同步弹窗中的二维码对准取景框中央；若画面模糊可点击「切换镜头」。
            </p>

            {/* 底部操作栏：切换镜头 + 相册选图兜底 */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleSwitchCamera}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-[10px] px-3 py-2 text-[12px] font-medium"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <SwitchCamera className="h-3.5 w-3.5" />
                切换镜头
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onPickGalleryImage();
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-[10px] px-3 py-2 text-[12px] font-medium"
                style={{
                  backgroundColor: 'var(--color-loc-bg)',
                  color: 'var(--color-loc)',
                }}
              >
                <ImageUp className="h-3.5 w-3.5" />
                从相册识别二维码
              </button>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
