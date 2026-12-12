# Today Attendance Status

## Purpose
Dashboard card that shows today's check-in/out status, geofence status, and allows check-in/out when the user is inside an office zone (or when no-geofence restriction is enabled).

## Functional Overview
- Loads today's last attendance record (`/api/employee/attendance/list`).
- Resolves user GPS and matches against office geofences from user info.
- Enables Check In / Check Out when `isInsideGeofence` (or no-geofence mode).
- Opens project selection modal for check-in/out confirmation.

## Technical Overview
- Wrapped with `withGPS` for location permission gating.
- Location is fetched on mount via `checkLocationEnabled`, then polled every 60s.
- Geofence match uses `isInsideGeofenceFn` with office lat/long/radius and current coords.

## Key Files
- `src/screens/dashboard/todayAttendanceStatus/index.tsx`
- `src/screens/dashboard/todayAttendanceStatus/useTodayAttendance.ts`
- `src/hoc/withGps.tsx`
- `src/function/locationPermission.ts`
- `src/function/findUserInsideGeoLocation.ts`

## Dependencies
- `@tanstack/react-query`, `@react-native-community/geolocation`, `react-native-permissions`

## Change Log
- 2026-12-09: Fetch location immediately on mount (was only after first 60s interval); add error handling and coords validation so `userLocation` is not left null on simulator/device.
- 2026-12-09: Enable `Notifications` in `react-native-permissions` Podfile setup for auto-checkout alerts.
