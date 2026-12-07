import React, { useEffect, useRef, useState } from 'react';
import { VideoOff, Loader2 } from 'lucide-react';
import {
  FINGERTIPS,
  GestureActions,
  GestureEngine,
  GestureStatus,
  Hand,
  HAND_CONNECTIONS,
  HandTracker,
  LandmarkSmoother,
} from '../vision/handTracker';
import { isMobileDevice } from '../three/deviceProfile';
import { VisualTheme as Theme, useTheme } from '../theme';

export type HandViewMode = 'ar' | 'pip';

interface HandControlOverlayProps {
  mode: HandViewMode;
  onModeChange: (mode: HandViewMode) => void;
  /** Turns Hand Control off (stops the camera). */
  onClose: () => void;
  actions: GestureActions;
}

type Phase = 'starting' | 'loading-model' | 'ready' | 'error';

/** Skeleton + badge colours (r,g,b strings) per theme: electric cyan (#38bdf8) in the Deep Space dark theme, crimson / neon rose in the Red Room, vibrant emerald (#4ade80) in Moss Green. */
interface SkeletonPalette {
  line: string;
  glow: string;
  joint: string;
  tip: string;
  accent: string;
}
const PALETTE: Record<Theme, SkeletonPalette> = {
  dark: { line: '56,189,248', glow: '56,189,248', joint: '165,232,255', tip: '236,250,255', accent: '129,140,248' }, // Deep Space: electric cyan #38bdf8
  light: { line: '8,145,178', glow: '37,99,235', joint: '165,243,252', tip: '255,255,255', accent: '37,99,235' },
  red: { line: '255,30,66', glow: '255,30,66', joint: '255,107,129', tip: '255,228,232', accent: '255,107,129' },
  moss: { line: '74,222,128', glow: '74,222,128', joint: '134,239,172', tip: '220,252,231', accent: '134,239,172' }, // Moss Green: vibrant emerald #4ade80
  amber: { line: '245,158,11', glow: '245,158,11', joint: '252,211,77', tip: '254,243,199', accent: '252,211,77' }, // Ultra caution: warm amber #f59e0b
  christmas: { line: '251,191,36', glow: '239,68,68', joint: '239,68,68', tip: '255,244,214', accent: '251,191,36' }, // gold #fbbf24 skeleton, crimson #ef4444 joints / glow
};

/** Position of a landmark along its finger (1 = knuckle ... 4 = tip; 0 = wrist) for the line taper. */
const fingerLevel = (i: number): number => (i === 0 ? 0 : ((i - 1) % 4) + 1);

/** Position / size of the corner cam; the video and its skeleton canvas share it. */
const PIP_RECT = 'absolute bottom-14 left-3 w-40 sm:w-52 aspect-[4/3] rounded-lg pointer-events-none';

class ModelLoadError extends Error {}

