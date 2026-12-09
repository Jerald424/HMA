import axiosInstance from 'src/services/axiosInstance';
import type { EmployeeNotice, EmployeeNoticeDetail } from './types';

type ApiRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is ApiRecord =>
  typeof value === 'object' && value !== null;

const isNullableString = (value: unknown): value is string | null =>
  value === null || typeof value === 'string';

function isEmployeeNotice(value: unknown): value is EmployeeNotice {
  if (
    !isRecord(value) ||
    !isRecord(value.employee) ||
    !isRecord(value.department)
  ) {
    return false;
  }
  if (!isRecord(value.state) || !isRecord(value.actions)) {
    return false;
  }

  return (
    typeof value.id === 'number' &&
    typeof value.reference === 'string' &&
    typeof value.date === 'string' &&
    typeof value.employee.id === 'number' &&
    typeof value.employee.name === 'string' &&
    typeof value.department.id === 'number' &&
    typeof value.department.name === 'string' &&
    typeof value.state.key === 'string' &&
    typeof value.state.label === 'string' &&
    typeof value.is_pending_action === 'boolean' &&
    typeof value.actions.can_acknowledge === 'boolean' &&
    typeof value.actions.can_reject === 'boolean' &&
    typeof value.actions.acknowledge_label === 'string' &&
    typeof value.actions.reject_label === 'string' &&
    typeof value.actions.reject_reason_required === 'boolean' &&
    (value.violation_category === undefined ||
      isNullableString(value.violation_category)) &&
    (value.warning === undefined || isNullableString(value.warning))
  );
}

function isEmployeeNoticeDetail(value: unknown): value is EmployeeNoticeDetail {
  if (
    !isEmployeeNotice(value) ||
    !isRecord(value.basic_information) ||
    !isRecord(value.violation_details)
  ) {
    return false;
  }

  const basic = value.basic_information;
  const violation = value.violation_details;
  return (
    typeof basic.employee === 'string' &&
    typeof basic.employee_code === 'string' &&
    typeof basic.department === 'string' &&
    typeof basic.job_title === 'string' &&
    typeof basic.manager === 'string' &&
    typeof basic.coach === 'string' &&
    isNullableString(violation.violation_category) &&
    isNullableString(violation.violation_description) &&
    typeof violation.date === 'string' &&
    isNullableString(violation.comments) &&
    isNullableString(value.reject_reason)
  );
}

function getSuccessfulResult(response: unknown, action: string): ApiRecord {
  if (!isRecord(response) || !isRecord(response.result)) {
    throw new Error(`The ${action} response was not in the expected format.`);
  }

  const result = response.result;
  if (result.status !== 'success') {
    const message =
      typeof result.message === 'string'
        ? result.message
        : `Unable to ${action}. Please try again.`;
    throw new Error(message);
  }
  return result;
}

export async function fetchEmployeeNotices(): Promise<EmployeeNotice[]> {
  const response: unknown = await axiosInstance.post(
    '/api/employee/notices/list',
    { Params: {} },
  );
  const result = getSuccessfulResult(response, 'load notices');
  if (!Array.isArray(result.records)) {
    throw new Error('The notices response did not contain a records list.');
  }

  const records = result.records;
  if (!records.every(isEmployeeNotice)) {
    throw new Error('The notices response contained an invalid record.');
  }
  return records;
}

export async function fetchEmployeeNoticeDetail(
  noticeId: number,
): Promise<EmployeeNoticeDetail> {
  const response: unknown = await axiosInstance.post(
    '/api/employee/notices/detail',
    { params: { notice_id: noticeId } },
  );
  console.log('response: ', response);
  const result = getSuccessfulResult(response, 'load notice details');

  if (!isEmployeeNoticeDetail(result.record)) {
    throw new Error(
      'The notice details response was not in the expected format.',
    );
  }
  return result.record;
}

export async function acknowledgeEmployeeNotice(
  noticeId: number,
): Promise<void> {
  const response: unknown = await axiosInstance.post(
    '/api/employee/notices/acknowledge',
    { params: { notice_id: noticeId } },
  );
  getSuccessfulResult(response, 'acknowledge notice');
}

export async function rejectEmployeeNotice({
  noticeId,
  reason,
}: {
  noticeId: number;
  reason: string;
}): Promise<void> {
  const response: unknown = await axiosInstance.post(
    '/api/employee/notices/reject',
    { params: { notice_id: noticeId, reason: reason } },
  );
  getSuccessfulResult(response, 'reject notice');
}

export function getNoticeErrorMessage(error: unknown): string {
  if (typeof error === 'string' && error.trim()) {
    return error;
  }
  if (isRecord(error)) {
    if (typeof error.message === 'string' && error.message.trim()) {
      return error.message;
    }
    if (typeof error.Message === 'string' && error.Message.trim()) {
      return error.Message;
    }
    if (isRecord(error.result)) {
      if (
        typeof error.result.message === 'string' &&
        error.result.message.trim()
      ) {
        return error.result.message;
      }
      if (
        typeof error.result.Message === 'string' &&
        error.result.Message.trim()
      ) {
        return error.result.Message;
      }
    }
  }
  return 'Something went wrong. Please try again.';
}
