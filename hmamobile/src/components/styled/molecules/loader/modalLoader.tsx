import { View } from 'react-native';
import HMALoader from '../../atoms/loader';
import HMAModal, { HMAModalProps } from '../../atoms/modal';
import { useTheme } from 'src/hooks/useTheme';
import { Portal } from '@gorhom/portal';
import { IS_ANDROID, SCREEN_HEIGHT, SCREEN_WIDTH } from 'src/utils/variables';

export default function HMAModalLoader(props: HMAModalProps) {
  const { colors, spacing } = useTheme();
  if (!IS_ANDROID && props.isVisible)
    return (
      <Portal>
        <View style={{ backgroundColor: "rgba(0, 0, 0, 0.5)", height: SCREEN_HEIGHT, width: SCREEN_WIDTH, justifyContent: 'center', alignItems: 'center', position: "absolute", zIndex: 9999 }}>
          <HMALoader size={'large'} />
        </View>
      </Portal>
    )
  return (
    <HMAModal
      {...props}
      animationIn={'fadeIn'}
      animationInTiming={0}
      containerProps={{ style: { backgroundColor: '#00000000' } }}
    >
      <View
        style={{
          backgroundColor: colors.background,
          alignSelf: 'center',
          padding: spacing.sm,
          borderRadius: 50,
        }}
      >
        <HMALoader size={'large'} />
      </View>
    </HMAModal>
  );
}
