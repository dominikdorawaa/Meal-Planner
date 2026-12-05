import type { Binarizer, ReaderOptions } from 'zxing-wasm/reader';
import { isValidBarCode } from './nutritionCheck';
import { createFrameGrabber, type FrameGrabber, type FrameRegion } from './barcodeFrames';

export const SCAN_FORMATS = ['ean_13', 'ean_8', 'upc_a'];
export const ZXING_FORMATS: ReaderOptions['formats'] = ['EAN13', 'EAN8', 'UPCA'];
export const ZXING_BINARIZERS: Binarizer[] = ['LocalAverage', 'GlobalHistogram'];
export const REQUIRED_MATCHING_READS = 2;

export interface DetectedBarcode {
  rawValue: string;
}

export interface BarcodeReader {
  detect(source: HTMLVideoElement): Promise<DetectedBarcode[]>;
}

export interface FrameDecoder {
  decode(frame: HTMLCanvasElement): Promise<DetectedBarcode[]>;
}

export interface ScanPass {
  region: FrameRegion;
  decoder: FrameDecoder;
}

interface NativeDetector {
  detect(source: HTMLCanvasElement): Promise<DetectedBarcode[]>;
}

interface NativeDetectorConstructor {
  new (options: { formats: string[] }): NativeDetector;
  getSupportedFormats(): Promise<string[]>;
}

type ZxingDecoderFactory = (options: { tryRotate: boolean }) => FrameDecoder;

function nativeDetector(): NativeDetectorConstructor | null {
  const candidate = (globalThis as { BarcodeDetector?: NativeDetectorConstructor }).BarcodeDetector;
  return typeof candidate === 'function' ? candidate : null;
}

async function createNativeDecoder(): Promise<FrameDecoder | null> {
  const native = nativeDetector();
  if (!native) return null;
  try {
    const supported = await native.getSupportedFormats();
    if (!SCAN_FORMATS.every(format => supported.includes(format))) return null;
    const detector = new native({ formats: SCAN_FORMATS });
    return { decode: frame => detector.detect(frame) };
  } catch {
    return null;
  }
}

async function loadZxing(): Promise<ZxingDecoderFactory> {
  const [{ prepareZXingModule, readBarcodes }, { default: wasmUrl }] = await Promise.all([
    import('zxing-wasm/reader'),
    import('zxing-wasm/reader/zxing_reader.wasm?url'),
  ]);
  await prepareZXingModule({
    overrides: {
      locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path),
    },
    fireImmediately: true,
  });
  return ({ tryRotate }) => {
    let attempt = 0;
    return {
      async decode(frame) {
        const context = frame.getContext('2d', { willReadFrequently: true });
        if (!context) return [];
        const binarizer = ZXING_BINARIZERS[attempt++ % ZXING_BINARIZERS.length];
        const results = await readBarcodes(context.getImageData(0, 0, frame.width, frame.height), {
          formats: ZXING_FORMATS,
          tryHarder: true,
          tryRotate,
          tryInvert: false,
          tryDownscale: true,
          binarizer,
          maxNumberOfSymbols: 1,
        });
        return results.filter(result => result.isValid).map(result => ({ rawValue: result.text }));
      },
    };
  };
}

export function createRoundRobinReader(passes: ScanPass[], grab: FrameGrabber = createFrameGrabber()) {
  const queue = [...passes];
  let next = 0;
  return {
    add(pass: ScanPass) {
      queue.push(pass);
    },
    async detect(video: HTMLVideoElement): Promise<DetectedBarcode[]> {
      const pass = queue[next % queue.length];
      next = (next + 1) % queue.length;
      const frame = grab(video, pass.region);
      return frame ? pass.decoder.decode(frame) : [];
    },
  };
}

export async function createBarcodeReader(grab?: FrameGrabber): Promise<BarcodeReader> {
  const native = await createNativeDecoder();
  if (native) {
    const reader = createRoundRobinReader(
      [
        { region: 'view', decoder: native },
        { region: 'aim', decoder: native },
      ],
      grab,
    );
    loadZxing().then(
      zxing => reader.add({ region: 'aim', decoder: zxing({ tryRotate: false }) }),
      () => undefined,
    );
    return reader;
  }
  const zxing = await loadZxing();
  return createRoundRobinReader(
    [
      { region: 'aim', decoder: zxing({ tryRotate: false }) },
      { region: 'view', decoder: zxing({ tryRotate: true }) },
    ],
    grab,
  );
}

export function createReadConfirmer(requiredReads = REQUIRED_MATCHING_READS) {
  let lastCode: string | null = null;
  let count = 0;
  return (rawValue: string): string | null => {
    const code = rawValue.trim();
    if (!isValidBarCode(code)) return null;
    count = code === lastCode ? count + 1 : 1;
    lastCode = code;
    return count >= requiredReads ? code : null;
  };
}
