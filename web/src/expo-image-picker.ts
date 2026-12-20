import type { ImagePickerOptions, ImagePickerResult } from 'expo-image-picker';

export const CameraType = { front: 'front', back: 'back' } as const;
export const UIImagePickerPreferredAssetRepresentationMode = { Compatible: 'compatible' } as const;

// Listing JPEG first lets Safari's photo chooser offer compatible conversions for HEIC photos.
const acceptedPhotos = 'image/jpeg,image/png,image/webp,image/gif';
const canceled: ImagePickerResult = { canceled: true, assets: null };
let cancelPreviousSelection: (() => void) | undefined;

function chooseImage(capture?: 'user' | 'environment'): Promise<ImagePickerResult> {
  if (typeof document === 'undefined') return Promise.resolve(canceled);
  cancelPreviousSelection?.();

  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = acceptedPhotos;
    input.hidden = true;
    input.setAttribute('data-testid', 'file-input');
    if (capture) input.setAttribute('capture', capture);

    let finished = false;
    const detach = () => {
      input.remove();
      if (cancelPreviousSelection === cancel) cancelPreviousSelection = undefined;
    };
    const finish = (file?: File) => {
      if (finished) return;
      finished = true;
      detach();
      if (!file) { resolve(canceled); return; }
      try {
        resolve({ canceled: false, assets: [{
          uri: URL.createObjectURL(file),
          // The manipulator measures dimensions during the single browser decode.
          width: 0,
          height: 0,
          type: 'image',
          mimeType: file.type || undefined,
          fileName: file.name,
          fileSize: file.size,
        }] });
      } catch (error) { reject(error); }
    };
    const cancel = () => finish();
    cancelPreviousSelection = cancel;

    input.addEventListener('change', () => finish(input.files?.[0]), { once: true });
    input.addEventListener('cancel', cancel, { once: true });
    document.body.append(input);
    try { input.click(); }
    catch (error) {
      finished = true;
      detach();
      reject(error);
    }
  });
}

export function launchImageLibraryAsync(_options?: ImagePickerOptions): Promise<ImagePickerResult> {
  return chooseImage();
}

export function launchCameraAsync(options?: ImagePickerOptions): Promise<ImagePickerResult> {
  return chooseImage(options?.cameraType === 'back' ? 'environment' : 'user');
}

export async function requestCameraPermissionsAsync() {
  // The file chooser handles permission and consent for the photo the user takes or selects.
  return { status: 'granted', granted: true, canAskAgain: true, expires: 'never' } as const;
}
