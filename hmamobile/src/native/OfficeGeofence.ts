import {
  DeviceEventEmitter,
  NativeEventEmitter,
  NativeModules,
  Platform,
} from 'react-native';

export type OfficeAutoCheckoutEvent = {
  eventId: string;
  officeId: string;
  latitude: number;
  longitude: number;
  checkedOutAt: number;
};

type OfficeGeofenceNativeModule = {
  addListener(eventName: string): void;
  removeListeners(count: number): void;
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

const requireNativeModule = () => {
  if (!nativeModule) throw new Error('OfficeGeofence native module is unavailable.');
  return nativeModule;
};

export const persistOfficeTrackingAuth = (
  token: string,
  baseUrl: string,
): Promise<boolean> => {
  return requireNativeModule().setAuth(token, baseUrl);
};

export const startOfficeTracking = (
  officeId: string | number,
  latitude: number,
  longitude: number,
  radiusMeters: number,
  attendanceApi: 'direct' | 'employee' = 'direct',
): Promise<boolean> => {
  return requireNativeModule().startOfficeTracking(
    String(officeId),
    latitude,
    longitude,
    radiusMeters,
    attendanceApi,
  );
};

export const stopOfficeTracking = (): Promise<boolean> => {
  return requireNativeModule().stopOfficeTracking();
};

export const getPendingOfficeCheckout =
  (): Promise<OfficeAutoCheckoutEvent | null> => {
    return requireNativeModule().getPendingCheckout();
  };

export const subscribeToOfficeCheckout = (
  listener: (event: OfficeAutoCheckoutEvent) => void,
) => {
  const emitter =
    Platform.OS === 'ios'
      ? new NativeEventEmitter(requireNativeModule())
      : DeviceEventEmitter;
  return emitter.addListener('OfficeAutoCheckout', listener);
};
