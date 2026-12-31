import axiosInstance from 'src/services/axiosInstance';
import { initialAttendanceFilter } from '..';
import {
  getRangeForPeriod,
  jsDateToDDMMYYYY,
} from 'src/function/dateConversion';

type fetchAttendanceProps = {
  offset: number;
} & typeof initialAttendanceFilter;
export const LIMIT = 10;

//{{baseURL}}/attendance-list?offset=0&limit=10&date-from=10/10/2025&date-to=25/10/2025&project_id=555

export default function fetchAttendanceApi({
  offset,
  date,
  project_id,
}: fetchAttendanceProps) {
  const params: any = { offset, limit: LIMIT };
  if (date == 'today') {
    const dt = jsDateToDDMMYYYY(new Date());
    params.date_from = dt;
    params.date_to = dt;
  } else if (!!date) {
    const { start, end } = getRangeForPeriod(date);
    params.date_from = start;
    params.date_to = end;
  }
  if (!!project_id) params.project_id = project_id;
  return axiosInstance.post('/api/employee/attendance/list', { params });
}
