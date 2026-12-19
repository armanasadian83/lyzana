export type NativeDeviceMetadata = {
  platform: 'ios' | 'android';
  appVersion: string | null;
  appBuild: string | null;
  brand: string | null;
  modelName: string | null;
  modelNumber: string | null;
};

export function getNativeDeviceMetadata(): NativeDeviceMetadata | undefined {
  return undefined;
}
