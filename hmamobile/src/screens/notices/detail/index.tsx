import type { ReactNode } from 'react';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  TextInput,
  View,
} from 'react-native';
import HMAButton from 'src/components/styled/atoms/button';
import Container from 'src/components/styled/atoms/container';
import HMAText from 'src/components/styled/atoms/text';
import { useTheme } from 'src/hooks/useTheme';
import {
  acknowledgeEmployeeNotice,
  fetchEmployeeNoticeDetail,
  getNoticeErrorMessage,
  rejectEmployeeNotice,
} from '../api';
import type { EmployeeNoticeDetail } from '../types';
import { blendWithWhite } from 'src/function/colorCorrection';
import HMATextInput from 'src/components/styled/atoms/input';

const noticeListQueryKey = ['employee/notices/list'];
const noticeDetailQueryKey = (noticeId: number) => [
  'employee/notices/detail',
  noticeId,
];

export default function NoticeDetailScreen({ route, navigation }) {
  const noticeId: number | undefined = Number(route?.params?.noticeId);
  console.log('noticeId: ', noticeId);
  const { colors, spacing, metrics } = useTheme();
  const queryClient = useQueryClient();
  const [rejectReason, setRejectReason] = useState('');
  const detailQuery = useQuery({
    queryKey: noticeDetailQueryKey(typeof noticeId === 'number' ? noticeId : 0),
    enabled: typeof noticeId === 'number' && Number.isInteger(noticeId),
    queryFn: () => {
      if (typeof noticeId !== 'number' || !Number.isInteger(noticeId)) {
        throw new Error('A valid notice ID is required.');
      }
      return fetchEmployeeNoticeDetail(noticeId);
    },
  });

  const hasValidNoticeId =
    typeof noticeId === 'number' && Number.isInteger(noticeId);

  const onActionSuccess = async (action: string, id: number) => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: noticeListQueryKey }),
      queryClient.invalidateQueries({ queryKey: noticeDetailQueryKey(id) }),
    ]);
    Alert.alert(
      action === 'acknowledge' ? 'Notice acknowledged' : 'Notice rejected',
      'Your response has been submitted.',
      [{ text: 'Done', onPress: () => navigation.goBack() }],
    );
  };

  const acknowledgeMutation = useMutation({
    mutationFn: acknowledgeEmployeeNotice,
    onSuccess: (_, id) => onActionSuccess('acknowledge', id),
  });
  const rejectMutation = useMutation({
    mutationFn: rejectEmployeeNotice,
    onSuccess: (_, variables) => onActionSuccess('reject', variables.noticeId),
  });

  if (!hasValidNoticeId) {
    return (
      <Container>
        <View
          style={{
            alignItems: 'center',
            flex: 1,
            justifyContent: 'center',
            padding: spacing.md,
          }}
        >
          <HMAText variant="title" align="center">
            Notice not found
          </HMAText>
          <HMAText
            size="small"
            color="textSecondary"
            align="center"
            style={{ marginTop: spacing.sm }}
          >
            Return to the notice list and choose a notice to review.
          </HMAText>
        </View>
      </Container>
    );
  }

  if (!detailQuery.data) {
    return (
      <Container>
        {detailQuery.isPending ? (
          <View
            style={{
              alignItems: 'center',
              flex: 1,
              justifyContent: 'center',
            }}
          >
            <ActivityIndicator size="large" color={colors.primary} />
            <HMAText
              size="small"
              color="textSecondary"
              style={{ marginTop: spacing.md }}
            >
              Loading notice details...
            </HMAText>
          </View>
        ) : (
          <View
            style={{
              alignItems: 'center',
              flex: 1,
              justifyContent: 'center',
              padding: spacing.md,
            }}
          >
            <HMAText variant="title" align="center">
              Could not load this notice
            </HMAText>
            <HMAText
              size="small"
              color="textSecondary"
              align="center"
              style={{ marginTop: spacing.sm }}
            >
              {getNoticeErrorMessage(detailQuery.error)}
            </HMAText>
            {typeof noticeId === 'number' && (
              <View style={{ marginTop: spacing.md }}>
                <HMAButton
                  title="Try again"
                  onPress={() => detailQuery.refetch()}
                />
              </View>
            )}
          </View>
        )}
      </Container>
    );
  }

  const notice: EmployeeNoticeDetail = detailQuery.data;
  const isActionPending =
    acknowledgeMutation.isPending || rejectMutation.isPending;
  const actionError = acknowledgeMutation.error || rejectMutation.error;
  const canAcknowledge =
    notice.is_pending_action && notice.actions.can_acknowledge;
  const canReject = notice.is_pending_action && notice.actions.can_reject;
  const needsRejectReason = canReject && notice.actions.reject_reason_required;
  const hasRejectReason = rejectReason.trim().length > 0;

  const confirmAcknowledge = () => {
    Alert.alert(
      'Acknowledge this notice?',
      'This confirms that you have received and reviewed the notice.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Acknowledge',
          onPress: () => acknowledgeMutation.mutate(notice.id),
        },
      ],
    );
  };

  const confirmReject = () => {
    if (needsRejectReason && !hasRejectReason) {
      return;
    }
    Alert.alert(
      'Reject this notice?',
      'Your reason will be sent with your response.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reject notice',
          style: 'destructive',
          onPress: () =>
            rejectMutation.mutate({
              noticeId: notice.id,
              reason: rejectReason.trim(),
            }),
        },
      ],
    );
  };

  return (
    <Container padding="md">
      <ScrollView
        contentContainerStyle={{ paddingBottom: spacing.md }}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={{
            backgroundColor: colors.background,
            borderRadius: metrics.radius.lg,
            marginBottom: spacing.md,
            padding: spacing.md,
          }}
        >
          <View
            style={{
              alignSelf: 'flex-start',
              backgroundColor:
                canAcknowledge || canReject
                  ? blendWithWhite(colors.warning, 0.8)
                  : blendWithWhite(colors.success, 0.8),
              borderRadius: metrics.radius.lg,
              marginBottom: spacing.sm,
              paddingHorizontal: spacing.sm,
              paddingVertical: spacing.xs,
            }}
          >
            <HMAText
              size="small"
              style={{
                color:
                  canAcknowledge || canReject ? colors.warning : colors.success,
              }}
            >
              {canAcknowledge || canReject
                ? 'ACTION REQUIRED'
                : notice.state.label}
            </HMAText>
          </View>
          <HMAText variant="title">{notice.reference}</HMAText>
          <HMAText size="small" color="textSecondary" style={{ marginTop: 4 }}>
            Issued {notice.date}
          </HMAText>
          {(canAcknowledge || canReject) && (
            <HMAText
              size="small"
              color="textSecondary"
              style={{ marginTop: spacing.md }}
            >
              Review the information below and choose how you want to respond.
            </HMAText>
          )}
        </View>

        <DetailSection title="Basic information">
          <InfoRow label="Employee" value={notice.basic_information.employee} />
          <InfoRow
            label="Employee code"
            value={notice.basic_information.employee_code}
          />
          <InfoRow
            label="Department"
            value={notice.basic_information.department}
          />
          <InfoRow
            label="Job title"
            value={notice.basic_information.job_title}
          />
          <InfoRow label="Manager" value={notice.basic_information.manager} />
          <InfoRow label="Coach" value={notice.basic_information.coach} />
        </DetailSection>

        <DetailSection title="Notice details">
          <InfoRow
            label="Category"
            value={notice.violation_details.violation_category}
          />
          <InfoRow
            label="Description"
            value={notice.violation_details.violation_description}
          />
          <InfoRow label="Date" value={notice.violation_details.date} />
          <InfoRow label="Comments" value={notice.violation_details.comments} />
        </DetailSection>

        <DetailSection title="Status">
          <InfoRow label="Current status" value={notice.state.label} />
          {notice.reject_reason && (
            <InfoRow label="Rejection reason" value={notice.reject_reason} />
          )}
        </DetailSection>

        {actionError && (
          <View
            style={{
              backgroundColor: '#FFF1F0',
              borderRadius: metrics.radius.md,
              marginBottom: spacing.md,
              padding: spacing.md,
            }}
          >
            <HMAText color="error">
              {getNoticeErrorMessage(actionError)}
            </HMAText>
          </View>
        )}

        {canReject && (
          <View
            style={{
              backgroundColor: colors.background,
              borderColor: colors.border,
              borderRadius: metrics.radius.lg,
              borderWidth: 1,
              marginBottom: spacing.md,
              padding: spacing.md,
            }}
          >
            <HMAText variant="title" size="large">
              Reject notice
            </HMAText>
            <HMAText
              size="small"
              color="textSecondary"
              style={{ marginTop: spacing.xs }}
            >
              {needsRejectReason
                ? 'Please explain why you disagree. This is required.'
                : 'Add a reason to help explain your response.'}
            </HMAText>
            <HMATextInput
              accessibilityLabel="Reason for rejecting the notice"
              editable={!isActionPending}
              multiline
              onChangeText={setRejectReason}
              placeholder="Enter your reason"
              placeholderTextColor={colors.textSecondary}
              textAlignVertical="top"
              value={rejectReason}
              style={{
                borderColor: colors.border,
                borderRadius: metrics.radius.md,
                borderWidth: 1,
                color: colors.textPrimary,
                minHeight: 96,
                marginTop: spacing.md,
                padding: spacing.md,
              }}
            />
            {needsRejectReason && !hasRejectReason && (
              <HMAText
                size="small"
                color="textSecondary"
                style={{ marginTop: spacing.xs }}
              >
                A reason is required to enable rejection.
              </HMAText>
            )}
            <HMAButton
              title={notice.actions.reject_label}
              color="error"
              variant="outline"
              disabled={
                isActionPending || (needsRejectReason && !hasRejectReason)
              }
              isLoading={rejectMutation.isPending}
              onPress={confirmReject}
              style={{ marginTop: spacing.md }}
            />
          </View>
        )}
      </ScrollView>

      {canAcknowledge && (
        <View style={{ paddingTop: spacing.sm }}>
          <HMAButton
            title={notice.actions.acknowledge_label}
            disabled={isActionPending}
            isLoading={acknowledgeMutation.isPending}
            onPress={confirmAcknowledge}
          />
        </View>
      )}
    </Container>
  );
}

function DetailSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const { colors, spacing, metrics } = useTheme();

  return (
    <View
      style={{
        backgroundColor: colors.background,
        borderColor: colors.border,
        borderRadius: metrics.radius.lg,
        borderWidth: 1,
        marginBottom: spacing.md,
        padding: spacing.md,
      }}
    >
      <HMAText variant="title" size="large">
        {title}
      </HMAText>
      <View style={{ marginTop: spacing.sm }}>{children}</View>
    </View>
  );
}

function InfoRow({ label, value }: { label: string; value: string | null }) {
  const { colors, spacing } = useTheme();

  return (
    <View
      style={{
        borderBottomColor: colors.border,
        borderBottomWidth: 1,
        paddingVertical: spacing.sm,
      }}
    >
      <HMAText size="small" color="textSecondary">
        {label}
      </HMAText>
      <HMAText style={{ marginTop: 2 }}>{value || 'Not provided'}</HMAText>
    </View>
  );
}
