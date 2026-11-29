// Test-only entry: exposes the real quick panel and Ask dialog to a bare page so axe and
// keyboard behaviour can be checked in Chromium without the extension.
import { openQuickPanel } from "../../../passport/quick-panel.ts";
import { openAskImage } from "../../../passport/ask-image.ts";
(window as any).liftH1 = { openQuickPanel, openAskImage };
