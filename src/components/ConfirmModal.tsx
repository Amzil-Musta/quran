import React from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { radii, spacing } from '../constants/theme';
import { useAppContext } from '../hooks/AppContext';
import { AppText } from './AppText';

interface ConfirmModalProps {
  visible: boolean;
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  confirmDisabled?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  children?: React.ReactNode;
}

export function ConfirmModal({
  visible,
  title,
  message,
  confirmLabel = 'تأكيد',
  cancelLabel = 'إلغاء',
  destructive = false,
  confirmDisabled = false,
  onConfirm,
  onCancel,
  children,
}: ConfirmModalProps) {
  const { palette } = useAppContext();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <Pressable style={styles.backdrop} onPress={onCancel}>
        <Pressable
          style={[
            styles.sheet,
            {
              backgroundColor: palette.surface,
              borderColor: palette.border,
            },
          ]}
          onPress={(e) => e.stopPropagation()}
        >
          <AppText size={18} weight="bold" style={styles.title}>
            {title}
          </AppText>

          {message && (
            <AppText size={14} tone="secondary" style={styles.message}>
              {message}
            </AppText>
          )}

          {children && <View style={styles.content}>{children}</View>}

          <View style={styles.actions}>
            <Pressable
              onPress={onCancel}
              style={[
                styles.button,
                {
                  backgroundColor: palette.surfaceSecondary,
                  borderColor: palette.border,
                  borderWidth: 1,
                },
              ]}
            >
              <AppText size={14} weight="medium" align="center">
                {cancelLabel}
              </AppText>
            </Pressable>

            <Pressable
              onPress={onConfirm}
              disabled={confirmDisabled}
              style={[
                styles.button,
                {
                  backgroundColor: destructive ? palette.danger : palette.accent,
                  opacity: confirmDisabled ? 0.45 : 1,
                },
              ]}
            >
              <AppText
                size={14}
                weight="semiBold"
                tone={destructive ? 'primary' : 'onAccent'}
                align="center"
              >
                {confirmLabel}
              </AppText>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  sheet: {
    width: '100%',
    maxWidth: 420,
    borderRadius: radii.xl,
    borderWidth: 1,
    padding: spacing.xl,
  },
  title: {
    marginBottom: spacing.sm,
  },
  message: {
    marginBottom: spacing.md,
  },
  content: {
    marginBottom: spacing.lg,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.xs,
  },
  button: {
    flex: 1,
    height: 44,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
