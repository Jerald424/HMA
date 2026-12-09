export type EmployeeNotice = {
  id: number;
  reference: string;
  date: string;
  employee: { id: number; name: string };
  department: { id: number; name: string };
  violation_category?: string | null;
  warning?: string | null;
  state: { key: string; label: string };
  is_pending_action: boolean;
  actions: {
    can_acknowledge: boolean;
    can_reject: boolean;
    acknowledge_label: string;
    reject_label: string;
    reject_reason_required: boolean;
  };
};

export type EmployeeNoticeDetail = EmployeeNotice & {
  basic_information: {
    employee: string;
    employee_code: string;
    department: string;
    job_title: string;
    manager: string;
    coach: string;
  };
  violation_details: {
    violation_category: string | null;
    violation_description: string | null;
    date: string;
    comments: string | null;
  };
  reject_reason: string | null;
};
