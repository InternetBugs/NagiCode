import { CameraView } from "expo-camera";
import type { StyleProp, ViewStyle } from "react-native";

export interface QrScannerViewProps {
  readonly active: boolean;
  readonly onScan: (result: { readonly data: string }) => void;
  readonly style?: StyleProp<ViewStyle>;
}

/** iOS scans QR codes with AVFoundation through expo-camera's CameraView. */
export function QrScannerView({ active, onScan, style }: QrScannerViewProps) {
  return (
    <CameraView
      active={active}
      barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
      onBarcodeScanned={(event) => onScan({ data: event.data })}
      style={style}
    />
  );
}
