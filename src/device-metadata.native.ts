import * as Application from 'expo-application';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';
import { Platform } from 'react-native';
import type { NativeDeviceMetadata } from './device-metadata';

function field(value: unknown, maximum: number) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return text && text.length <= maximum && !/[\u0000-\u001f\u007f]/.test(text) ? text : null;
}

export function getNativeDeviceMetadata(): NativeDeviceMetadata | undefined {
  const platform = Platform.OS;
  if (platform !== 'ios' && platform !== 'android') return undefined;

  try {
    const appId = Application.applicationId?.toLowerCase();
    const inExpoGo = appId === 'host.exp.exponent'
      || (!appId && Constants.executionEnvironment === ExecutionEnvironment.StoreClient && Boolean(Constants.expoGoConfig));
    const appVersion = (inExpoGo ? null : field(Application.nativeApplicationVersion, 64))
      ?? field(Constants.expoConfig?.version, 64);

    return {
      platform,
      appVersion,
      appBuild: inExpoGo ? null : field(Application.nativeBuildVersion, 64),
      brand: field(Device.brand, 80),
      modelName: field(Device.modelName, 120),
      // iOS exposes a model family identifier. Android reports its model through modelName.
      modelNumber: platform === 'ios' ? field(Device.modelId, 80) : null,
    };
  } catch {
    // Metadata is optional and cannot interrupt authentication.
    return undefined;
  }
}
