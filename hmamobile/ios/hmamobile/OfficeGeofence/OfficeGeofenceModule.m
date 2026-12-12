#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>

@interface RCT_EXTERN_MODULE(OfficeGeofence, RCTEventEmitter)

RCT_EXTERN_METHOD(
  setAuth:(NSString *)token
  baseUrl:(NSString *)baseUrl
  resolver:(RCTPromiseResolveBlock)resolve
  rejecter:(RCTPromiseRejectBlock)reject
)

RCT_EXTERN_METHOD(
  startOfficeTracking:(NSString *)officeID
  latitude:(double)latitude
  longitude:(double)longitude
  radiusMeters:(double)radiusMeters
  attendanceApi:(NSString *)attendanceApi
  resolver:(RCTPromiseResolveBlock)resolve
  rejecter:(RCTPromiseRejectBlock)reject
)

RCT_EXTERN_METHOD(
  stopOfficeTracking:(RCTPromiseResolveBlock)resolve
  rejecter:(RCTPromiseRejectBlock)reject
)

RCT_EXTERN_METHOD(
  getPendingCheckout:(RCTPromiseResolveBlock)resolve
  rejecter:(RCTPromiseRejectBlock)reject
)

@end
