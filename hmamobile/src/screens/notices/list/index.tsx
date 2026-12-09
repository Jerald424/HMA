import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  TouchableOpacity,
  View,
} from 'react-native';
import Container from 'src/components/styled/atoms/container';
import HMAIcon from 'src/components/styled/atoms/icon';
import HMAText from 'src/components/styled/atoms/text';
import { useTheme } from 'src/hooks/useTheme';
import { fetchEmployeeNotices, getNoticeErrorMessage } from '../api';
import type { EmployeeNotice } from '../types';
import { blendWithWhite } from 'src/function/colorCorrection';

type NoticeFilter = 'all' | 'pending';

export default function NoticesListScreen({ navigation }) {
  const { colors, spacing, metrics } = useTheme();
  const [filter, setFilter] = useState<NoticeFilter>('all');
  const {
    data: notices = [],
    error,
    isError,
    isFetching,
    isPending,
    refetch,
  } = useQuery({
    queryKey: ['employee/notices/list'],
    queryFn: fetchEmployeeNotices,
  });

  console.log('notices: ', notices);

  const pendingCount = notices?.filter?.(
    notice => notice.is_pending_action,
  ).length;
  const visibleNotices = useMemo(
    () =>
      filter === 'pending'
        ? notices?.filter?.(notice => notice.is_pending_action)
        : notices,
    [filter, notices],
  );

  return (
    <Container padding={0}>
      <FlatList
        data={visibleNotices}
        keyExtractor={notice => String(notice.id)}
        contentContainerStyle={{
          padding: spacing.md,
          paddingBottom: spacing.xl,
          flexGrow: 1,
        }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={isFetching} onRefresh={refetch} />
        }
        ListHeaderComponent={
          <View>
            <View
              style={{
                backgroundColor: colors.background,
                borderRadius: metrics.radius.lg,
                padding: spacing.md,
                marginBottom: spacing.lg,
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
                  <HMAText variant="title" style={{ fontSize: 20 }}>
                    Your notices
                  </HMAText>
                  <HMAText size="small" color="textSecondary">
                    Important updates from your organization
                  </HMAText>
                </View>
              </View>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  marginTop: spacing.md,
                  paddingTop: spacing.md,
                  borderTopWidth: 1,
                  borderTopColor: blendWithWhite(colors.border, 0.5),
                }}
              >
                <View
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 4,
                    backgroundColor: pendingCount
                      ? colors.warning
                      : colors.success,
                    marginRight: spacing.sm,
                  }}
                />
                <HMAText size="small" color="textSecondary">
                  {pendingCount
                    ? `${pendingCount} notice${
                        pendingCount === 1 ? '' : 's'
                      } need${pendingCount === 1 ? 's' : ''} your attention`
                    : "You're all caught up"}
                </HMAText>
              </View>
            </View>

            {isError && (
              <ErrorNotice
                message={getNoticeErrorMessage(error)}
                onRetry={refetch}
              />
            )}

            <View
              style={{
                flexDirection: 'row',
                marginBottom: spacing.md,
                gap: spacing.sm,
              }}
            >
              <FilterChip
                label={`All notices · ${notices.length}`}
                selected={filter === 'all'}
                onPress={() => setFilter('all')}
              />
              <FilterChip
                label={`Needs action · ${pendingCount}`}
                selected={filter === 'pending'}
                onPress={() => setFilter('pending')}
              />
            </View>
          </View>
        }
        ListEmptyComponent={
          isPending ? (
            <ActivityIndicator color={colors.primary} />
          ) : isError ? null : (
            <View
              style={{
                alignItems: 'center',
                backgroundColor: colors.background,
                borderColor: colors.border,
                borderRadius: metrics.radius.lg,
                borderWidth: 1,
                padding: spacing.lg,
              }}
            >
              <HMAText variant="title">No notices to show</HMAText>
              <HMAText
                size="small"
                color="textSecondary"
                align="center"
                style={{ marginTop: spacing.xs }}
              >
                Notices from your organization will appear here.
              </HMAText>
            </View>
          )
        }
        renderItem={({ item }) => (
          <NoticeCard
            notice={item}
            onPress={() =>
              navigation.navigate('Notice Detail', { noticeId: item.id })
            }
          />
        )}
      />
    </Container>
  );
}

