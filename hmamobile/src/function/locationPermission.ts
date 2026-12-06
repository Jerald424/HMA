// location.ts
import Geolocation from '@react-native-community/geolocation';
import { Platform } from 'react-native';
import {
  PERMISSIONS,
  RESULTS,
  request,
  check,
  checkNotifications,
  requestNotifications,
} from 'react-native-permissions';
import { IS_ANDROID } from 'src/utils/variables';

const getPermissionForPlatform = () => {
  if (Platform.OS === 'android')
    return PERMISSIONS.ANDROID.ACCESS_FINE_LOCATION;
  return PERMISSIONS.IOS.LOCATION_ALWAYS;
};

export async function ensureLocationPermission(): Promise<boolean> {
  if (!IS_ANDROID) {
    const whenInUse = await request(PERMISSIONS.IOS.LOCATION_WHEN_IN_USE);

    if (whenInUse === RESULTS.DENIED || whenInUse === RESULTS.BLOCKED) {
      return false;
    }

    // ⚠️ DO NOT REQUEST ALWAYS IMMEDIATELY
    // iOS will ignore it and return DENIED
    return true;
  }

  // Android stays the same
  const permission = getPermissionForPlatform();
  const status = await check(permission);

  if (status === RESULTS.GRANTED) return true;
  if (status === RESULTS.BLOCKED) return false;

  const req = await request(permission);
  return req === RESULTS.GRANTED;
}

export async function ensureBackgroundLocationPermission(): Promise<boolean> {
  if (Platform.OS === 'ios') {
    let whenInUseStatus = await check(PERMISSIONS.IOS.LOCATION_WHEN_IN_USE);
    if (whenInUseStatus !== RESULTS.GRANTED) {
      whenInUseStatus = await request(PERMISSIONS.IOS.LOCATION_WHEN_IN_USE);
    }
    if (whenInUseStatus !== RESULTS.GRANTED) return false;

    let alwaysStatus = await check(PERMISSIONS.IOS.LOCATION_ALWAYS);
    if (alwaysStatus === RESULTS.GRANTED) return true;
    if (alwaysStatus === RESULTS.BLOCKED) return false;

    alwaysStatus = await request(PERMISSIONS.IOS.LOCATION_ALWAYS);
    return alwaysStatus === RESULTS.GRANTED;
  }
  if (!IS_ANDROID) return false;
  if (Number(Platform.Version) < 29) return ensureLocationPermission();

  const permission = PERMISSIONS.ANDROID.ACCESS_BACKGROUND_LOCATION;
  const status = await check(permission);
  if (status === RESULTS.GRANTED) return true;
  if (status === RESULTS.BLOCKED) return false;

  return (await request(permission)) === RESULTS.GRANTED;
}

export async function ensureCheckoutNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'ios') {
    const { status } = await checkNotifications();
    if (status === RESULTS.GRANTED) return true;
    if (status === RESULTS.BLOCKED) return false;

    const result = await requestNotifications(['alert', 'badge', 'sound']);
    return result.status === RESULTS.GRANTED;
  }
  if (!IS_ANDROID) return false;
  if (Number(Platform.Version) < 33) return true;

  const { status } = await checkNotifications();
  if (status === RESULTS.GRANTED) return true;
  if (status === RESULTS.BLOCKED) return false;

  const result = await requestNotifications(['alert', 'badge', 'sound']);
  return result.status === RESULTS.GRANTED;
}

export const checkLocationEnabled = async () => {
  return new Promise((resolve, reject) => {
    Geolocation.getCurrentPosition(
      position => {
        resolve(position);
      },
      error => {
        console.log('ERROR: ', error);
        reject(error);
      },
      {
        enableHighAccuracy: false,
        timeout: 60000,
      },
    );
  });
};
