/** Components a module can use: the app's own, so that nothing looks out of place */
/** “Add a client”, with what is already known about them (`start`) */
export { default as AddClientDialog } from '../ui/clients/AddClientDialog.vue';
/** Images shown to the AI, the button that adds some, and what it is thinking while it works */
export { default as AiImages } from '../ui/components/ai/AiImages.vue';
export { default as AiImagesButton } from '../ui/components/ai/AiImagesButton.vue';
export { default as AiThinking } from '../ui/components/ai/AiThinking.vue';
export { default as ChipsInput } from '../ui/components/ChipsInput.vue';
export { default as ContactListEditor } from '../ui/components/ContactListEditor.vue';
export { default as CopyLine } from '../ui/settings/shared/CopyLine.vue';
export { default as EmptyState } from '../ui/components/EmptyState.vue';
export { default as Face } from '../ui/brand/Face.vue';
/** A PDF, an image or a text shown large, without saving it: `kindByName` (sdk/ui) says whether it is possible */
export { default as FileViewer } from '../ui/components/files/FileViewer.vue';
export { default as Fold } from '../ui/components/Fold.vue';
export { default as FormDialog } from '../ui/components/FormDialog.vue';
export { default as Icon } from '../ui/components/Icon.vue';
export type { IconName } from '../ui/components/Icon.vue';
export { default as InlineText } from '../ui/components/InlineText.vue';
export { default as LevelMeter } from '../ui/components/LevelMeter.vue';
export { default as LoadState } from '../ui/settings/shared/LoadState.vue';
/** Header of a page opened on a client */
export { default as PaneHead } from '../ui/layout/PaneHead.vue';
export { default as PhotoTile } from '../ui/components/PhotoTile.vue';
export { default as PhotoViewer } from '../ui/components/PhotoViewer.vue';
/** Template for a Sales, Settings or standalone page */
export { default as SectionPage } from '../ui/layout/SectionPage.vue';
/** A list on the left, what you open on the right */
/** The button that collapses the list, when the two columns are in an isolated page */
export { default as SplitToggle } from '../ui/layout/SplitToggle.vue';
export { default as SplitView } from '../ui/layout/SplitView.vue';
export { default as Spinner } from '../ui/components/Spinner.vue';
export { default as UiCheckbox } from '../ui/components/ui/UiCheckbox.vue';
export { default as UiField } from '../ui/components/UiField.vue';
export { default as UiMenu } from '../ui/components/ui/UiMenu.vue';
export type { MenuItem } from '../ui/components/ui/UiMenu.vue';
export { default as UiSegmented } from '../ui/components/ui/UiSegmented.vue';
export { default as UiSelect } from '../ui/components/ui/UiSelect.vue';
export { default as UiSwitch } from '../ui/components/ui/UiSwitch.vue';
/** A number and its unit: “25 m²” */
export { default as UnitInput } from '../ui/clients/record/UnitInput.vue';
export { default as CompanyCard } from '../ui/components/CompanyCard.vue';
export { default as RemovableChip } from '../ui/components/RemovableChip.vue';
export { default as StatusPill } from '../ui/components/StatusPill.vue';
export { default as EditableText } from '../ui/sales/EditableText.vue';
export { default as RichTextEditor } from '../ui/components/ui/RichTextEditor.vue';
export { default as RichTextView } from '../ui/components/ui/RichTextView.vue';
/** Record a sale for a client: what they buy, at what price */
export { default as SaleDialog } from '../ui/components/sales/SaleDialog.vue';
export { default as SellerDialog } from '../ui/components/sales/SellerDialog.vue';
export { default as PaymentDialog } from '../ui/components/sales/PaymentDialog.vue';
/** The settings declared by a module, drawn from its manifest */
export { default as DeclaredSettings } from '../ui/settings/modules/ModuleSettings.vue';
/** A settings row with a field: it saves when you leave it */
export { default as InputCell } from '../ui/settings/shared/InputCell.vue';
export { default as ModuleSlot } from '../ui/modules/ModuleSlot.vue';
export { default as OtherWebsites } from '../ui/components/OtherWebsites.vue';
export { default as SalesPlanPicker } from '../ui/components/sales/SalesPlanPicker.vue';
export { default as ImportPane } from '../ui/clients/import/ImportPane.vue';
export { default as AddCell } from '../ui/settings/shared/AddCell.vue';
export { default as JourneyField } from '../ui/components/JourneyField.vue';
/** Pick a client, or a new one, in a dialog */
export { default as PickClientDialog } from '../ui/sales/deals/PickClientDialog.vue';
/** A color from the palette, an app icon, a handle to reorder a list (`useReorder`, sdk/ui) */
export { default as ColorPicker } from '../ui/settings/shared/ColorPicker.vue';
export { default as IconPicker } from '../ui/layout/spaces/IconPicker.vue';
export { default as Grip } from '../ui/settings/shared/Grip.vue';
export { isIcon } from '../ui/components/Icon.vue';
