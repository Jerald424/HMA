import axiosInstance from 'src/services/axiosInstance';

export const fetchNotificationApi = async ({
  employee_id,
}: {
  employee_id: number;
}) => {
  // return await axiosInstance.get(`/api/notifications/${employee_id}?limit=100`);
  return await axiosInstance.get(
    `api/mobile/notifications?page=1&limit=100&unread=false`,
  );
};
