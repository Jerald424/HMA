import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import sessionExpires from 'src/function/sessionExpires';
import {
  APP_VERSION,
  BASE_URL,
  IS_ANDROID,
  REFRESH_EXPIRES_AT,
  REFRESH_TOKEN,
  TOKEN,
} from 'src/utils/variables';

const axiosInstance = axios.create({
  timeout: 0,
  // baseURL: 'https://bse-testing.odoo.com',
  headers: {
    ['Content-Type']: 'application/json',
    Accept: 'application/json',
    version: APP_VERSION,
    source: IS_ANDROID ? 'android' : 'ios',
  },
  responseType: 'json',
});

axiosInstance.interceptors.response.use(
  response => {
    if (response?.data?.result?.status == 'error')
      return Promise.reject(response?.data);
    return response?.data;
  },
  async error => {
    console.log('error: ', error, error?.response);
    const status = error?.response?.status;
    const requestUrl = error?.response?.config?.url ?? '';
    if (
      status === 401 &&
      !error?.response?.config?.headers?.['x-refresh-retried'] &&
      !requestUrl.includes('/api/employee/login') &&
      !requestUrl.includes('/api/employee/otp/') &&
      !requestUrl.includes('/api/employee/token/refresh')
    ) {
      const refreshToken = await AsyncStorage.getItem(REFRESH_TOKEN);
      const baseUrl = await AsyncStorage.getItem(BASE_URL);
      if (refreshToken && baseUrl) {
        try {
          const refreshResponse: any = await axios.post(
            `${baseUrl}/api/employee/token/refresh`,
            { params: { refresh_token: refreshToken } },
            {
              headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
              },
            },
          );
          const result = refreshResponse?.data?.result ?? refreshResponse?.data;
          if (result?.status === 'success' && result?.token) {
            await AsyncStorage.setItem(TOKEN, result.token);
            await AsyncStorage.setItem(REFRESH_TOKEN, result.refresh_token);
            await AsyncStorage.setItem(
              REFRESH_EXPIRES_AT,
              result.refresh_expires_at ?? '',
            );
            axiosInstance.defaults.headers['Authorization'] =
              `Bearer ${result.token}`;
            const retryConfig = error.response.config;
            retryConfig.headers = {
              ...retryConfig.headers,
              Authorization: `Bearer ${result.token}`,
              'x-refresh-retried': 'true',
            };
            return axiosInstance.request(retryConfig);
          }
        } catch (refreshError) {
          const refreshStatus =
            (refreshError as any)?.response?.status ??
            (refreshError as any)?.status;
          if (refreshStatus !== 409) {
            sessionExpires();
          }
          return Promise.reject(refreshError);
        }
      }
    }
    if (
      !requestUrl.includes('/login') &&
      status == 401
    )
      sessionExpires();
    const responseData = error?.response?.data;
    if (
      responseData &&
      typeof responseData === 'object' &&
      !Array.isArray(responseData)
    ) {
      return Promise.reject({
        ...responseData,
        statusCode: status,
      });
    }
    return Promise.reject({
      message:
        typeof responseData === 'string'
          ? responseData
          : error?.message ?? 'Something went wrong',
      statusCode: status,
    });
  },
);

export default axiosInstance;
