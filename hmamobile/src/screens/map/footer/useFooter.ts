import { useMutation } from '@tanstack/react-query';
import attendanceEntryApi from '../api/attendanceEntryApi';
import { useMemo, useRef, useState } from 'react';
import { useUserInfo } from 'src/redux/hooks';
import isInsideGeofence from 'src/function/findUserInsideGeoLocation';
import { makeColonDate } from 'src/function/dateConversion';
import { alertRefProp } from 'src/components/styled/template/modal/alert';
import useLastAttendanceRecord from '../hooks/useLastAttendanceRecord';
import isEmpty from 'lodash/isEmpty';
import useGeofenceRestriction from '../hooks/useGeofenceRestriction';
import { useModal } from 'react-native-modalfy';
import { faceVerifyRefProp } from 'src/components/layout/faceVerify';
import {
  ensureOfficeTrackingLocationPermission,
  ensureCheckoutNotificationPermission,
} from 'src/function/locationPermission';
import {
  startOfficeTracking,
  stopOfficeTracking,
} from 'src/native/OfficeGeofence';

type TrackableOffice = {
  project?: { id?: number | string };
  lat?: number | string | null;
  long?: number | string | null;
  radius?: number | string | null;
};

type AttendanceUserInfo = {
  offices?: TrackableOffice[];
  isFaceVerify?: boolean;
};

