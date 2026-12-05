import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SCAN_FORMATS,
  ZXING_FORMATS,
  createBarcodeReader,
  createReadConfirmer,
  createRoundRobinReader,
} from './barcodeDetection';
import type { FrameRegion } from './barcodeFrames';

const mocks = vi.hoisted(() => ({
  prepare: vi.fn().mockResolvedValue(undefined),
  read: vi.fn(),
}));

vi.mock('zxing-wasm/reader', () => ({
  prepareZXingModule: mocks.prepare,
  readBarcodes: mocks.read,
}));

vi.mock('zxing-wasm/reader/zxing_reader.wasm?url', () => ({ default: '/assets/zxing_reader.wasm' }));

const video = {} as HTMLVideoElement;
const pixels = { width: 4, height: 2 };

function fakeFrame(region: FrameRegion, context: unknown = { getImageData: () => pixels }) {
  return { region, width: 4, height: 2, getContext: () => context } as unknown as HTMLCanvasElement;
}

function fakeGrabber() {
  return vi.fn((_: HTMLVideoElement, region: FrameRegion) => fakeFrame(region));
}

function stubNativeDetector(supported: string[] | Error, detect = vi.fn().mockResolvedValue([])) {
  const created: unknown[] = [];
  const Native = class {
    constructor(options: unknown) {
      created.push(options);
    }
    detect = detect;
    static getSupportedFormats = () => (supported instanceof Error ? Promise.reject(supported) : Promise.resolve(supported));
  };
  vi.stubGlobal('BarcodeDetector', Native);
  return { created, detect };
}

async function regionsOf(reader: { detect(video: HTMLVideoElement): Promise<unknown> }, grab: ReturnType<typeof fakeGrabber>, times: number) {
  grab.mockClear();
  for (let i = 0; i < times; i++) await reader.detect(video);
  return grab.mock.calls.map(call => call[1]);
}

afterEach(() => {
  vi.unstubAllGlobals();
  mocks.prepare.mockReset().mockResolvedValue(undefined);
  mocks.read.mockReset();
});

describe('createBarcodeReader', () => {
  it('reads the whole view and the zoomed aim area with the built in detector', async () => {
    const { created, detect } = stubNativeDetector(['qr_code', ...SCAN_FORMATS], vi.fn().mockResolvedValue([{ rawValue: '96385074' }]));
    mocks.prepare.mockReturnValue(new Promise(() => {}));
    const grab = fakeGrabber();

    const reader = await createBarcodeReader(grab);

    expect(created).toEqual([{ formats: SCAN_FORMATS }]);
    expect(await reader.detect(video)).toEqual([{ rawValue: '96385074' }]);
    expect(await regionsOf(reader, grab, 3)).toEqual(['aim', 'view', 'aim']);
    expect(detect).toHaveBeenCalledWith(expect.objectContaining({ region: 'aim' }));
  });

  it('adds a second opinion from the bundled reader once it loads next to the built in detector', async () => {
    stubNativeDetector(SCAN_FORMATS);
    mocks.read.mockResolvedValue([{ isValid: true, text: '5900820000318' }]);
    const grab = fakeGrabber();

    const reader = await createBarcodeReader(grab);
    await vi.waitFor(async () => {
      await reader.detect(video);
      expect(mocks.read).toHaveBeenCalled();
    });
    mocks.read.mockClear();

    expect(await regionsOf(reader, grab, 3)).toEqual(['view', 'aim', 'aim']);
    expect(mocks.read).toHaveBeenCalledTimes(1);
    expect(mocks.read.mock.calls[0][1]).toMatchObject({ formats: ZXING_FORMATS, tryHarder: true, tryRotate: false });
  });

  it('keeps the built in detector working when the bundled reader fails to load', async () => {
    stubNativeDetector(SCAN_FORMATS);
    mocks.prepare.mockRejectedValue(new Error('offline'));
    const grab = fakeGrabber();

    const reader = await createBarcodeReader(grab);
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(await regionsOf(reader, grab, 3)).toEqual(['view', 'aim', 'view']);
  });

  it('uses only the bundled reader when the built in one is missing or incomplete', async () => {
    mocks.read.mockResolvedValue([]);
    for (const setup of [() => undefined, () => stubNativeDetector(['qr_code']), () => stubNativeDetector(new Error('not supported'))]) {
      setup();
      const grab = fakeGrabber();
      const reader = await createBarcodeReader(grab);

      expect(await regionsOf(reader, grab, 2)).toEqual(['aim', 'view']);
      vi.unstubAllGlobals();
    }
  });

  it('turns the frame for the whole view, switches thresholding methods and skips broken reads', async () => {
    mocks.read
      .mockResolvedValueOnce([{ isValid: false, text: '123' }, { isValid: true, text: '96385074' }])
      .mockResolvedValue([]);
    const grab = fakeGrabber();
    const reader = await createBarcodeReader(grab);

    expect(await reader.detect(video)).toEqual([{ rawValue: '96385074' }]);
    await reader.detect(video);
    await reader.detect(video);

    const options = mocks.read.mock.calls.map(call => call[1]);
    expect(mocks.read.mock.calls[0][0]).toBe(pixels);
    expect(options.map(option => [option.tryRotate, option.binarizer])).toEqual([
      [false, 'LocalAverage'],
      [true, 'LocalAverage'],
      [false, 'GlobalHistogram'],
    ]);
    expect(options[0]).toMatchObject({ tryInvert: false, tryDownscale: true, maxNumberOfSymbols: 1 });
  });

  it('finds nothing when a frame has no pixels to read', async () => {
    const reader = await createBarcodeReader(() => fakeFrame('aim', null));

    expect(await reader.detect(video)).toEqual([]);
    expect(mocks.read).not.toHaveBeenCalled();
  });

  it('loads the reader binary from the app instead of a CDN', async () => {
    await createBarcodeReader(fakeGrabber());

    const { overrides } = mocks.prepare.mock.calls[0][0];
    expect(overrides.locateFile('zxing_reader.wasm', 'https://cdn.example/')).toBe('/assets/zxing_reader.wasm');
    expect(overrides.locateFile('zxing_reader.js', 'https://cdn.example/')).toBe('https://cdn.example/zxing_reader.js');
  });
});

describe('createRoundRobinReader', () => {
  it('finds nothing while the video has no frame yet', async () => {
    const decode = vi.fn();
    const reader = createRoundRobinReader([{ region: 'view', decoder: { decode } }], () => null);

    expect(await reader.detect(video)).toEqual([]);
    expect(decode).not.toHaveBeenCalled();
  });
});

describe('createReadConfirmer', () => {
  it('accepts a code only after matching reads in a row', () => {
    const confirm = createReadConfirmer(2);

    expect(confirm('5900820000318')).toBeNull();
    expect(confirm(' 5900820000318 ')).toBe('5900820000318');
  });

  it('starts counting again when a different code shows up', () => {
    const confirm = createReadConfirmer(2);

    confirm('5900820000318');
    expect(confirm('5901234123457')).toBeNull();
    expect(confirm('5901234123457')).toBe('5901234123457');
  });

  it('ignores codes with a wrong check digit', () => {
    const confirm = createReadConfirmer(1);

    expect(confirm('5900820000319')).toBeNull();
    expect(confirm('96385074')).toBe('96385074');
  });
});
