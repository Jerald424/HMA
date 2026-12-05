import AsyncStorage from '@react-native-async-storage/async-storage';
import { LOGIN_DATA } from 'src/utils/variables';
import {
  assignSessionToAsyncStorage,
  assignSessionToAxios,
  assignTokenToAsyncStorage,
  assignTokenToAxios,
} from '../useLogin';
import { useAppDispatch } from 'src/redux/hooks';
import { updateAuthSlice } from 'src/redux/slices/auth/slice';
import { BASE_URL } from 'src/utils/variables';
import { persistOfficeTrackingAuth } from 'src/native/OfficeGeofence';

export default function useLoginSuccess() {
  const dispatch = useAppDispatch();

  const onSuccess = async (
    response: any,
    loginData: any,
    baseUrl?: string,
  ) => {
    const resolvedBaseUrl =
      baseUrl ?? (await AsyncStorage.getItem(BASE_URL)) ?? '';
    AsyncStorage.setItem(LOGIN_DATA, JSON.stringify(response));
    assignTokenToAsyncStorage(response?.result?.token);
    assignSessionToAsyncStorage(loginData?.result?.session_id);
    assignTokenToAxios(response?.result?.token);
    assignSessionToAxios(loginData?.result?.session_id);
    dispatch(updateAuthSlice({ key: 'isLogin', value: true }));
    try {
      await persistOfficeTrackingAuth(
        response?.result?.token,
        resolvedBaseUrl,
      );
    } catch (error) {
      console.error('Unable to persist native office-tracking credentials:', error);
    }
  };
  return {
    onSuccess,
  };
}
