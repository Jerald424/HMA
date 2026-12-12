import { useNavigation } from '@react-navigation/native';
import { useCallback, useEffect, useRef, useState } from 'react';
import LocationPermissionModal from 'src/components/layout/locationPermissionModal';
import HMAModalLoader from 'src/components/styled/molecules/loader/modalLoader';
import HMAModalOrganism from 'src/components/styled/organism/modal';
import HMAModalTemplate from 'src/components/styled/template/modal';
import {
  checkLocationEnabled,
  ensureLocationPermission,
} from 'src/function/locationPermission';

export default function withLocation(Cmp: any) {
  return (props: any) => {
    const navigation = useNavigation();
    const [isPermissionEnabled, setIsPermissionEnabled] = useState(false);
    const [isLocationOff, setIsLocationOff] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [position, setPosition] = useState<any>();
    const isMounted = useRef(false);
    const permissionRequestInFlight = useRef(false);

    const onCheckLocationOn = useCallback(() => {
      if (isMounted.current) {
        setIsLoading(true);
        setIsLocationOff(false);
      }
      checkLocationEnabled()
        .then(currentPosition => {
          if (isMounted.current) {
            setIsLocationOff(false);
            setPosition(currentPosition);
          }
        })
        .catch(() => {
          if (isMounted.current) setIsLocationOff(true);
        })
        .finally(() => {
          if (isMounted.current) setIsLoading(false);
        });
    }, []);

    const fetchPermission = useCallback(async () => {
      if (permissionRequestInFlight.current) return;
      permissionRequestInFlight.current = true;
      try {
        const isEnabled = await ensureLocationPermission();
        if (!isMounted.current) return;
        if (isEnabled) onCheckLocationOn();
        setIsPermissionEnabled(isEnabled);
      } catch (error) {
        console.error('Unable to check location permission:', error);
        if (isMounted.current) setIsPermissionEnabled(false);
      } finally {
        permissionRequestInFlight.current = false;
      }
    }, [onCheckLocationOn]);

    useEffect(() => {
      isMounted.current = true;
      fetchPermission();
      return () => {
        isMounted.current = false;
      };
    }, [fetchPermission]);

    // if (isLoading) return <HMAModalLoader isVisible />;
    if (!isPermissionEnabled)
      return (
        <LocationPermissionModal
          isVisible
          onPermissionEnabled={fetchPermission}
        />
      );

    if (isLocationOff)
      return (
        <HMAModalOrganism
          isVisible
          avatarProps={{ source: require('src/assets/color-icons/gps.png') }}
          headingProps={{
            children: 'Turn On Location !',
          }}
          descriptionProps={{
            children: 'Please Enable location in mobile to proceed',
          }}
          okTextProps={{
            children: 'Check',
            onPress: onCheckLocationOn,
          }}
          cancelTextProps={{
            children: 'Go Back',
            onPress: navigation.goBack,
          }}
        />
      );
    return <Cmp {...props} position={position} />;
  };
}
