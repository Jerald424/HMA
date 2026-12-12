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
    const permission = PERMISSIONS.IOS.LOCATION_WHEN_IN_USE;
    const status = await check(permission);
    if (status === RESULTS.GRANTED) return true;
    if (status === RESULTS.BLOCKED || status === RESULTS.UNAVAILABLE) return false;
    return (await request(permission)) === RESULTS.GRANTED;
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
  if (!IS_ANDROID) return false;
  if (Number(Platform.Version) < 29) return ensureLocationPermission();

  const permission = PERMISSIONS.ANDROID.ACCESS_BACKGROUND_LOCATION;
  const status = await check(permission);
  if (status === RESULTS.GRANTED) return true;
  if (status === RESULTS.BLOCKED) return false;

  return (await request(permission)) === RESULTS.GRANTED;
}

export async function ensureOfficeTrackingLocationPermission(): Promise<boolean> {
  if (IS_ANDROID) {
    if (!(await ensureLocationPermission())) return false;
    return ensureBackgroundLocationPermission();
  }

  const alwaysPermission = PERMISSIONS.IOS.LOCATION_ALWAYS;
  const currentAlwaysStatus = await check(alwaysPermission);
  if (currentAlwaysStatus === RESULTS.GRANTED) return true;
  if (currentAlwaysStatus === RESULTS.BLOCKED) return false;

  const whenInUsePermission = PERMISSIONS.IOS.LOCATION_WHEN_IN_USE;
  let whenInUseStatus = await check(whenInUsePermission);
  if (whenInUseStatus !== RESULTS.GRANTED) {
    if (whenInUseStatus === RESULTS.BLOCKED) return false;
    whenInUseStatus = await request(whenInUsePermission);
  }
  if (whenInUseStatus !== RESULTS.GRANTED) return false;

  return (await request(alwaysPermission)) === RESULTS.GRANTED;
}

export async function ensureCheckoutNotificationPermission(): Promise<boolean> {
  if (IS_ANDROID && Number(Platform.Version) < 33) return true;

  const { status } = await checkNotifications();
  if (status === RESULTS.GRANTED || status === RESULTS.LIMITED) return true;
  if (status === RESULTS.BLOCKED) return false;

  const result = await requestNotifications(['alert', 'badge', 'sound']);
  return (
    result.status === RESULTS.GRANTED || result.status === RESULTS.LIMITED
  );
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
