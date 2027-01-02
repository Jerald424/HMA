import { createStackNavigator } from '@react-navigation/stack';
import { useQueryClient } from '@tanstack/react-query';
import React, { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { CaptureProtection } from 'react-native-capture-protection';
import SessionExpires from './components/layout/sessionExpires';
import Toast, { toastRefFn } from './components/styled/atoms/toast';
import HMAModalLoader from './components/styled/molecules/loader/modalLoader';
import { initializeFirebaseMessaging } from './function/firebaseMessaging';
import useInitial from './hooks/initial/useInitial';
import {
  getPendingOfficeCheckout,
  subscribeToOfficeCheckout,
} from './native/OfficeGeofence';
import AuthNavigator from './navigators/auth';
import UnAuthNavigator from './navigators/unAuth';
import { useAuth } from './redux/hooks';

const Stack = createStackNavigator();
export default function App() {
  const queryClient = useQueryClient();
  const { isLogin } = useAuth();
  const toastRef = useRef<toastRefFn>(null);

  useEffect(() => {
    initializeFirebaseMessaging(() => {
      toastRef.current?.showToast?.('New notification received', 'info');
    });
  }, [toastRef]);

  useEffect(() => {
    CaptureProtection.prevent().catch(error => {
      console.error('Capture protection failed:', error);
    });
  }, []);

  useEffect(() => {
    const handledEventIds = new Set<string>();
    const handleCheckout = (event: { eventId: string }) => {
      if (!event?.eventId || handledEventIds.has(event.eventId)) return;
      handledEventIds.add(event.eventId);
      queryClient.invalidateQueries({
        queryKey: ['get/last-attendance-record'],
      });
      queryClient.invalidateQueries({ queryKey: ['today/attendance'] });
    };
    const readPendingCheckout = () => {
      getPendingOfficeCheckout()
        .then(event => {
          if (event) handleCheckout(event);
        })
        .catch(error => {
          console.error(
            'Unable to retrieve pending office checkout event:',
            error,
          );
        });
    };
    const subscription = subscribeToOfficeCheckout(handleCheckout);
    const appStateSubscription = AppState.addEventListener('change', state => {
      if (state === 'active') readPendingCheckout();
    });
    readPendingCheckout();
    return () => {
      subscription.remove();
      appStateSubscription.remove();
    };
  }, [queryClient]);

  const { isLoadingInitial } = useInitial();
  if (isLoadingInitial) return <HMAModalLoader isVisible />;
  return (
    <>
      <Toast ref={toastRef} conProps={{ style: { paddingTop: 60 } }} />
      <Stack.Navigator>
        {isLogin ? (
          <Stack.Screen
            name="auth"
            component={AuthNavigator}
            options={{ headerShown: false }}
          />
        ) : (
          <Stack.Screen
            name="un-auth"
            component={UnAuthNavigator}
            options={{ headerShown: false }}
          />
        )}
      </Stack.Navigator>
      <SessionExpires />
    </>
  );
}
