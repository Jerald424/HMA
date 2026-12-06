import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Alert, Linking } from 'react-native';
import HMAButton from 'src/components/styled/atoms/button';
import HMALoader from 'src/components/styled/atoms/loader';
import HMATextInputMolecule from 'src/components/styled/molecules/input';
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
        reason: 'Test reason',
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
  if (true)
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
      </>
    );
  return (
    <HMAButton
      variant="ghost"
      // style={{ margin: spacing.md }}
      onPress={handleDownload}
      isLoading={isPending}
      title="Download Payslip"
    />
  );
}
