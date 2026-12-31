import { useNavigation } from '@react-navigation/native';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { formDataProps } from 'src/components/styled/organism/form';
import { alertRefProp } from 'src/components/styled/template/modal/alert';
import { updateAuthSlice } from 'src/redux/slices/auth/slice';
import loginApi from './api/loginApi';
import { useAppDispatch } from 'src/redux/hooks';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ACCOUNTS,
  BASE_URL,
  LOGIN_DATA,
  REFRESH_EXPIRES_AT,
  REFRESH_TOKEN,
  SESSION,
  TOKEN,
} from 'src/utils/variables';
import axiosInstance from 'src/services/axiosInstance';
import useLoginSuccess from './hooks/useLoginSuccess';

export const assignTokenToAxios = (token: string) => {
  // axiosInstance.defaults.headers[TOKEN] = token;
  axiosInstance.defaults.headers['Authorization'] = `Bearer ${token}`;
};

export const assignSessionToAxios = (session: string) => {
  axiosInstance.defaults.headers['session_id'] = session;
};

export const assignTokenToAsyncStorage = (token: string) => {
  AsyncStorage.setItem(TOKEN, token);
};

export const assignSessionToAsyncStorage = (session: string) => {
  AsyncStorage.setItem(SESSION, session);
};

export const removeTokenFromAxios = () => {
  axiosInstance.defaults.headers['Authorization'] = null;
  axiosInstance.defaults.headers['session_id'] = null;
};

export const removeTokenFromAsyncStorage = () => {
  AsyncStorage.multiRemove([
    TOKEN,
    REFRESH_TOKEN,
    REFRESH_EXPIRES_AT,
    SESSION,
    LOGIN_DATA,
  ]);
};

export const assignBaseURlToAxios = (url: string) => {
  axiosInstance.defaults.baseURL = url;
};

export const assignBaseURlToAsyncStorage = (url: string) => {
  AsyncStorage.setItem(BASE_URL, url);
};

export default function useLogin() {
  const { onSuccess } = useLoginSuccess();
  const navigation = useNavigation();
  const [isRemember, setIsRemember] = useState(true);
  const dispatch = useAppDispatch();
  const alertRef = useRef<alertRefProp>(null);
  const { control, handleSubmit, reset } = useForm();
  const { mutate, isPending } = useMutation({
    mutationKey: ['login'],
    mutationFn: loginApi,
  });

  const formData: formDataProps = [
    {
      inputType: 'input-box',
      name: 'url',
      textInputProps: {
        placeholder: 'Enter URL',
        autoCapitalize: 'none',
      },
      // dropdownProps: {Enter URL, Enter Email, Enter Password
      //   placeholder: 'Enter url',
      //   searchTextInputProps: {
      //     autoCapitalize: 'none',
      //     placeholder: 'Enter url',
      //   },
      //   options: accounts?.url,
      // },
      rules: {
        required: {
          value: true,
          message: 'URL is required',
        },

        validate(val) {
          return /^(https?:\/\/)[^\s"]+$/.test(val) ? true : 'Enter valid URL';
        },
      },
    },
    {
      inputType: 'input-box',
      name: 'email',
      textInputProps: {
        placeholder: 'Enter Email/Employee ID ',
        autoCapitalize: 'none',
      },

      rules: {
        required: {
          value: true,
          message: 'Email/Employee ID is required',
        },
      },
    },
    {
      inputType: 'input-box',
      name: 'pin',
      textInputProps: {
        placeholder: 'Enter password',
        secureTextEntry: true,
        autoCapitalize: 'none',
      },
      rules: {
        required: {
          value: true,
          message: 'Password is required',
        },
      },
    },
  ];

  const assignAccountsToAS = async (data: any) => {
    try {
      await AsyncStorage.setItem(ACCOUNTS, JSON.stringify(data));
    } catch (error) {
      console.error(error);
    }
  };

  const revokeAccounts = async () => {
    try {
      let acVal = await AsyncStorage.getItem(ACCOUNTS);
      if (!!acVal) {
        acVal = JSON.parse(acVal);
        console.log('acVal: ', acVal);
        reset({
          url: acVal?.url,
          email: acVal?.email,
        });
      }
    } catch (error) {
      console.error(error);
    }
  };

  const onLogin = (data: any) => {
    mutate(
      {
        data: { email: data?.email, pin: data?.pin },
        baseURL: data?.url,
      },
      {
        onError(error) {
          console.log('error: ', error);
          alertRef?.current?.showAlert?.({
            message: error?.Message ?? 'Something went wrong',
          });
        },
        onSuccess(response) {
          console.log('#########################', response);
          dispatch(updateAuthSlice({ key: 'baseurl', value: data?.url }));
          assignBaseURlToAsyncStorage(data?.url);
          assignBaseURlToAxios(data?.url);
          if (isRemember) assignAccountsToAS(data);

          if (response?.result?.status == 'otp_sent') {
            navigation.navigate('Login Otp', JSON.stringify(response?.result));
            return;
          }
          //################################################
          if (response?.result?.status != 'success')
            return alertRef?.current?.showAlert?.({
              message: response?.result?.message ?? 'Something went wrong',
            });
          onSuccess(response, undefined, data?.url);
        },
      },
    );
  };

  useEffect(() => {
    revokeAccounts();
  }, []);

  return {
    formData,
    control,
    handleSubmit: handleSubmit(onLogin),
    isPending,
    alertRef,
    isRemember,
    setIsRemember,
  };
}
