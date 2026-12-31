import { useQuery } from '@tanstack/react-query';
import { useMemo, useRef, useState } from 'react';
import isInsideGeofenceFn from 'src/function/findUserInsideGeoLocation';
import { useUserInfo } from 'src/redux/hooks';
import axiosInstance from 'src/services/axiosInstance';
import { ProjectSelectionRefProp } from './projectSelection';
import {
  formateDate,
  formatToShortDate,
} from 'src/function/dateConversion';

// “Params”:{
// 	“Limit”: 20,
// 	“Date_from”: “02/09/2026”,
// 	“Date_to”: ”02/09/2026”,
// 	“Project_id”: 1441
// }

export const useNoGeoFenceRestriction = () => {
  const { data: userInfo } = useUserInfo();

  return userInfo?.result?.data?.geofence_info?.no_geofence_restriction;
};

const fetchLastAttendanceRecord = async () => {
  const response: any = await axiosInstance.post('/api/employee/attendance/status', {
    params: {
    },
  });
  return response;
};

export default function useTodayAttendance() {
  const { data: userInfo } = useUserInfo();
  const projectSelectionRef = useRef<ProjectSelectionRefProp>(null);
  const is_no_geofence_restriction = useNoGeoFenceRestriction();

  const { data: lastAttendanceRecord, refetch: refetchLastAttendance } =
    useQuery<any>({
      queryKey: ['today/attendance'],
      queryFn: fetchLastAttendanceRecord,
    });

  const lastAttRecord = lastAttendanceRecord?.result;
  const isCheckIn = !!lastAttRecord?.checked_in;
  const isCheckOut = !lastAttRecord?.checked_in && !!lastAttRecord?.check_in;

  const [userLocation, setUserLocation] = useState<{
    longitude: number;
    latitude: number;
  } | null>(null); //12.901703, 80.221103

  const matchedOffice = useMemo(() => {
    try {
      let ofc = userInfo?.result?.data?.geofence_info?.offices;
      // return [ofc?.[0]];
      if (is_no_geofence_restriction) return ofc;
      return ofc?.filter(office =>
        isInsideGeofenceFn(
          {
            latitude: office?.lat,
            longitude: office?.long,
            radius: office?.radius,
          },
          userLocation?.latitude,
          userLocation?.longitude,
        ),
      );
    } catch (error) {}
  }, [userLocation, userInfo, is_no_geofence_restriction]);

  const isInsideGeofence = matchedOffice?.length > 0;

  const handleCheckInOut = () => {
    projectSelectionRef?.current?.onCheckInOut(isCheckIn ? 'out' : 'in');
  };

  const checkInOutTime = useMemo(() => {
    try {
      if (!lastAttRecord) return;
      if (!lastAttRecord?.check_in) return;
      const [checkIn] = [lastAttRecord?.check_in?.split(' ')];
      const isSameDay = true;
      const [formattedCheckIn, formattedCheckOut] = [
        formateDate(lastAttRecord?.check_in),
        formateDate(lastAttRecord?.check_out),
      ];
      return {
        check_in_time: formattedCheckIn?.time,
        check_out_time: formattedCheckOut?.time,
        isSameDay,
        check_in_date: formatToShortDate(checkIn?.[0]),
        check_out_date: undefined,
      };
    } catch (error) {
      console.log('ERROR IN TIME: ', error);
    }
  }, [lastAttRecord]);

  console.log('checkInOutTime: ', checkInOutTime);

  return {
    setUserLocation,
    matchedOffice,
    isCheckIn,
    isInsideGeofence,
    handleCheckInOut,
    projectSelectionRef,
    refetchLastAttendance,
    lastAttRecord,
    checkInOutTime,
    isCheckOut,
    is_no_geofence_restriction,
  };
}
