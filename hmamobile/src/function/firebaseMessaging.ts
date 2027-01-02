import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  getMessaging,
  getToken,
  getInitialNotification,
  isSupported,
  onMessage,
  onNotificationOpenedApp,
  onTokenRefresh,
  registerDeviceForRemoteMessages,
  setBackgroundMessageHandler,
} from '@react-native-firebase/messaging';
import { Platform } from 'react-native';
import {
  RESULTS,
  checkNotifications,
} from 'react-native-permissions';
import axiosInstance from 'src/services/axiosInstance';
import { APP_VERSION, IS_ANDROID, UUID } from 'src/utils/variables';
import uuid from 'react-native-uuid';

export const FCM_TOKEN_STORAGE_KEY = '@hma/fcm-token';

const messaging = getMessaging();
let firebaseCleanup: (() => void) | undefined;
let firebaseInitialization: Promise<(() => void)> | undefined;

setBackgroundMessageHandler(messaging, async () => undefined);

export const getUUIDv4 = () => uuid.v4();
export const registerTokenToBackend = async ({
  fcm_token,
}: {
  fcm_token: string;
}) => {
  try {
    const installation_id = await AsyncStorage.getItem(UUID);
    const response = await axiosInstance.post(`/api/mobile/devices/register`, {
      installation_id,
      platform: IS_ANDROID ? 'android' : 'ios',
      fcm_token: fcm_token,
      app_version: APP_VERSION,
    });
    console.log('FCM TOKEN RESPONSE: ', response);
  } catch (error) {
    console.error('Error registering FCM token to backend:', error);
  }
};

async function persistToken(token: string): Promise<void> {
  const savedToken = await AsyncStorage.getItem(FCM_TOKEN_STORAGE_KEY);
  if (savedToken !== token) {
    await AsyncStorage.setItem(FCM_TOKEN_STORAGE_KEY, token);
    await registerTokenToBackend({ fcm_token: token });
  }
}

export async function initializeFirebaseMessaging(
  onNotification: () => void = () => undefined,
): Promise<() => void> {
  if (firebaseCleanup) return firebaseCleanup;
  if (firebaseInitialization) return firebaseInitialization;

  firebaseInitialization = (async () => {
    const { status } = await checkNotifications();
    if (status !== RESULTS.GRANTED) return () => undefined;

    const supported = await isSupported(messaging);
    if (!supported) {
      throw new Error('Firebase Messaging is not supported on this device.');
    }

    if (
      Platform.OS === 'ios' &&
      !messaging.isDeviceRegisteredForRemoteMessages
    ) {
      try {
        await registerDeviceForRemoteMessages(messaging);
      } catch (error) {
        if (
          (error as { code?: string })?.code !==
          'messaging/registration-timeout'
        ) {
          throw error;
        }
        console.warn(
          'Firebase remote notification registration timed out. Use a physical device for APNs testing.',
        );
        return () => undefined;
      }
    }

    const token = await getToken(messaging);
    await persistToken(token);

    const initialNotification = await getInitialNotification(messaging);
    if (initialNotification) onNotification();

    const unsubscribeMessage = onMessage(messaging, onNotification);
    const unsubscribeOpened = onNotificationOpenedApp(
      messaging,
      onNotification,
    );
    const unsubscribeTokenRefresh = onTokenRefresh(
      messaging,
      refreshedToken => {
        persistToken(refreshedToken).catch(error => {
          console.error('Unable to persist refreshed FCM token:', error);
        });
      },
    );

    firebaseCleanup = () => {
      unsubscribeMessage();
      unsubscribeOpened();
      unsubscribeTokenRefresh();
      firebaseCleanup = undefined;
    };
    return firebaseCleanup;
  })();

  try {
    return await firebaseInitialization;
  } finally {
    firebaseInitialization = undefined;
  }
}
