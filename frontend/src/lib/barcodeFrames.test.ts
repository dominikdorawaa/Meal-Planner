import { describe, expect, it, vi } from 'vitest';
import { createFrameGrabber, outputSize, regionRect } from './barcodeFrames';

function fakeCanvas(context: unknown = { drawImage: vi.fn() }) {
  return { width: 0, height: 0, getContext: vi.fn(() => context) } as unknown as HTMLCanvasElement & {
    getContext: ReturnType<typeof vi.fn>;
  };
}

function fakeVideo(videoWidth: number, videoHeight: number) {
  return { videoWidth, videoHeight } as HTMLVideoElement;
}

describe('regionRect', () => {
  it('keeps only the centred square the preview shows', () => {
    expect(regionRect(1080, 1920, 'view')).toEqual({ x: 0, y: 420, width: 1080, height: 1080 });
    expect(regionRect(1920, 1080, 'view')).toEqual({ x: 420, y: 0, width: 1080, height: 1080 });
  });

  it('cuts a band around the aim frame', () => {
    expect(regionRect(1000, 1000, 'aim')).toEqual({ x: 50, y: 250, width: 900, height: 500 });
  });
});

describe('outputSize', () => {
  it('shrinks a large view so each read stays quick and never enlarges a small one', () => {
    expect(outputSize({ x: 0, y: 0, width: 2160, height: 2160 }, 'view')).toEqual({ width: 1280, height: 1280 });
    expect(outputSize({ x: 0, y: 0, width: 720, height: 720 }, 'view')).toEqual({ width: 720, height: 720 });
  });

  it('keeps every pixel of the aim band so small codes keep their detail', () => {
    expect(outputSize({ x: 0, y: 0, width: 1944, height: 1080 }, 'aim')).toEqual({ width: 1944, height: 1080 });
    expect(outputSize({ x: 0, y: 0, width: 971.6, height: 540.4 }, 'aim')).toEqual({ width: 972, height: 540 });
  });
});

describe('createFrameGrabber', () => {
  it('draws the chosen region and reuses one canvas per region', () => {
    const context = { drawImage: vi.fn() };
    const createCanvas = vi.fn(() => fakeCanvas(context));
    const grab = createFrameGrabber(createCanvas);
    const video = fakeVideo(1080, 1920);

    const aim = grab(fakeVideo(2160, 3840), 'aim');
    expect(aim).toMatchObject({ width: 1944, height: 1080 });
    grab(video, 'aim');
    expect(grab(video, 'aim')).toBe(aim);
    const view = grab(video, 'view');

    expect(view).not.toBe(aim);
    expect(createCanvas).toHaveBeenCalledTimes(2);
    expect(aim).toMatchObject({ width: 972, height: 540 });
    expect(context.drawImage).toHaveBeenCalledWith(video, 54, 690, 972, 540, 0, 0, 972, 540);
    expect(context.drawImage).toHaveBeenLastCalledWith(video, 0, 420, 1080, 1080, 0, 0, 1080, 1080);
  });

  it('gives nothing before the video has a frame or when drawing is unavailable', () => {
    expect(createFrameGrabber(() => fakeCanvas())(fakeVideo(0, 0), 'view')).toBeNull();
    expect(createFrameGrabber(() => fakeCanvas(null))(fakeVideo(640, 480), 'view')).toBeNull();
  });

  it('creates real canvases by default', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);

    expect(createFrameGrabber()(fakeVideo(640, 480), 'view')).toBeNull();
    expect(HTMLCanvasElement.prototype.getContext).toHaveBeenCalledWith('2d', { willReadFrequently: true });
  });
});