function describeError(e: unknown): string {
  if (e instanceof ModelLoadError) {
    return 'The hand-tracking model could not be loaded. Check your internet connection (or bundle it offline with npm install) and retry.';
  }
  const name = e instanceof DOMException ? e.name : (e as { name?: string } | null)?.name;
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
    case 'PermissionDeniedError':
      return 'Camera access was blocked. Allow the camera for this app or site in your settings, then press Retry.';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return 'No camera was found on this device.';
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return 'The camera is busy or unavailable. Close other apps that use it and retry.';
    case 'UnsupportedError':
      return 'Camera access is not available here. It needs a secure (https) page or the installed app.';
    default:
      return 'Hand Control could not start the camera. Please retry.';
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Webcam + hand-skeleton layer of the Hand Control mode. Must sit inside a `relative` container that also holds the
 * 3D canvas (AR backdrop = video behind the transparent canvas, PiP = small corner cam).
 */
export const HandControlOverlay: React.FC<HandControlOverlayProps> = ({ mode, onModeChange, onClose, actions }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [phase, setPhase] = useState<Phase>('starting');
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const actionsRef = useRef(actions);
  actionsRef.current = actions;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const { visualTheme: theme } = useTheme(); // Ultra resolves to moss / amber / red from the live thermal state
  const themeRef = useRef<Theme>(theme);
  themeRef.current = theme;

  // Canvas backing-store size follows its CSS box
  const sizeRef = useRef({ w: 1, h: 1, dpr: 1 });
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const fit = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, canvas.clientWidth);
      const h = Math.max(1, canvas.clientHeight);
      sizeRef.current = { w, h, dpr };
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, []);

  // Camera + tracker + inference loop. Everything is released in the cleanup (camera light off immediately).
  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let cancelled = false;
    let stream: MediaStream | null = null;
    let tracker: HandTracker | null = null;
    let raf = 0;
    const engine = new GestureEngine(() => actionsRef.current);
    const smoother = new LandmarkSmoother();
    const mobile = isMobileDevice();

    const stopStream = () => {
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
    };

    const draw = (hands: Hand[], status: GestureStatus) => {
      const { w, h, dpr } = sizeRef.current;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const vw = video.videoWidth || 640;
      const vh = video.videoHeight || 480;
      const scale = Math.max(w / vw, h / vh); // object-cover
      const offX = (w - vw * scale) / 2;
      const offY = (h - vh * scale) / 2;
      const pt = (l: { x: number; y: number }) => ({ x: w - (offX + l.x * vw * scale), y: offY + l.y * vh * scale }); // mirrored
      const pip = modeRef.current === 'pip';
      const pal = PALETTE[themeRef.current];
      const baseW = pip ? 1.6 : 2.8;
      const nodeR = pip ? 1.6 : 2.4;

      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const hand of hands) {
        const p = hand.map(pt);

        // 1. soft outer glow: one wide translucent stroke for the whole skeleton (a single blurred draw call)
        ctx.save();
        ctx.shadowColor = `rgba(${pal.glow},0.85)`;
        ctx.shadowBlur = mobile ? 6 : 14;
        ctx.strokeStyle = `rgba(${pal.glow},0.28)`;
        ctx.lineWidth = baseW * 2.4;
        ctx.beginPath();
        for (const [a, b] of HAND_CONNECTIONS) {
          ctx.moveTo(p[a].x, p[a].y);
          ctx.lineTo(p[b].x, p[b].y);
        }
        ctx.stroke();
        ctx.restore();

        // 2. crisp, tapered bones: thick at the knuckles, thin towards the fingertips
        for (const [a, b] of HAND_CONNECTIONS) {
          const level = Math.max(fingerLevel(a), fingerLevel(b));
          const palm = level === 0 || (fingerLevel(a) === 1 && fingerLevel(b) === 1) || (a === 0 && b === 17);
          const t = palm ? 0.55 : 1 - (level - 1) * 0.2; // 1 .. 0.4
          ctx.strokeStyle = `rgba(${pal.line},${palm ? 0.55 : 0.55 + 0.4 * t})`;
          ctx.lineWidth = Math.max(0.9, baseW * t * (palm ? 0.6 : 1));
          ctx.beginPath();
          ctx.moveTo(p[a].x, p[a].y);
          ctx.lineTo(p[b].x, p[b].y);
          ctx.stroke();
        }

        // 3. joint nodes
        ctx.fillStyle = `rgba(${pal.joint},0.95)`;
        for (let i = 0; i < p.length; i++) {
          if ((FINGERTIPS as readonly number[]).includes(i)) continue;
          ctx.beginPath();
          ctx.arc(p[i].x, p[i].y, i === 0 ? nodeR * 1.5 : nodeR, 0, Math.PI * 2);
          ctx.fill();
        }

        // 4. fingertips: bright core + thin ring
        ctx.lineWidth = pip ? 1 : 1.5;
        for (const i of FINGERTIPS) {
          ctx.fillStyle = `rgba(${pal.tip},1)`;
          ctx.beginPath();
          ctx.arc(p[i].x, p[i].y, nodeR * 1.1, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = `rgba(${pal.line},0.9)`;
          ctx.beginPath();
          ctx.arc(p[i].x, p[i].y, nodeR * 2.3, 0, Math.PI * 2);
          ctx.stroke();
        }

        // pinch: bright link between thumb and index tips
        if (status.kind === 'pinch' && hands.length === 1) {
          ctx.strokeStyle = `rgba(${pal.tip},0.95)`;
          ctx.lineWidth = baseW * 0.7;
          ctx.beginPath();
          ctx.moveTo(p[4].x, p[4].y);
          ctx.lineTo(p[8].x, p[8].y);
          ctx.stroke();
        }
      }
      if (status.kind === 'spread' && hands.length >= 2) {
        const a = pt(hands[0][9]);
        const b = pt(hands[1][9]);
        ctx.strokeStyle = `rgba(${pal.accent},0.9)`;
        ctx.setLineDash([6, 6]);
        ctx.lineWidth = pip ? 1.2 : 1.8;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Gesture readout pill (theme-matched)
      const fontFamily = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      let fontPx = pip ? 10 : 13;
      ctx.font = `600 ${fontPx}px ${fontFamily}`;
      const maxW = w - 16;
      let tw = ctx.measureText(status.label).width;
      if (tw + 30 > maxW) {
        fontPx = Math.max(8, Math.floor((fontPx * (maxW - 30)) / tw));
        ctx.font = `600 ${fontPx}px ${fontFamily}`;
        tw = ctx.measureText(status.label).width;
      }
      const ph = fontPx + 12;
      const pw = tw + 30;
      const px = (w - pw) / 2;
      const py = pip ? h - ph - 6 : 60;
      const active = status.kind !== 'none' && status.kind !== 'idle';
      const tone = active ? pal.accent : pal.line;
      ctx.save();
      ctx.shadowColor = `rgba(${pal.glow},${active ? 0.7 : 0.35})`;
      ctx.shadowBlur = mobile ? 4 : 10;
      roundRect(ctx, px, py, pw, ph, ph / 2);
      ctx.fillStyle = themeRef.current === 'red' ? 'rgba(14,3,6,0.82)' : themeRef.current === 'moss' ? 'rgba(5,14,9,0.82)' : themeRef.current === 'amber' ? 'rgba(18,11,3,0.82)' : themeRef.current === 'christmas' ? 'rgba(7,13,36,0.86)' : themeRef.current === 'dark' ? 'rgba(5,9,22,0.78)' : 'rgba(6,10,18,0.78)';
      ctx.fill();
      ctx.restore();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = `rgba(${tone},${active ? 0.95 : 0.6})`;
      roundRect(ctx, px, py, pw, ph, ph / 2);
      ctx.stroke();
      ctx.fillStyle = `rgb(${tone})`; // status dot
      ctx.beginPath();
      ctx.arc(px + ph / 2, py + ph / 2, Math.max(2, fontPx * 0.22), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgb(${active ? pal.tip : pal.joint})`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(status.label, px + ph / 2 + fontPx * 0.5 + 6, py + ph / 2 + 0.5);
    };

    // ~24 fps on phones, ~30+ fps on desktops. Drift-corrected schedule so a 60 Hz rAF still averages the target.
    const interval = 1000 / (mobile ? 24 : 40);
    let nextDue = 0;
    let lastVideoTime = -1;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (!tracker || now + 8 < nextDue) return;
      nextDue = now - nextDue > interval ? now + interval : nextDue + interval;
      if (video.readyState < 2 || video.currentTime === lastVideoTime) return;
      lastVideoTime = video.currentTime;
      let hands: Hand[];
      try {
        hands = smoother.apply(tracker.detect(video, now));
      } catch {
        return; // a single failed frame is not worth tearing everything down
      }
      draw(hands, engine.update(hands, now, (video.videoWidth || 640) / (video.videoHeight || 480)));
    };

    (async () => {
      setError(null);
      setPhase('starting');
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          const err = new Error('unsupported');
          err.name = 'UnsupportedError';
          throw err;
        }
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 640, height: 480 } });
        if (cancelled) {
          stopStream();
          return;
        }
        video.srcObject = stream;
        await video.play().catch(() => undefined);
        if (cancelled) return;
        setPhase('loading-model');
        try {
          tracker = await HandTracker.create();
        } catch (e) {
          console.warn('Hand tracker failed to load', e);
          throw new ModelLoadError();
        }
        if (cancelled) {
          tracker.close();
          tracker = null;
          return;
        }
        setPhase('ready');
        raf = requestAnimationFrame(tick);
      } catch (e) {
        stopStream();
        video.srcObject = null;
        if (!cancelled) {
          setError(describeError(e));
          setPhase('error');
        }
      }
    })();

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      stopStream();
      video.srcObject = null;
      tracker?.close();
      tracker = null;
      engine.reset();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [attempt]);

  const ar = mode === 'ar';
  const segment = (id: HandViewMode, short: string, long: string) => (
    <button
      type="button"
      onClick={() => onModeChange(id)}
      aria-pressed={mode === id}
      title={id === 'ar' ? 'Live camera behind the 3D engine' : 'Small camera view in the corner'}
      className={`min-h-[32px] px-3 rounded-full text-xs font-semibold transition ${
        mode === id ? 'bg-accent text-app' : 'text-fg-soft hover:text-fg'
      }`}
    >
      <span className="sm:hidden">{short}</span>
      <span className="hidden sm:inline">{long}</span>
    </button>
  );

  return (
    <>
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        aria-hidden="true"
        className={`${
          ar ? 'absolute inset-0 w-full h-full z-0 pointer-events-none' : `${PIP_RECT} z-[5] border border-accent/60 shadow-lg`
        } object-cover -scale-x-100 bg-black ${phase === 'error' ? 'invisible' : ''}`}
      />
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className={ar ? 'absolute inset-0 w-full h-full z-[5] pointer-events-none' : `${PIP_RECT} z-[6]`}
      />

      <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 max-w-[calc(100%-9rem)]">
        <div
          role="group"
          aria-label="Camera display mode"
          className="hud-brackets relative inline-flex shrink-0 p-0.5 rounded-full border border-line-strong bg-panel/90 backdrop-blur shadow-lg"
        >
          {segment('ar', 'AR', 'AR Backdrop')}
          {segment('pip', 'PiP', 'PiP Cam')}
        </div>
        {(phase === 'starting' || phase === 'loading-model') && (
          <span
            role="status"
            className="inline-flex items-center gap-1.5 px-2.5 min-h-[32px] rounded-full bg-panel/90 border border-line-strong text-[11px] text-fg-soft"
          >
            <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" aria-hidden="true" />
            <span className="hidden sm:inline">{phase === 'starting' ? 'Starting camera…' : 'Loading hand tracker…'}</span>
          </span>
        )}
      </div>

      {phase === 'error' && error && (
        <div
          role="alert"
          className="hud-brackets absolute left-3 right-3 top-16 z-20 mx-auto max-w-sm rounded-lg border border-bad/60 bg-panel/95 p-3 text-xs text-fg shadow-xl backdrop-blur"
        >
          <p className="flex items-start gap-2">
            <VideoOff className="w-4 h-4 shrink-0 text-bad mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </p>
          <div className="mt-2.5 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[36px] px-3 rounded-md border border-line-strong bg-raised text-fg-soft hover:text-fg"
            >
              Turn off
            </button>
            <button
              type="button"
              onClick={() => setAttempt((n) => n + 1)}
              className="min-h-[36px] px-3 rounded-md bg-accent text-app font-semibold"
            >
              Retry
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export default HandControlOverlay;
