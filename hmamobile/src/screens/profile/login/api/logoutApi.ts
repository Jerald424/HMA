import AsyncStorage from '@react-native-async-storage/async-storage';
import axiosInstance from 'src/services/axiosInstance';
import { UUID } from 'src/utils/variables';

export default async function logoutApi() {
  const installation_id = await AsyncStorage.getItem(UUID);

  await axiosInstance.post(`/api/mobile/devices/unregister`, {
    installation_id,
  });
  return await axiosInstance.post('/api/employee/logout', { params: {} });
}
