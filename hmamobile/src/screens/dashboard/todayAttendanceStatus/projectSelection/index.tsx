import { useMutation } from '@tanstack/react-query';
import { useImperativeHandle, useRef, useState } from 'react';
import { Alert, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import HMAButton from 'src/components/styled/atoms/button';
import HMADivider from 'src/components/styled/atoms/divider';
import HMAText from 'src/components/styled/atoms/text';
import Toast, { toastRefFn } from 'src/components/styled/atoms/toast';
import HMAModalLoader from 'src/components/styled/molecules/loader/modalLoader';
import HMAModalOrganism from 'src/components/styled/organism/modal';
import { formatAttendanceDate } from 'src/function/dateConversion';
import { useTheme } from 'src/hooks/useTheme';
import axiosInstance from 'src/services/axiosInstance';
import { IS_ANDROID, SCREEN_HEIGHT } from 'src/utils/variables';
import {
  ensureBackgroundLocationPermission,
  ensureCheckoutNotificationPermission,
} from 'src/function/locationPermission';
import {
  startOfficeTracking,
  stopOfficeTracking,
} from 'src/native/OfficeGeofence';

export type ProjectSelectionRefProp = {
  onCheckInOut: (arg: 'in' | 'out') => void;
};

// “Params”:{
// 	“type”: “in” | ”out”,
// 	“date”: “03:09:2026 09:02:14”,
// 	“Project_id”: 1441,           // Optional
// 	“Latitude”: 25.276987,     // Optional
// 	“Longitude”: 55.296249   // Optional
// }

const markAtt = async (payload: any) => {
  let params = {
    ...payload,
    date: formatAttendanceDate(),
  };
  console.log('params: ', params);
  return await axiosInstance.post('/api/employee/attendance/mark', { params });
};
export default function ProjectSelection({
  matchedOffice,
  ref,
  onSettled,
}: {
  matchedOffice: any;
  ref?: React.RefObject<ProjectSelectionRefProp | null>;
  onSettled?: () => void;
}) {
  const toastRef = useRef<toastRefFn>(null);
  const [state, setState] = useState<'in' | 'out'>();
  const [selectedOffice, setSelectedOffice] = useState<any>();
  console.log('selectedOffice: ', selectedOffice);
  const { colors } = useTheme();
  const { mutate: markAttMutate, isPending: isLoadingMarkAtt } = useMutation({
    mutationKey: ['markAtt'],
    mutationFn: markAtt,
  });

  const handleOpenModal = (type: 'in' | 'out') => {
    const office = matchedOffice?.[0];

    setState(type);
    setSelectedOffice(office);
  };

  const handleCloseModal = () => {
    setState(undefined);
    setSelectedOffice(undefined);
  };

  const handleConfirm = async () => {
    if (!state || !selectedOffice) {
      return;
    }
    const projectId = selectedOffice?.project?.id ?? selectedOffice?.id;
    const hasOfficeCoordinates =
      selectedOffice?.lat !== null &&
      selectedOffice?.lat !== undefined &&
      selectedOffice?.long !== null &&
      selectedOffice?.long !== undefined;
    const officeLatitude = Number(selectedOffice?.lat);
    const officeLongitude = Number(selectedOffice?.long);
    const officeRadius = Number(selectedOffice?.radius);
    const canTrackOffice =
      projectId !== undefined &&
      projectId !== null &&
      hasOfficeCoordinates &&
      Number.isFinite(officeLatitude) &&
      Number.isFinite(officeLongitude) &&
      Number.isFinite(officeRadius) &&
      officeRadius > 0;
    let hasBackgroundPermission = false;
    let hasNotificationPermission = false;
    if (state === 'in' && canTrackOffice && IS_ANDROID) {
      try {
        hasBackgroundPermission = await ensureBackgroundLocationPermission();
        if (hasBackgroundPermission) {
          hasNotificationPermission =
            await ensureCheckoutNotificationPermission();
        }
      } catch (error) {
        console.error('Unable to request office tracking permissions:', error);
      }
    }
    handleCloseModal();

    markAttMutate(
      {
        type: state,
        project_id: projectId,
        latitude: selectedOffice?.lat,
        longitude: selectedOffice?.long,
      },
      {
        onSuccess(data) {
          console.log('data: ', data);
          if (state === 'in' && canTrackOffice && hasBackgroundPermission) {
            startOfficeTracking(
              projectId,
              officeLatitude,
              officeLongitude,
              officeRadius,
              'employee',
            ).catch(error => {
              console.error('Unable to start office background tracking:', error);
              Alert.alert(
                'Background tracking unavailable',
                'Check-in succeeded, but automatic checkout could not be started.',
              );
            });
          } else if (state === 'out') {
            stopOfficeTracking().catch(error => {
              console.error('Unable to stop office background tracking:', error);
            });
          } else if (
            canTrackOffice &&
            IS_ANDROID &&
            !hasBackgroundPermission
          ) {
            Alert.alert(
              'Background tracking unavailable',
              'Check-in succeeded, but background location permission is required for automatic checkout.',
            );
          } else if (
            canTrackOffice &&
            IS_ANDROID &&
            !hasNotificationPermission
          ) {
            Alert.alert(
              'Checkout notifications disabled',
              'Automatic checkout will work, but notifications are disabled. Allow notifications to be alerted when checked out.',
            );
          }
        },
        onError(error) {
          toastRef.current?.showToast?.(
            error?.message ?? JSON.stringify(error),
            'error',
          );
          console.log('error: ', error);
        },
        onSettled() {
          onSettled?.();
        },
      },
    );
  };

  useImperativeHandle(ref, () => ({
    onCheckInOut: handleOpenModal,
  }));

  const hasMultipleOffices = (matchedOffice?.length ?? 0) > 1;

  return (
    <>
      <Toast ref={toastRef} showMs={10000} />

      <HMAModalOrganism
        isVisible={!!state}
        avatarProps={{ source: require('src/assets/color-icons/gps.png') }}
        descriptionProps={
          hasMultipleOffices
            ? {
                children: `Select the office you want to check ${state} for:`,
              }
            : {
                children: `You are about to check ${state} for ${
                  selectedOffice?.name ?? matchedOffice?.[0]?.name
                }`,
              }
        }
      >
        <ScrollView style={{ maxHeight: SCREEN_HEIGHT / 2 }}>
          {hasMultipleOffices ? (
            <>
              <HMADivider />
              <View style={{ gap: 8 }}>
                {matchedOffice?.map((office: any, index: number) => {
                  const isSelected = selectedOffice?.id === office?.id;

                  return (
                    <TouchableOpacity
                      key={office?.id ?? `${office?.name}-${index}`}
                      onPress={() => setSelectedOffice(office)}
                      style={{
                        borderWidth: 1,
                        borderRadius: 8,
                        borderColor: isSelected
                          ? colors.primary
                          : colors.border,
                        backgroundColor: isSelected
                          ? colors.primary + '20'
                          : colors.background,
                        paddingVertical: 10,
                        paddingHorizontal: 12,
                        marginBottom: 8,
                      }}
                    >
                      <HMAText size="small">{office?.name}</HMAText>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </>
          ) : null}
        </ScrollView>
        <HMADivider />

        <View style={{ flexDirection: 'row' }}>
          <HMAButton
            variant="ghost"
            color="error"
            size="sm"
            style={{ flex: 1 }}
            title="Cancel"
            onPress={handleCloseModal}
          />
          <HMADivider variant="vertical" />
          <HMAButton
            disabled={isLoadingMarkAtt}
            isLoading={isLoadingMarkAtt}
            variant="ghost"
            color="success"
            size="sm"
            style={{ flex: 1 }}
            title="Ok"
            onPress={handleConfirm}
          />
        </View>
      </HMAModalOrganism>
    </>
  );
}
