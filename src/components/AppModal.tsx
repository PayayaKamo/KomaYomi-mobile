import React from 'react';
import { Modal, Platform, useWindowDimensions, type ModalProps } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

// iOS otherwise defaults to portrait when presenting a modal, even mid-read.
const phone: NonNullable<ModalProps['supportedOrientations']> = [
  'portrait',
  'landscape-left',
  'landscape-right',
];
const orientations: ModalProps['supportedOrientations'] =
  Platform.OS === 'ios' && Platform.isPad ? [...phone, 'portrait-upside-down'] : phone;

export function AppModal({ children, ...props }: Omit<ModalProps, 'supportedOrientations'>) {
  // Android's native dialog can keep its old dp bounds when density changes but
  // its pixel bounds stay fixed. Recreate only that dialog, keeping app state above it.
  const { scale } = useWindowDimensions();
  return (
    <Modal key={Platform.OS === 'android' ? scale : 'ios'} {...props} supportedOrientations={orientations}>
      <SafeAreaProvider>{children}</SafeAreaProvider>
    </Modal>
  );
}
