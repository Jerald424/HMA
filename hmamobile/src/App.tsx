import { Text } from 'react-native';
import { createStackNavigator } from '@react-navigation/stack';
import AuthNavigator from './navigators/auth';
import UnAuthNavigator from './navigators/unAuth';
import { useAuth } from './redux/hooks';
import useInitial from './hooks/initial/useInitial';
import HMAModalLoader from './components/styled/molecules/loader/modalLoader';
import SessionExpires from './components/layout/sessionExpires';
import { useTheme } from './hooks/useTheme';
import {
  CaptureProtection,
  useCaptureProtection,
} from 'react-native-capture-protection';
import React, { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import {
  getPendingOfficeCheckout,
  subscribeToOfficeCheckout,
} from './native/OfficeGeofence';

const Stack = createStackNavigator();
export default function App() {
  const queryClient = useQueryClient();
  const { isLogin } = useAuth();
  const { protectionStatus, status } = useCaptureProtection();

  useEffect(() => {
    const enableProtection = async () => {
      if (__DEV__ && Platform.OS === 'ios') return;

      try {
        await CaptureProtection.prevent();
        console.log('Capture protection enabled');
      } catch (error) {
        console.error('Capture protection failed:', error);
      }
    };

    enableProtection();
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
          console.error('Unable to retrieve pending office checkout event:', error);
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
