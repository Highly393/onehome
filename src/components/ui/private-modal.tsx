import { useEffect, useRef } from 'react';
import { AppState, Modal, Platform, type ModalProps } from 'react-native';

/**
 * A pop-over for family content. It closes when the app is left, because a
 * native pop-over sits above everything else, the app lock and privacy cover
 * included. Browsers keep it open: switching tabs isn't leaving the app.
 */
export function PrivateModal(props: ModalProps & { onRequestClose: () => void }) {
  const { visible, onRequestClose } = props;
  const close = useRef(onRequestClose);
  useEffect(() => {
    close.current = onRequestClose;
  });
  useEffect(() => {
    if (!visible || Platform.OS === 'web') return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') close.current();
    });
    return () => sub.remove();
  }, [visible]);
  return <Modal {...props} />;
}
