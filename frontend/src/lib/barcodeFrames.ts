export type FrameRegion = 'view' | 'aim';

export interface FrameRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FrameSize {
  width: number;
  height: number;
}

export const AIM_INSET_X = 0.05;
export const AIM_INSET_Y = 0.25;
export const MAX_FRAME_SIDE = 1280;

export function regionRect(videoWidth: number, videoHeight: number, region: FrameRegion): FrameRect {
  const side = Math.min(videoWidth, videoHeight);
  const x = (videoWidth - side) / 2;
  const y = (videoHeight - side) / 2;
  if (region === 'view') return { x, y, width: side, height: side };
  return {
    x: x + side * AIM_INSET_X,
    y: y + side * AIM_INSET_Y,
    width: side * (1 - 2 * AIM_INSET_X),
    height: side * (1 - 2 * AIM_INSET_Y),
  };
}

export function outputSize(rect: FrameRect, region: FrameRegion): FrameSize {
  const scale = region === 'aim' ? 1 : Math.min(1, MAX_FRAME_SIDE / Math.max(rect.width, rect.height));
  return { width: Math.round(rect.width * scale), height: Math.round(rect.height * scale) };
}

export type FrameGrabber = (video: HTMLVideoElement, region: FrameRegion) => HTMLCanvasElement | null;

export function createFrameGrabber(createCanvas = () => document.createElement('canvas')): FrameGrabber {
  const canvases = new Map<FrameRegion, HTMLCanvasElement>();
  return (video, region) => {
    if (!video.videoWidth || !video.videoHeight) return null;
    const rect = regionRect(video.videoWidth, video.videoHeight, region);
    const size = outputSize(rect, region);
    const canvas = canvases.get(region) ?? createCanvas();
    canvases.set(region, canvas);
    if (canvas.width !== size.width) canvas.width = size.width;
    if (canvas.height !== size.height) canvas.height = size.height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(video, rect.x, rect.y, rect.width, rect.height, 0, 0, size.width, size.height);
    return canvas;
  };
}
