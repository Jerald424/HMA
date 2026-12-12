import { createStackNavigator } from '@react-navigation/stack';
import AuthNavigator from './navigators/auth';
import UnAuthNavigator from './navigators/unAuth';
import { useAuth } from './redux/hooks';
import useInitial from './hooks/initial/useInitial';
import HMAModalLoader from './components/styled/molecules/loader/modalLoader';
import SessionExpires from './components/layout/sessionExpires';
import { CaptureProtection } from 'react-native-capture-protection';
import React, { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import {
  getPendingOfficeCheckout,
  subscribeToOfficeCheckout,
} from './native/OfficeGeofence';
import { initializeFirebaseMessaging } from './function/firebaseMessaging';
import { useAppDispatch } from './redux/hooks';
import useUserId from './hooks/useUserId';
import { fetchNotificationThunk } from './redux/slices/notications/thunk';

const Stack = createStackNavigator();
export default function App() {
  const queryClient = useQueryClient();
  const dispatch = useAppDispatch();
  const { isLogin } = useAuth();
  const employeeId = useUserId();

  useEffect(() => {
    CaptureProtection.prevent().catch(error => {
      console.error('Capture protection failed:', error);
    });
  }, []);

  useEffect(() => {
    if (!isLogin || !employeeId) return;

    let isActive = true;
    let unsubscribe: () => void = () => { };

    initializeFirebaseMessaging(() => {
      if (isActive) {
        dispatch(fetchNotificationThunk({ employee_id: employeeId }));
      }
    })
      .then(cleanup => {
        if (isActive) {
          unsubscribe = cleanup;
        } else {
          cleanup();
        }
      })
      .catch(error => {
        console.error('Unable to initialize Firebase Messaging:', error);
      });

    return () => {
      isActive = false;
      unsubscribe();
    };
  }, [dispatch, employeeId, isLogin]);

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
