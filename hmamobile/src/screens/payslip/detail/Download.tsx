import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Alert, Linking, View } from 'react-native';
import HMABadge from 'src/components/styled/atoms/badge';
import HMAButton from 'src/components/styled/atoms/button';
import HMADivider from 'src/components/styled/atoms/divider';
import HMALoader from 'src/components/styled/atoms/loader';
import HMAText from 'src/components/styled/atoms/text';
import HMATextInputMolecule from 'src/components/styled/molecules/input';
import { blendWithWhite } from 'src/function/colorCorrection';
import { useTheme } from 'src/hooks/useTheme';
import axiosInstance from 'src/services/axiosInstance';

const downloadPayslip = async ({ payslip_id }: { payslip_id: number }) => {
  return await axiosInstance.get(`/api/payslips/${payslip_id}/access`);
};

const requestPayslipDownload = async ({
  payslip_id,
  reason,
}: {
  payslip_id: number;
  reason: string;
}) => {
  return await axiosInstance.post(
    `/api/payslips/${payslip_id}/download-request`,
    { reason },
  );
};

const statusOfPayslipDownloadRequest = async ({
  payslip_id,
}: {
  payslip_id: number;
}) => {
  return await axiosInstance.get(`/api/payslips/${payslip_id}/download-status`);
};

export default function Download({ payslip }: { payslip: any }) {
  const [reason, setReason] = useState('');
  const { spacing, colors } = useTheme();
  const { mutate, isPending } = useMutation({
    mutationKey: ['download/payslip'],
    mutationFn: downloadPayslip,
  });

  const {
    data: status,
    isLoading,
    error,
    refetch: refetchStatus,
  } = useQuery({
    queryKey: ['download/payslip/status', payslip?.payslip_id],
    queryFn: () =>
      statusOfPayslipDownloadRequest({ payslip_id: payslip?.payslip_id }),
  });
  const { mutate: requestDownloadMutate, isPending: isRequestPending } =
    useMutation({
      mutationKey: ['request/payslip/download'],
      mutationFn: requestPayslipDownload,
    });

  console.log('status: ', status, error);

  const handleDownload = () => {
    mutate(
      { payslip_id: payslip?.payslip_id },
      {
        async onSuccess(data) {
          const url = data?.view_url;
          Linking.openURL(url);
        },
        onError(error) {
          Alert.alert(String(error?.message || 'Something went wrong'));
        },
      },
    );
  };

  const requestDownload = () => {
    requestDownloadMutate(
      {
        payslip_id: payslip?.payslip_id,
        reason,
      },
      {
        onSuccess(data) {
          console.log('data ===> ', data);
        },
        onError(error) {
          Alert.alert(JSON.stringify(error?.message || 'Something went wrong'));
        },
        onSettled() {
          refetchStatus();
        },
      },
    );
  };

  if (isRequestPending || isLoading) return <HMALoader />;
  if (status?.can_request)
    return (
      <>
        <HMATextInputMolecule
          style={{ backgroundColor: colors.background }}
          placeholder="Enter reason for payslip download"
          label=""
          onChangeText={setReason}
          value={reason}
        />
        <HMAButton
          variant="ghost"
          // style={{ margin: spacing.md }}
          onPress={requestDownload}
          isLoading={isPending}
          title="Request Payslip Download"
        />
        {['rejected', 'approved'].includes(status?.download_status) && (
          <ShowStatus status={status} />
        )}
      </>
    );
  if (status?.download_allowed)
    return (
      <>
        <HMAButton
          variant="ghost"
          // style={{ margin: spacing.md }}
          onPress={handleDownload}
          isLoading={isPending}
          title="Download Payslip"
        />
        {['rejected', 'approved'].includes(status?.download_status) && (
          <ShowStatus status={status} />
        )}
      </>
    );
  if (status?.download_status == 'pending') {
    return (
      <>
        <HMAText
          align="center"
          style={{ margin: spacing.md, letterSpacing: 0.5 }}
          color={'textSecondary'}
        >
          Request Pending{' '}
          {status?.pending_with ? `with ${status?.pending_with}` : ''}
        </HMAText>
      </>
    );
  }
}

const ShowStatus = ({ status }: { status: any }) => {
  const { colors, spacing, metrics } = useTheme();
  const isRejected = status?.download_status == 'rejected';
  const color = isRejected ? colors.error : colors.success;
  return (
    <>
      <HMADivider />
      <View
        style={{
          padding: spacing.md,
          backgroundColor: blendWithWhite(color, 0.8),
          // borderRadius: metrics.radius.sm,
        }}
      >
        <HMAText color={isRejected ? 'error' : 'success'} size="small">
          {isRejected
            ? `Rejected \n Reason: ${
                status?.rejection_reason || 'No reason provided'
              }`
            : 'Approved'}
        </HMAText>
      </View>
    </>
  );
};
