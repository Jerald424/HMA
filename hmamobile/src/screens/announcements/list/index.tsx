import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import {
  FlatList,
  RefreshControl,
  View,
  ActivityIndicator,
  TouchableOpacity,
} from 'react-native';
import Container from 'src/components/styled/atoms/container';
import HMACard from 'src/components/styled/atoms/card';
import HMABadge from 'src/components/styled/atoms/badge';
import HMADivider from 'src/components/styled/atoms/divider';
import HMAIcon from 'src/components/styled/atoms/icon';
import HMAText from 'src/components/styled/atoms/text';
import HMAButton from 'src/components/styled/atoms/button';
import NoData from 'src/components/layout/noData';
import { useTheme } from 'src/hooks/useTheme';
import { blendWithWhite } from 'src/function/colorCorrection';
import {
  getAnnouncementErrorMessage,
  getAnnouncements,
} from '../api'; 
import type { HRAnnouncement } from '../types';

const toText = (value: unknown): string | undefined =>
  typeof value === 'string'
    ? value
    : typeof value === 'number'
      ? String(value)
      : undefined;

export function getAnnouncementPriority(
  announcement: HRAnnouncement,
): string | undefined {
  return (
    toText(announcement.priority_label) ??
    toText(announcement.priority) ??
    toText(announcement.level)
  );
}

export function getAnnouncementStatus(announcement: HRAnnouncement): {
  label: 'Action Required' | 'Acknowledged' | 'Informational';
  color: 'warning' | 'success' | 'info';
} {
  if (announcement.requires_ack && !announcement.acknowledged_at) {
    return { label: 'Action Required', color: 'warning' };
  }
  if (typeof announcement.acknowledged_at === 'string') {
    return { label: 'Acknowledged', color: 'success' };
  }
  return { label: 'Informational', color: 'info' };
}

function formatDate(value: unknown): string {
  if (typeof value !== 'string' || !value) return '';
  const date = new Date(value.replace(' ', 'T'));
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export default function AnnouncementsList({ navigation }: any) {
  const { colors, spacing, metrics } = useTheme();
  const {
    data = [],
    error,
    isError,
    isPending,
    isFetching,
    refetch,
  } = useQuery({
    queryKey: ['hr-announcements'],
    queryFn: getAnnouncements,
  });

  const actionCount = useMemo(
    () =>
      data.filter(
        item => item.requires_ack && !item.acknowledged_at,
      ).length,
    [data],
  );

  return (
    <Container padding={0}>
      <FlatList
        data={data}
        keyExtractor={item => String(item.id)}
        contentContainerStyle={{
          padding: spacing.md,
          paddingBottom: spacing.xl,
          flexGrow: 1,
        }}
        refreshControl={
          <RefreshControl refreshing={isFetching} onRefresh={refetch} />
        }
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View
            style={{
              backgroundColor: colors.background,
              borderRadius: metrics.radius.lg,
              borderWidth: 1,
              borderColor: colors.border,
              padding: spacing.md,
              marginBottom: spacing.md,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: metrics.radius.md,
                  backgroundColor: blendWithWhite(colors.primary, 0.9),
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginRight: spacing.md,
                }}
              >
                <HMAIcon name="notices" size="md" />
              </View>
              <View style={{ flex: 1 }}>
                <HMAText variant="title" size="title">
                  HR Announcements
                </HMAText>
                <HMAText size="small" color="textSecondary">
                  {actionCount
                    ? `${actionCount} announcement${
                        actionCount === 1 ? '' : 's'
                      } require your attention`
                    : "You're all caught up"}
                </HMAText>
              </View>
            </View>
          </View>
        }
        ListEmptyComponent={
          isPending ? (
            <ActivityIndicator color={colors.primary} />
          ) : isError ? (
            <View
              style={{
                borderWidth: 1,
                borderColor: colors.border,
                borderRadius: metrics.radius.lg,
                backgroundColor: colors.background,
                padding: spacing.md,
              }}
            >
              <HMAText align="center" color="error" variant="title">
                Unable to load announcements
              </HMAText>
              <HMAText
                align="center"
                size="small"
                color="textSecondary"
                style={{ marginVertical: spacing.sm }}
              >
                {getAnnouncementErrorMessage(error)}
              </HMAText>
              <HMAButton title="Retry" onPress={() => refetch()} />
            </View>
          ) : (
            <NoData message="No announcements" />
          )
        }
        renderItem={({ item }) => (
          <AnnouncementCard
            item={item}
            onPress={() =>
              navigation.navigate('Announcement Detail', {
                announcement: item,
              })
            }
          />
        )}
      />
    </Container>
  );
}

function AnnouncementCard({
  item,
  onPress,
}: {
  item: HRAnnouncement;
  onPress: () => void;
}) {
  const { spacing, metrics, colors } = useTheme();
  const status = getAnnouncementStatus(item);
  const priority = getAnnouncementPriority(item);
  const attachmentCount = item.attachments?.length ?? 0;
  const actionRequired = status.label === 'Action Required';

  return (
    <TouchableOpacity activeOpacity={0.75} onPress={onPress}>
      <HMACard
        cmpType="View"
        style={{
          padding: spacing.md,
          marginBottom: spacing.sm,
          borderRadius: metrics.radius.lg,
          borderLeftWidth: 4,
          borderLeftColor: actionRequired ? colors.warning : colors.info,
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'flex-start',
            marginBottom: spacing.xs,
          }}
        >
          <HMAText variant="title" style={{ flex: 1, paddingRight: spacing.sm }}>
            {item.title}
          </HMAText>
          <HMABadge
            label={status.label}
            size="sm"
            color={status.color}
          />
        </View>
        {priority && (
          <HMABadge
            label={`${priority} priority`}
            size="xs"
            color="primary"
            style={{ marginBottom: spacing.xs }}
          />
        )}
        <HMAText
          size="small"
          color="textSecondary"
          numberOfLines={3}
          style={{ lineHeight: 20 }}
        >
          {item.body}
        </HMAText>
        <HMADivider space="sm" />
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <HMAText size="xs" color="textSecondary">
            {formatDate(item.publish_at)}
          </HMAText>
          {attachmentCount > 0 && (
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <HMAIcon name="clip" size="xs" />
              <HMAText size="xs" color="textSecondary" style={{ marginLeft: 4 }}>
                {attachmentCount} attachment{attachmentCount === 1 ? '' : 's'}
              </HMAText>
            </View>
          )}
        </View>
      </HMACard>
    </TouchableOpacity>
  );
}
