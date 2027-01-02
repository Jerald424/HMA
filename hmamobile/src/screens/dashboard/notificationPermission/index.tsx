import { useCallback, useEffect, useState } from 'react';
import { AppState, Image, View } from 'react-native';
import {
  checkNotifications,
  openSettings,
  requestNotifications,
  RESULTS,
} from 'react-native-permissions';
import HMAButton from 'src/components/styled/atoms/button';
import HMAText from 'src/components/styled/atoms/text';
import { initializeFirebaseMessaging } from 'src/function/firebaseMessaging';
import { useTheme } from 'src/hooks/useTheme';
import useUserId from 'src/hooks/useUserId';
import { useAppDispatch } from 'src/redux/hooks';
import { fetchNotificationThunk } from 'src/redux/slices/notications/thunk';

type NotificationStatus =
  | typeof RESULTS.UNAVAILABLE
  | typeof RESULTS.DENIED
  | typeof RESULTS.GRANTED
  | typeof RESULTS.LIMITED
  | typeof RESULTS.BLOCKED;

export default function NotificationPermission() {
  const { colors, spacing, metrics } = useTheme();
  const dispatch = useAppDispatch();
  const employeeId = useUserId();
  const [status, setStatus] = useState<NotificationStatus | null>(null);
  const [isRequesting, setIsRequesting] = useState(false);

  const initializeNotifications = useCallback(() => {
    if (!employeeId) return;

    initializeFirebaseMessaging(() => {
      dispatch(fetchNotificationThunk({ employee_id: employeeId }));
    }).catch(error => {
      console.error('Unable to initialize Firebase Messaging:', error);
    });
  }, [dispatch, employeeId]);

  const refreshPermission = useCallback(async () => {
    try {
      const result = await checkNotifications();
      if (result.status === RESULTS.GRANTED) {
        initializeNotifications();
      }
      setStatus(result.status);
    } catch (error) {
      console.error('Unable to check notification permission:', error);
      setStatus(RESULTS.UNAVAILABLE);
    }
  }, [initializeNotifications]);

  useEffect(() => {
    refreshPermission();

    const subscription = AppState.addEventListener('change', appState => {
      if (appState === 'active') {
        refreshPermission();
      }
    });

    return () => subscription.remove();
  }, [initializeNotifications, refreshPermission]);

  const requestPermission = useCallback(async () => {
    setIsRequesting(true);
    try {
      const result = await requestNotifications(['alert', 'badge', 'sound']);
      setStatus(result.status);
      if (result.status === RESULTS.GRANTED) {
        initializeNotifications();
      }
    } catch (error) {
      console.error('Unable to request notification permission:', error);
      await refreshPermission();
    } finally {
      setIsRequesting(false);
    }
  }, [initializeNotifications, refreshPermission]);

  const openPermissionSettings = useCallback(async () => {
    try {
      await openSettings();
    } catch (error) {
      console.error('Unable to open notification settings:', error);
    }
  }, []);

  if (status === null || status === RESULTS.GRANTED) {
    return null;
  }

  const needsSettings =
    status === RESULTS.DENIED ||
    status === RESULTS.BLOCKED ||
    status === RESULTS.LIMITED ||
    status === RESULTS.UNAVAILABLE;

  return (
    <View
      style={{
        marginTop: spacing.sm,
        marginBottom: spacing.xs,
        borderRadius: metrics.radius.lg,
        backgroundColor: colors.background,
        borderWidth: 1,
        borderColor: colors.border,
        padding: spacing.md,
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      <View
        style={{
          width: 48,
          height: 48,
          borderRadius: 24,
          backgroundColor: `${colors.info}18`,
          justifyContent: 'center',
          alignItems: 'center',
          marginRight: spacing.sm,
        }}
      >
        <Image
          source={require('src/assets/icons/bell.png')}
          resizeMode="contain"
          style={{ width: 24, height: 24, tintColor: colors.primary }}
        />
      </View>

      <View style={{ flex: 1, paddingRight: spacing.sm }}>
        <HMAText size="regular" variant="title" color="textPrimary">
          {needsSettings ? 'Notifications are disabled' : 'Stay updated'}
        </HMAText>
        <HMAText
          size="small"
          color="textSecondary"
          style={{ marginTop: 4, lineHeight: 18 }}
        >
          {needsSettings
            ? 'Turn on notifications in Settings to receive important updates.'
            : 'Get attendance and account updates as soon as they happen.'}
        </HMAText>
      </View>

      <HMAButton
        title={needsSettings ? 'Open Settings' : 'Enable'}
        size="sm"
        variant="solid"
        isLoading={isRequesting}
        disabled={isRequesting}
        onPress={needsSettings ? openPermissionSettings : requestPermission}
        style={{ minWidth: 92 }}
      />
    </View>
  );
}
