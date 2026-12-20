import type { ImageLoadOptions, ImageResult, SaveOptions } from 'expo-image-manipulator';

export const SaveFormat = { JPEG: 'jpeg', PNG: 'png', WEBP: 'webp' } as const;

function resetCanvas(canvas: HTMLCanvasElement) {
  canvas.width = 0;
  canvas.height = 0;
}

async function loadCanvas(source: string, options?: ImageLoadOptions) {
  const image = new Image();
  const canvas = document.createElement('canvas');
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('The selected photo could not be decoded.'));
      image.src = source;
    });
    const { naturalWidth, naturalHeight } = image;
    if (!naturalWidth || !naturalHeight) throw new Error('The selected photo has no dimensions.');
    const scale = Math.min(1, (options?.maxWidth ?? naturalWidth) / naturalWidth, (options?.maxHeight ?? naturalHeight) / naturalHeight);
    canvas.width = Math.max(1, Math.round(naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Photo processing is unavailable.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } catch (error) {
    resetCanvas(canvas);
    throw error;
  } finally {
    image.onload = null;
    image.onerror = null;
    image.removeAttribute('src');
  }
}

export const ImageManipulator = {
  manipulate(source: string, options?: ImageLoadOptions) {
    let released = false;
    return {
      async renderAsync() {
        if (released) throw new Error('Photo processing was released.');
        const canvas = await loadCanvas(source, options);
        if (released) {
          resetCanvas(canvas);
          throw new Error('Photo processing was released.');
        }
        return {
          async saveAsync(save?: SaveOptions): Promise<ImageResult> {
            if (!canvas.width || !canvas.height) throw new Error('Photo preview was released.');
            const type = `image/${save?.format ?? SaveFormat.JPEG}`;
            const prefix = `data:${type};base64,`;
            // Reports retain these normalized previews after the Capture screen is unmounted.
            const uri = canvas.toDataURL(type, save?.compress);
            if (!uri.startsWith(prefix)) throw new Error('The photo could not be encoded.');
            return { uri, width: canvas.width, height: canvas.height, ...(save?.base64 ? { base64: uri.slice(prefix.length) } : {}) };
          },
          release() { resetCanvas(canvas); },
        };
      },
      release() { released = true; },
    };
  },
};
