import { requireNativeView } from "expo";
import type { NativeSyntheticEvent, StyleProp, ViewProps, ViewStyle } from "react-native";

interface NativeQrScannerProps extends ViewProps {
  readonly active: boolean;
  readonly onScan: (event: NativeSyntheticEvent<{ readonly data: string }>) => void;
}

const NativeQrScanner = requireNativeView<NativeQrScannerProps>("T3QrScanner");

export interface QrScannerViewProps {
  readonly active: boolean;
  readonly onScan: (result: { readonly data: string }) => void;
  readonly style?: StyleProp<ViewStyle>;
}

/** Android avoids ML Kit's barcode scanner; this view decodes frames with ZXing. */
export function QrScannerView({ active, onScan, style }: QrScannerViewProps) {
  return (
    <NativeQrScanner
      active={active}
      onScan={(event) => onScan({ data: event.nativeEvent.data })}
      style={style}
    />
  );
}
