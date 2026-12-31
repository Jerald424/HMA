import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Alert, Image, ScrollView, TouchableOpacity, View } from 'react-native';
import Pdf from 'react-native-pdf';
import Container from 'src/components/styled/atoms/container';
import HMACard from 'src/components/styled/atoms/card';
import HMABadge from 'src/components/styled/atoms/badge';
import HMAButton from 'src/components/styled/atoms/button';
import HMADivider from 'src/components/styled/atoms/divider';
import HMAIcon from 'src/components/styled/atoms/icon';
import HMALoader from 'src/components/styled/atoms/loader';
import HMAModal from 'src/components/styled/atoms/modal';
import HMAText from 'src/components/styled/atoms/text';
import Toast, { toastRefFn } from 'src/components/styled/atoms/toast';
import HMAModalTemplate from 'src/components/styled/template/modal';
import { useTheme } from 'src/hooks/useTheme';
import {
  acknowledgeAnnouncement,
  downloadAnnouncementAttachment,
  getAnnouncementAttachmentSource,
  getAnnouncementErrorMessage,
} from '../api';
import type { AnnouncementAttachment, HRAnnouncement } from '../types';
import { getAnnouncementPriority, getAnnouncementStatus } from '../list';

function formatDate(value: unknown): string {
  if (typeof value !== 'string' || !value) return '';
  const date = new Date(value.replace(' ', 'T'));
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function isImageAttachment(attachment: AnnouncementAttachment): boolean {
  const mime = attachment.mimetype?.toLowerCase() ?? '';
  const name = attachment.name.toLowerCase();
  return (
    mime.startsWith('image/') || /\.(png|jpe?g|gif|webp|heic)$/i.test(name)
  );
}

function isPdfAttachment(attachment: AnnouncementAttachment): boolean {
  const mime = attachment.mimetype?.toLowerCase() ?? '';
  return mime === 'application/pdf' || /\.pdf$/i.test(attachment.name);
}

export default function AnnouncementDetail({ route }: any) {
  const { spacing, colors, metrics } = useTheme();
  const toastRef = useRef<toastRefFn>(null);
  const queryClient = useQueryClient();
  const initialAnnouncement = route?.params?.announcement as HRAnnouncement;
  const [announcement, setAnnouncement] =
    useState<HRAnnouncement>(initialAnnouncement);
  const [showAcknowledgeConfirmation, setShowAcknowledgeConfirmation] =
    useState(false);
  const [previewImage, setPreviewImage] = useState<string>();
  const [previewPdf, setPreviewPdf] = useState<{
    uri: string;
    headers: Record<string, string>;
  }>();
  const [isDownloading, setIsDownloading] = useState(false);
  console.log('announcement: ', announcement);
  const status = getAnnouncementStatus(announcement);
  const priority = getAnnouncementPriority(announcement);

  const { mutate, isPending } = useMutation({
    mutationKey: ['acknowledge-announcement', announcement.id],
    mutationFn: acknowledgeAnnouncement,
  });

  const canAcknowledge =
    announcement.requires_ack === true && !announcement.acknowledged_at;

  const updateCachedAnnouncement = (
    update: (current: HRAnnouncement) => HRAnnouncement,
  ) => {
    queryClient.setQueryData<HRAnnouncement[]>(
      ['hr-announcements'],
      current =>
        current?.map(item =>
          item.id === announcement.id ? update(item) : item,
        ) ?? current,
    );
  };

  const handleAcknowledge = () => {
    if (isPending) return;
    setShowAcknowledgeConfirmation(false);
    mutate(announcement.id, {
      onSuccess(data) {
        setAnnouncement(current => ({
          ...current,
          acknowledged_at: data.acknowledged_at || new Date().toISOString(),
        }));
        updateCachedAnnouncement(current => ({
          ...current,
          acknowledged_at: data.acknowledged_at || new Date().toISOString(),
        }));
        toastRef.current?.showToast?.('Announcement acknowledged.', 'success');
      },
      onError(error) {
        if (
          typeof error === 'object' &&
          error !== null &&
          'statusCode' in error &&
          (error as { statusCode?: number }).statusCode === 409
        ) {
          setAnnouncement(current => ({
            ...current,
            requires_ack: false,
          }));
          updateCachedAnnouncement(current => ({
            ...current,
            requires_ack: false,
          }));
          toastRef.current?.showToast?.(
            'Acknowledgment is not required for this announcement.',
            'info',
          );
          return;
        }
        Alert.alert(
          'Acknowledgment failed',
          getAnnouncementErrorMessage(error),
        );
      },
    });
  };

  const openAttachment = async (
    attachment: AnnouncementAttachment,
  ): Promise<void> => {
    try {
      setIsDownloading(true);
      if (isImageAttachment(attachment)) {
        const filePath = await downloadAnnouncementAttachment({
          announcementId: announcement.id,
          attachmentId: attachment.id,
          fileName: attachment.name,
        });
        setPreviewImage(`file://${filePath}`);
      } else if (isPdfAttachment(attachment)) {
        const source = await getAnnouncementAttachmentSource(
          announcement.id,
          attachment.id,
        );
        setPreviewPdf(source);
      }
    } catch (error) {
      Alert.alert(
        'Unable to open attachment',
        getAnnouncementErrorMessage(error),
      );
    } finally {
      setIsDownloading(false);
    }
  };

  const downloadAttachment = async (
    attachment: AnnouncementAttachment,
  ): Promise<void> => {
    try {
      setIsDownloading(true);
      await downloadAnnouncementAttachment({
        announcementId: announcement.id,
        attachmentId: attachment.id,
        fileName: attachment.name,
      });
      toastRef.current?.showToast?.(
        `Saved to app documents: ${attachment.name}`,
        'success',
      );
    } catch (error) {
      Alert.alert('Download failed', getAnnouncementErrorMessage(error));
    } finally {
      setIsDownloading(false);
    }
  };

  const attachmentCount = announcement.attachments?.length ?? 0;

  return (
    <Container padding={0}>
      <Toast ref={toastRef} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          padding: spacing.md,
          paddingBottom: spacing.xl,
        }}
      >
        <HMACard
          cmpType="View"
          style={{
            borderRadius: metrics.radius.lg,
            padding: spacing.md,
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'flex-start',
              marginBottom: spacing.sm,
            }}
          >
            <HMAText
              variant="title"
              size="title"
              style={{ flex: 1, paddingRight: spacing.sm }}
            >
              {announcement.title}
            </HMAText>
            <HMABadge label={status.label} size="sm" color={status.color} />
          </View>
          {priority && (
            <HMABadge
              label={`${priority} priority`}
              size="xs"
              color="primary"
              style={{ marginBottom: spacing.sm }}
            />
          )}
          <HMAText
            size="small"
            color="textSecondary"
            style={{ lineHeight: 22 }}
          >
            {announcement.body}
          </HMAText>
          <HMADivider space="md" />
          <View>
            {typeof announcement.publish_at === 'string' && (
              <View style={{ flexDirection: 'row', marginBottom: spacing.xs }}>
                <HMAText size="xs" color="textSecondary" style={{ width: 70 }}>
                  Published
                </HMAText>
                <HMAText size="xs" style={{ flex: 1 }}>
                  {formatDate(announcement.publish_at)}
                </HMAText>
              </View>
            )}
            {typeof announcement.expires_at === 'string' && (
              <View style={{ flexDirection: 'row', marginBottom: spacing.xs }}>
                <HMAText size="xs" color="textSecondary" style={{ width: 70 }}>
                  Expires
                </HMAText>
                <HMAText size="xs" style={{ flex: 1 }}>
                  {formatDate(announcement.expires_at)}
                </HMAText>
              </View>
            )}
            {typeof announcement.acknowledged_at === 'string' && (
              <View style={{ flexDirection: 'row' }}>
                <HMAText size="xs" color="textSecondary" style={{ width: 70 }}>
                  Acknowledged
                </HMAText>
                <HMAText size="xs" color="success" style={{ flex: 1 }}>
                  {formatDate(announcement.acknowledged_at)}
                </HMAText>
              </View>
            )}
          </View>
        </HMACard>

        {attachmentCount > 0 && (
          <View style={{ marginTop: spacing.md }}>
            <HMAText variant="title" size="large">
              Attachments · {attachmentCount}
            </HMAText>
            <HMADivider space="sm" />
            {announcement.attachments?.map(attachment => (
              <HMACard
                key={String(attachment.id)}
                cmpType="View"
                style={{
                  borderRadius: metrics.radius.lg,
                  padding: spacing.sm,
                  marginBottom: spacing.sm,
                }}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                  }}
                >
                  <View
                    style={{
                      width: 42,
                      height: 42,
                      borderRadius: metrics.radius.md,
                      backgroundColor: colors.lightBackground,
                      alignItems: 'center',
                      justifyContent: 'center',
                      marginRight: spacing.sm,
                    }}
                  >
                    <HMAIcon
                      name={isPdfAttachment(attachment) ? 'document' : 'clip'}
                      size="md"
                    />
                  </View>
                  <View style={{ flex: 1, marginRight: spacing.sm }}>
                    <HMAText numberOfLines={2} variant="title" size="small">
                      {attachment.name}
                    </HMAText>
                    <HMAText size="xs" color="textSecondary">
                      {isPdfAttachment(attachment)
                        ? 'PDF'
                        : isImageAttachment(attachment)
                        ? 'Image'
                        : attachment.mimetype || 'Attachment'}
                    </HMAText>
                  </View>
                  <HMAButton
                    size="sm"
                    variant="outline"
                    title="Open"
                    disabled={isDownloading}
                    onPress={() => openAttachment(attachment)}
                  />
                </View>
                <HMADivider space="xs" />
                <HMAButton
                  size="sm"
                  variant="ghost"
                  title="Download"
                  disabled={isDownloading}
                  isLoading={isDownloading}
                  onPress={() => downloadAttachment(attachment)}
                />
              </HMACard>
            ))}
          </View>
        )}

        {canAcknowledge && (
          <View style={{ marginTop: spacing.md }}>
            <HMAButton
              title="Acknowledge"
              isLoading={isPending}
              disabled={isPending}
              onPress={() => setShowAcknowledgeConfirmation(true)}
            />
          </View>
        )}
      </ScrollView>

      <HMAModalTemplate
        isVisible={showAcknowledgeConfirmation}
        variant="warning"
        headingProps={{ children: 'Acknowledge announcement?' }}
        descriptionProps={{
          children:
            'By proceeding, you confirm that you have read and understood this announcement.',
        }}
        cancelTextProps={{
          children: 'Cancel',
          onPress: () => setShowAcknowledgeConfirmation(false),
        }}
        okTextProps={{
          children: isPending ? 'Submitting...' : 'Acknowledge',
          onPress: handleAcknowledge,
        }}
      />

      <HMAModal
        isVisible={!!previewImage}
        onBackdropPress={() => setPreviewImage(undefined)}
        onBackButtonPress={() => setPreviewImage(undefined)}
        style={{ margin: 0 }}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: '#000',
            justifyContent: 'center',
          }}
        >
          {previewImage && (
            <Image
              source={{ uri: previewImage }}
              resizeMode="contain"
              style={{ width: '100%', height: '80%' }}
            />
          )}
          <TouchableOpacity
            onPress={() => setPreviewImage(undefined)}
            style={{ position: 'absolute', top: 44, right: 20 }}
          >
            <HMAIcon name="arrow_down" size="md" />
          </TouchableOpacity>
        </View>
      </HMAModal>

      <HMAModal
        isVisible={!!previewPdf}
        onBackdropPress={() => setPreviewPdf(undefined)}
        onBackButtonPress={() => setPreviewPdf(undefined)}
        style={{ margin: 0 }}
      >
        <View style={{ flex: 1, backgroundColor: colors.background }}>
          <View
            style={{
              paddingTop: 44,
              paddingHorizontal: spacing.md,
              paddingBottom: spacing.sm,
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            <HMAText variant="title" style={{ flex: 1 }}>
              PDF Preview
            </HMAText>
            <TouchableOpacity onPress={() => setPreviewPdf(undefined)}>
              <HMAIcon name="arrow_down" size="md" />
            </TouchableOpacity>
          </View>
          {previewPdf && (
            <Pdf
              trustAllCerts={false}
              source={{
                uri: previewPdf.uri,
                headers: previewPdf.headers,
                cache: false,
              }}
              style={{ flex: 1 }}
              onError={() =>
                toastRef.current?.showToast?.(
                  'Unable to preview this PDF.',
                  'error',
                )
              }
            />
          )}
        </View>
      </HMAModal>

      {isDownloading && (
        <View
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: 0,
            bottom: 0,
            backgroundColor: 'rgba(0,0,0,0.12)',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <HMALoader />
        </View>
      )}
    </Container>
  );
}
