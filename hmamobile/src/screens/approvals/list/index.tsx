import { useQuery } from '@tanstack/react-query';
import { FlatList, RefreshControl, TouchableOpacity, View } from 'react-native';
import NoData from 'src/components/layout/noData';
import HMACard from 'src/components/styled/atoms/card';
import Container from 'src/components/styled/atoms/container';
import HMAText from 'src/components/styled/atoms/text';
import useUserId from 'src/hooks/useUserId';
import { useTheme } from 'src/hooks/useTheme';
import axiosInstance from 'src/services/axiosInstance';
import { cStyle } from 'src/utils/style';
import { getLeaveDuration } from 'src/screens/leave/create/useCreate';
import { YYYYMMDDToJsDate } from 'src/function/dateConversion';
import HMADivider from 'src/components/styled/atoms/divider';
import { useUserInfo } from 'src/redux/hooks';

export type Approval = {
  id: string;
  type: string;
  employee: string;
  submitted: string;
  urgency?: string;
};

async function fetchPendingApprovals(managerId: number) {
  return axiosInstance.get(`/api/approvals/pending/${managerId}`);
}

export default function ApprovalsList({ navigation }) {
  const { data: userData } = useUserInfo();
  const employeeCode = userData?.result?.data?.basic_info?.employee_code;
  const managerId = useUserId();
  const { spacing, metrics } = useTheme();
  const { data, isFetching, refetch } = useQuery({
    queryKey: ['pending-approvals', managerId],
    queryFn: () => fetchPendingApprovals(managerId as number),
    enabled: !!managerId,
  });
  const approvals: Approval[] = data?.pending ?? data?.result?.pending ?? [];

  return (
    <Container padding={0}>
      <FlatList
        data={approvals}
        keyExtractor={item => item.id}
        contentContainerStyle={{ padding: spacing.md, flexGrow: 1 }}
        refreshControl={
          <RefreshControl refreshing={isFetching} onRefresh={refetch} />
        }
        ListHeaderComponent={
          <View style={{ marginBottom: spacing.md }}>
            <HMAText size="title">
              Pending approvals ({approvals.length || 0})
            </HMAText>
            <HMAText
              color="textSecondary"
              size="small"
              style={{ marginTop: spacing.xs }}
            >
              Review requests from your team and record a decision.
            </HMAText>
          </View>
        }
        ListEmptyComponent={() => (isFetching ? null : <NoData />)}
        renderItem={({ item }) => {
          const isPayslipDownloadRequest = item?.payslip_download?.payslip_id;

          const isMyLeave = item?.employee_code == employeeCode;
          const isAdvance = item?.salary_advance_id;
          const isAttCorrection = item?.correction_date;
          const dayDuration = getLeaveDuration(
            YYYYMMDDToJsDate(item?.leave_from_date),
            YYYYMMDDToJsDate(item?.leave_to_date),
          );
          return (
            <TouchableOpacity
              // activeOpacity={0.8}
              onPress={() =>
                navigation.navigate('Approval Detail', { approval: item })
              }
            >
              <HMACard
                cmpType="View"
                style={{
                  borderRadius: metrics.radius.lg,
                  padding: spacing.md,
                  marginBottom: spacing.sm,
                  // ...metrics.shadow,
                }}
              >
                <View
                  style={[cStyle.rowAlign, { justifyContent: 'space-between' }]}
                >
                  <View style={{ flex: 1, paddingRight: spacing.sm }}>
                    <HMAText size="regular">{item.type}</HMAText>
                    <HMAText
                      color="textSecondary"
                      size="small"
                      style={{ marginTop: spacing.xs }}
                    >
                      {item.employee}
                    </HMAText>
                    <HMAText
                      color="textSecondary"
                      size="small"
                      style={{ marginTop: spacing.xs }}
                    >
                      Type: {item.type}{' '}
                      {!(
                        isAdvance ||
                        isAttCorrection ||
                        isPayslipDownloadRequest
                      ) && `(${item?.leave_type})`}
                    </HMAText>

                    {isAttCorrection ? (
                      <HMAText
                        color="textSecondary"
                        size="small"
                        style={{ marginTop: 2 }}
                      >
                        {item?.correction_type_label}
                      </HMAText>
                    ) : isAdvance ? (
                      <>
                        <HMAText size="title">
                          {item?.salary_advance_amount}
                        </HMAText>
                      </>
                    ) : (
                      <HMAText
                        color="textSecondary"
                        size="small"
                        style={{ marginTop: 2 }}
                      >
                        {isPayslipDownloadRequest ? (
                          item?.payslip_download?.payslip_reference
                        ) : (
                          <>
                            {item?.leave_from_date} to {item?.leave_to_date} (
                            {dayDuration} Day){+(dayDuration || 0) > 1 && 's'}
                          </>
                        )}
                      </HMAText>
                    )}
                  </View>
                  <View>
                    {isAdvance && <HMAText>{item?.salary_advance_id}</HMAText>}
                    <UrgencyBadge urgency={item?.state} />
                    {isMyLeave && (
                      <>
                        <HMADivider />
                        <UrgencyBadge urgency={'My Leave'} />
                      </>
                    )}
                  </View>
                </View>
                {isAdvance && (
                  <View>
                    <HMADivider space={'xs'} thickness={1} />
                    <HMAText size="small" style={{ fontStyle: 'italic' }}>
                      📝{` `}{' '}
                      {item?.salary_advance_reason || 'No reason provided'}
                    </HMAText>
                  </View>
                )}
              </HMACard>
            </TouchableOpacity>
          );
        }}
      />
    </Container>
  );
}

export function UrgencyBadge({ urgency }: { urgency?: string }) {
  const { colors, spacing, metrics } = useTheme();
  const isHigh = urgency === 'high';
  const bg =
    urgency == 'My Leave' ? colors.success : isHigh ? '#FDE8E8' : '#FFF4D9';
  const textColor =
    urgency == 'My Leave'
      ? colors.background
      : isHigh
      ? colors.error
      : '#A56412';
  return (
    <View
      style={{
        backgroundColor: bg,
        borderRadius: metrics.radius.md,
        paddingHorizontal: spacing.sm,
        paddingVertical: spacing.xs,
      }}
    >
      <HMAText
        size="small"
        style={{
          color: textColor,
          // fontWeight: '600',
          textTransform: 'capitalize',
        }}
      >
        {urgency ?? 'normal'}
      </HMAText>
    </View>
  );
}
