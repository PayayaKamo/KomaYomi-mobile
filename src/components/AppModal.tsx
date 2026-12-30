import React from 'react';
import { Modal, Platform, type ModalProps } from 'react-native';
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
  return (
    <Modal {...props} supportedOrientations={orientations}>
      <SafeAreaProvider>{children}</SafeAreaProvider>
    </Modal>
  );
}