function FilterChip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const { colors, spacing, metrics } = useTheme();

  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityState={{ selected }}
      activeOpacity={0.75}
      onPress={onPress}
      style={{
        paddingHorizontal: spacing.md,
        paddingVertical: spacing.sm,
        borderRadius: metrics.radius.lg,
        borderWidth: 1,
        borderColor: selected ? colors.primary : colors.border,
        backgroundColor: selected ? colors.primary : colors.background,
      }}
    >
      <HMAText
        size="small"
        style={{ color: selected ? colors.background : colors.textSecondary }}
      >
        {label}
      </HMAText>
    </TouchableOpacity>
  );
}

function NoticeCard({
  notice,
  onPress,
}: {
  notice: EmployeeNotice;
  onPress: () => void;
}) {
  const { colors, spacing, metrics } = useTheme();
  const statusColor = notice.is_pending_action
    ? colors.warning
    : colors.success;
  const statusBackground = notice.is_pending_action
    ? blendWithWhite(colors.warning, 0.9)
    : blendWithWhite(colors.success, 0.9);

  return (
    <TouchableOpacity
      accessibilityRole="button"
      activeOpacity={0.8}
      onPress={onPress}
      style={{
        backgroundColor: colors.background,
        borderColor: colors.border,
        borderRadius: metrics.radius.lg,
        borderWidth: 1,
        padding: spacing.md,
        marginBottom: spacing.md,
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
        }}
      >
        <View style={{ flex: 1, marginRight: spacing.sm }}>
          <HMAText
            size="small"
            color="textSecondary"
            style={{ letterSpacing: 0.8, textTransform: 'uppercase' }}
          >
            Official notice
          </HMAText>
          <HMAText variant="title" style={{ marginTop: spacing.xs }}>
            {notice.reference}
          </HMAText>
        </View>
        <View
          style={{
            backgroundColor: statusBackground,
            borderRadius: metrics.radius.lg,
            paddingHorizontal: spacing.sm,
            paddingVertical: spacing.xs,
          }}
        >
          <HMAText size="small" style={{ color: statusColor }}>
            {notice.is_pending_action ? 'Action needed' : notice.state.label}
          </HMAText>
        </View>
      </View>

      <View
        style={{
          height: 1,
          backgroundColor: colors.border,
          marginVertical: spacing.md,
        }}
      />
      <View style={{ flexDirection: 'row', marginBottom: spacing.md }}>
        <NoticeDetail label="ISSUED TO" value={notice.employee.name} />
        <NoticeDetail label="DEPARTMENT" value={notice.department.name} />
      </View>
      <View style={{ flexDirection: 'row', marginBottom: spacing.md }}>
        <NoticeDetail label="DATE ISSUED" value={notice.date} />
        <NoticeDetail
          label="CATEGORY"
          value={notice.violation_category || 'Not specified'}
        />
      </View>
      <View
        style={{
          alignItems: 'center',
          backgroundColor: colors.primary,
          borderRadius: metrics.radius.md,
          padding: spacing.sm,
        }}
      >
        <HMAText
          variant="title"
          size="small"
          style={{ color: colors.background }}
        >
          Review notice
        </HMAText>
      </View>
    </TouchableOpacity>
  );
}

function NoticeDetail({ label, value }: { label: string; value: string }) {
  const { spacing } = useTheme();

  return (
    <View style={{ flex: 1, paddingRight: spacing.sm }}>
      <HMAText
        size="small"
        color="textSecondary"
        style={{ letterSpacing: 0.6 }}
      >
        {label}
      </HMAText>
      <HMAText variant="regular" style={{ marginTop: spacing.xs }}>
        {value}
      </HMAText>
    </View>
  );
}

function ErrorNotice({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  const { colors, spacing, metrics } = useTheme();

  return (
    <View
      style={{
        backgroundColor: '#FFF1F0',
        borderRadius: metrics.radius.md,
        marginBottom: spacing.md,
        padding: spacing.md,
      }}
    >
      <HMAText color="error">{message}</HMAText>
      <TouchableOpacity
        accessibilityRole="button"
        onPress={onRetry}
        style={{ alignSelf: 'flex-start', marginTop: spacing.sm }}
      >
        <HMAText variant="title" size="small" color="error">
          Try again
        </HMAText>
      </TouchableOpacity>
    </View>
  );
}
