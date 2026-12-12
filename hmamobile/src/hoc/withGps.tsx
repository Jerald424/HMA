import { useCallback, useEffect, useRef, useState } from 'react';
import { ensureLocationPermission } from 'src/function/locationPermission';
import { promptForEnableLocationIfNeeded } from 'react-native-android-location-enabler';
import { Alert } from 'react-native';
import LocationPermissionModal from 'src/components/layout/locationPermissionModal';
import { IS_ANDROID } from 'src/utils/variables';

const INTERVAL = 60000;
export default function withGPS(Cmp: any) {
  return (props: any) => {
    const [isPermissionEnabled, setIsPermissionEnabled] = useState(false);
    const isMounted = useRef(false);
    const permissionRequestInFlight = useRef(false);

    const fetchPermission = useCallback(async () => {
      if (permissionRequestInFlight.current) return;
      permissionRequestInFlight.current = true;
      try {
        console.log('PERMISSION FETCH: ');
        const isEnabled = await ensureLocationPermission();
        if (isEnabled && IS_ANDROID) {
          await promptForEnableLocationIfNeeded();
        }
        if (isMounted.current) setIsPermissionEnabled(isEnabled);
      } catch (error) {
        console.error('Unable to check location permission:', error);
        if (isMounted.current) setIsPermissionEnabled(false);
      } finally {
        permissionRequestInFlight.current = false;
      }
    }, []);
    useEffect(() => {
      isMounted.current = true;
      fetchPermission();
      const interval = setInterval(() => {
        fetchPermission();
      }, INTERVAL);
      return () => {
        isMounted.current = false;
        clearInterval(interval);
      };
    }, [fetchPermission]);

    if (!isPermissionEnabled)
      return (
        <LocationPermissionModal
          isVisible
          onPermissionEnabled={fetchPermission}
        />
      );

    return <Cmp {...props} />;
  };
}
