import React, { useEffect, useState } from 'react';
import {
  Image,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import {
  DEFAULT_OFFSET,
  type AlignOffset,
  type PanelRect,
} from '../shared/types';
import { loadImageSize } from '../lib/imageSize';
import { fitCrop, type Size } from '../lib/compareImage';

/**
 * One page image, optionally cropped to a normalized panel rectangle.
 *
 * Panel crops are rendered by scaling the whole image so the requested rectangle
 * fills the box, then shifting it into place; the intrinsic size is read from the
 * image itself because page data does not carry pixel dimensions.
 */
export function PanelImage({
  uri,
  rect,
  style,
  offset = DEFAULT_OFFSET,
  opacity = 1,
  renderOverlay,
}: {
  uri: string;
  rect: PanelRect | null;
  style?: StyleProp<ViewStyle>;
  offset?: AlignOffset;
  opacity?: number;
  renderOverlay?: (frame: Size) => React.ReactNode;
}) {
  const [box, setBox] = useState<Size | null>(null);
  const [intrinsic, setIntrinsic] = useState<(Size & { uri: string }) | null>(
    null,
  );

  useEffect(() => {
    let alive = true;
    loadImageSize(uri).then(size => {
      if (alive) setIntrinsic(size && { ...size, uri });
    });
    return () => {
      alive = false;
    };
  }, [uri]);

  const crop =
    box && intrinsic?.uri === uri
      ? fitCrop(box, intrinsic, rect, offset)
      : null;

  return (
    <View
      pointerEvents="box-none"
      style={[styles.imageBox, style]}
      onLayout={event => {
        const { width, height } = event.nativeEvent.layout;
        setBox(previous =>
          previous &&
          Math.abs(previous.width - width) < 1 &&
          Math.abs(previous.height - height) < 1
            ? previous
            : { width, height },
        );
      }}
    >
      {crop ? (
        <View pointerEvents="box-none" style={[styles.viewport, crop.frame]}>
          {opacity > 0 ? (
            <Image
              pointerEvents="none"
              source={{ uri }}
              style={[styles.image, crop.image, { opacity }]}
              fadeDuration={0}
            />
          ) : null}
          {renderOverlay?.(crop.frame)}
        </View>
      ) : opacity > 0 ? (
        <Image
          pointerEvents="none"
          source={{ uri }}
          style={[StyleSheet.absoluteFill, { opacity }]}
          resizeMode="contain"
          fadeDuration={0}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  imageBox: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewport: { overflow: 'hidden' },
  image: { position: 'absolute' },
});