export default function useFooter({
  userLocation,
}: {
  userLocation: { longitude: number; latitude: number };
}) {
  const { data: userInfoData } = useUserInfo();
  const userInfo = userInfoData as AttendanceUserInfo | null;
  const [modalType, setModalType] = useState('');
  const alertRef = useRef<alertRefProp>(null);
  const officesRef = useRef(null);
  const { openModal, closeModal } = useModal();
  const faceVerifyRef = useRef<faceVerifyRefProp>(null);

  const {
    data: lastAttendanceRecord,
    refetch,
    isFetching: isLoadingLastAttendance,
  } = useLastAttendanceRecord();
  const {
    no_geofence_restriction,
    no_geofence_restriction_default_project_id,
  } = useGeofenceRestriction();

  const { mutate: markAttendance, isPending } = useMutation({
    mutationKey: ['mark/attendance'],
    mutationFn: attendanceEntryApi,
  });

  const isCheckIn = !!lastAttendanceRecord?.check_in;
  const isCheckOut = !!lastAttendanceRecord?.check_out;

  const isIn = !!!lastAttendanceRecord || isCheckOut;

  const matchedOffice = useMemo(() => {
    try {
      //NEED TO CHANGE
      // return userInfo?.offices?.[5];
      return userInfo?.offices?.find(office =>
        isInsideGeofence(
          {
            latitude: Number(office?.lat),
            longitude: Number(office?.long),
            radius: Number(office?.radius),
          },
          userLocation?.latitude,
          userLocation?.longitude,
        ),
      );
    } catch (error) {}
  }, [userLocation, userInfo]);

  const isGeofenceEnabled =
    !isEmpty(matchedOffice) ||
    no_geofence_restriction ||
    no_geofence_restriction_default_project_id;

  const afterVerify = () => {
    if (no_geofence_restriction || no_geofence_restriction_default_project_id)
      officesRef?.current?.open?.();
    else if (!!matchedOffice) setModalType(isIn ? 'in' : 'out');
  };

  const onPress = () => {
    if (userInfo?.isFaceVerify) {
      faceVerifyRef?.current?.onVerify?.();
      return;
    }
    afterVerify();
  };

  const onAttendance = async (arg?: { project_id: number }) => {
    // arg = arg ?? {
    //   project_id: matchedOffice?.project?.id,
    //   latitude: userLocation?.latitude,
    //   longitude: userLocation?.longitude,
    // };
    const projectId = arg?.project_id ?? matchedOffice?.project?.id;
    const trackingOffice = userInfo?.offices?.find(
      office => String(office?.project?.id) === String(projectId),
    );
    const hasOfficeCoordinates =
      trackingOffice?.lat !== null &&
      trackingOffice?.lat !== undefined &&
      trackingOffice?.long !== null &&
      trackingOffice?.long !== undefined;
    const officeLatitude = Number(trackingOffice?.lat);
    const officeLongitude = Number(trackingOffice?.long);
    const officeRadius = Number(trackingOffice?.radius);
    const canTrackOffice =
      projectId !== undefined &&
      projectId !== null &&
      hasOfficeCoordinates &&
      Number.isFinite(officeLatitude) &&
      Number.isFinite(officeLongitude) &&
      Number.isFinite(officeRadius) &&
      officeRadius > 0;
    let hasTrackingPermission = false;
    let hasNotificationPermission = false;
    if (isIn && canTrackOffice) {
      try {
        hasTrackingPermission = await ensureOfficeTrackingLocationPermission();
      } catch (error) {
        console.error('Unable to request office tracking permission:', error);
      }
      try {
        hasNotificationPermission =
          await ensureCheckoutNotificationPermission();
      } catch (error) {
        console.error('Unable to request checkout notification permission:', error);
      }
    }

    const payload = {
      type: isIn ? 'in' : 'out',
      project_id: projectId,
      latitude: userLocation?.latitude,
      longitude: userLocation?.longitude,
      date: makeColonDate(new Date()),
      mode: 'manual',
    };
    setModalType('');
    console.log('payload: ', payload);
    openModal('Loader');
    if (!isIn) {
      try {
        await stopOfficeTracking();
      } catch (error) {
        console.error('Unable to stop office tracking before manual checkout:', error);
      }
    }
    markAttendance(
      { payload },
      {
        onSuccess(data) {
          console.log('DATA: ', data);
          if (isIn && canTrackOffice && hasTrackingPermission) {
            startOfficeTracking(
              projectId,
              officeLatitude,
              officeLongitude,
              officeRadius,
              'direct',
            ).catch(error => {
              console.error('Unable to start office background tracking:', error);
              alertRef?.current?.showAlert?.({
                variant: 'error',
                message: `Check-in succeeded, but automatic checkout could not be started. ${
                  error instanceof Error ? error.message : ''
                }`.trim(),
                title: 'Background tracking unavailable',
              });
            });
          }
          const needsBackgroundPermission =
            isIn && canTrackOffice && !hasTrackingPermission;
          const needsNotificationPermission =
            isIn && canTrackOffice && !hasNotificationPermission;
          const needsOfficeConfig =
            isIn && projectId !== undefined && projectId !== null && !canTrackOffice;
          alertRef?.current?.showAlert?.(
            needsBackgroundPermission
              ? {
                  variant: 'error',
                  message:
                    'Check-in succeeded, but Always location permission is required for automatic checkout.',
                  title: 'Background tracking unavailable',
                }
              : needsNotificationPermission
              ? {
                  variant: 'error',
                  message:
                    'Automatic checkout will work, but notifications are disabled. Allow notifications to be alerted when checked out.',
                  title: 'Checkout notifications disabled',
                }
              : needsOfficeConfig
              ? {
                  variant: 'error',
                  message:
                    'Check-in succeeded, but the selected office has invalid or incomplete location settings.',
                  title: 'Background tracking unavailable',
                }
              : {
                  variant: 'success',
                  message: `Check ${isIn ? 'in' : 'out'} successfully`,
                  title: 'Success',
                },
          );
        },
        onError(error) {
          console.log('error: ', error);
          alertRef?.current?.showAlert?.({
            variant: 'error',
            message: error?.Message ?? 'Something went wrong',
            title: 'Oops!',
          });
        },
        onSettled() {
          refetch();
          closeModal('Loader');
        },
      },
    );
  };

  return {
    onAttendance,
    matchedOffice,

    modalType,
    setModalType,
    alertRef,
    isCheckIn,
    lastAttendanceRecord,
    isCheckOut,
    isLoadingLastAttendance,
    isGeofenceEnabled,
    isIn,
    onPress,
    officesRef,
    faceVerifyRef,
    afterVerify,
  };
}
