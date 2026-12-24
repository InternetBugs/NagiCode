package expo.modules.t3qrscanner

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class T3QrScannerModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("T3QrScanner")

    View(T3QrScannerView::class) {
      Prop("active") { view: T3QrScannerView, value: Boolean -> view.setActive(value) }
      Events("onScan")
      OnViewDidUpdateProps { view: T3QrScannerView -> view.applyPendingProps() }
      OnViewDestroys { view: T3QrScannerView -> view.destroy() }
    }
  }
}
