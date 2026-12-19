import AsyncStorage from '@react-native-async-storage/async-storage';
import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

const keyOptions: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

// Keep small encryption keys in the keychain and larger encrypted sessions in device storage.
export const authStorage = {
  async getItem(key: string) {
    const encrypted = await AsyncStorage.getItem(key);
    if (!encrypted) return null;
    const encodedKey = await SecureStore.getItemAsync(`${key}.key`, keyOptions);
    if (!encodedKey) return null;

    try {
      const encryptionKey = await AESEncryptionKey.import(encodedKey, 'hex');
      const plaintext = await aesDecryptAsync(AESSealedData.fromCombined(encrypted), encryptionKey);
      return new TextDecoder().decode(plaintext);
    } catch {
      await AsyncStorage.removeItem(key);
      return null;
    }
  },

  async setItem(key: string, value: string) {
    const encodedKey = await SecureStore.getItemAsync(`${key}.key`, keyOptions);
    const encryptionKey = encodedKey
      ? await AESEncryptionKey.import(encodedKey, 'hex')
      : await AESEncryptionKey.generate();
    if (!encodedKey) {
      await SecureStore.setItemAsync(`${key}.key`, await encryptionKey.encoded('hex'), keyOptions);
    }
    const encrypted = await aesEncryptAsync(new TextEncoder().encode(value), encryptionKey);
    await AsyncStorage.setItem(key, await encrypted.combined('base64'));
  },

  async removeItem(key: string) {
    await AsyncStorage.removeItem(key);
    await SecureStore.deleteItemAsync(`${key}.key`, keyOptions);
  },
};
