package expo.modules.t3pdfviewer

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class T3PdfViewerModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("T3PdfView")

    View(T3PdfView::class) {
      Prop("source") { view: T3PdfView, value: String -> view.setSource(value) }
      Prop("initialPage") { view: T3PdfView, value: Int -> view.setInitialPage(value) }
      Prop("password") { view: T3PdfView, value: String -> view.setPassword(value) }
      Events("onPasswordRequired", "onError")
      OnViewDidUpdateProps { view: T3PdfView -> view.applyPendingProps() }
      OnViewDestroys { view: T3PdfView -> view.destroy() }
    }
  }
}
