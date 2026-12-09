import { DeviceEventEmitter, NativeModules, Platform } from 'react-native';

export type OfficeAutoCheckoutEvent = {
  eventId: string;
  officeId: string;
  latitude: number;
  longitude: number;
  checkedOutAt: number;
};

type OfficeGeofenceNativeModule = {
  setAuth(token: string, baseUrl: string): Promise<boolean>;
  startOfficeTracking(
    officeId: string,
    latitude: number,
    longitude: number,
    radiusMeters: number,
    attendanceApi: 'direct' | 'employee',
  ): Promise<boolean>;
  stopOfficeTracking(): Promise<boolean>;
  getPendingCheckout(): Promise<OfficeAutoCheckoutEvent | null>;
};

const nativeModule = NativeModules.OfficeGeofence as
  | OfficeGeofenceNativeModule
  | undefined;

const requireAndroidModule = () => {
  if (Platform.OS !== 'android') return null;
  if (!nativeModule) throw new Error('OfficeGeofence native module is unavailable.');
  return nativeModule;
};

export const persistOfficeTrackingAuth = (
  token: string,
  baseUrl: string,
): Promise<boolean> => {
  const module = requireAndroidModule();
  return module ? module.setAuth(token, baseUrl) : Promise.resolve(false);
};

export const startOfficeTracking = (
  officeId: string | number,
  latitude: number,
  longitude: number,
  radiusMeters: number,
  attendanceApi: 'direct' | 'employee' = 'direct',
): Promise<boolean> => {
  const module = requireAndroidModule();
  return module
    ? module.startOfficeTracking(
        String(officeId),
        latitude,
        longitude,
        radiusMeters,
        attendanceApi,
      )
    : Promise.resolve(false);
};

export const stopOfficeTracking = (): Promise<boolean> => {
  const module = requireAndroidModule();
  return module ? module.stopOfficeTracking() : Promise.resolve(false);
};

export const getPendingOfficeCheckout =
  (): Promise<OfficeAutoCheckoutEvent | null> => {
    const module = requireAndroidModule();
    return module ? module.getPendingCheckout() : Promise.resolve(null);
  };

export const subscribeToOfficeCheckout = (
  listener: (event: OfficeAutoCheckoutEvent) => void,
) =>
  Platform.OS === 'android'
    ? DeviceEventEmitter.addListener('OfficeAutoCheckout', listener)
    : { remove: () => undefined };
