import { Dimensions, Platform, StyleSheet } from 'react-native';

export const SCREEN_WIDTH = Dimensions.get('window').width;
export const SCREEN_HEIGHT = Dimensions.get('window').height;

export const TOKEN = 'token';
export const REFRESH_TOKEN = 'refresh_token';
export const REFRESH_EXPIRES_AT = 'refresh_expires_at';
export const SESSION = 'SESSION';
export const LOGIN_DATA = 'LOGIN_DATA';
export const UUID = 'UUID';
export const BASE_URL = 'BASE_URL';
export const ACCOUNTS = 'ACCOUNTS';
export const IS_ANDROID = Platform.OS == 'android';
export const HAIRLINE_WIDTH = StyleSheet.hairlineWidth;
export const APP_VERSION = '1.0.0';

export const amountFormat = (amt: number) => {
  return `QR ${amt}`;
};
