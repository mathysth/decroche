/** Composants qu'un module peut utiliser : ceux de l'application, pour que rien ne détonne */
/** « Ajouter un client », avec ce qu'on sait déjà de lui (`start`) */
export { default as AddClientDialog } from '../ui/clients/AddClientDialog.vue';
export { default as ChipsInput } from '../ui/components/ChipsInput.vue';
export { default as ContactListEditor } from '../ui/components/ContactListEditor.vue';
export { default as CopyLine } from '../ui/settings/shared/CopyLine.vue';
export { default as EmptyState } from '../ui/components/EmptyState.vue';
export { default as Face } from '../ui/brand/Face.vue';
/** Un PDF, une image ou un texte en grand, sans l'enregistrer : `kindByName` (sdk/ui) dit si c'est possible */
export { default as FileViewer } from '../ui/components/files/FileViewer.vue';
/** La première page d'un fichier en petit, lue quand elle arrive à l'écran */
export { default as FileThumb } from '../ui/components/files/FileThumb.vue';
export { default as Fold } from '../ui/components/Fold.vue';
export { default as FormDialog } from '../ui/components/FormDialog.vue';
export { default as Icon } from '../ui/components/Icon.vue';
export type { IconName } from '../ui/components/Icon.vue';
export { default as InlineText } from '../ui/components/InlineText.vue';
export { default as LevelMeter } from '../ui/components/LevelMeter.vue';
export { default as LoadState } from '../ui/settings/shared/LoadState.vue';
/** En-tête d'une page ouverte sur un client */
export { default as PaneHead } from '../ui/layout/PaneHead.vue';
export { default as PhotoTile } from '../ui/components/PhotoTile.vue';
export { default as PhotoViewer } from '../ui/components/PhotoViewer.vue';
/** Gabarit d'une page de Ventes, de Réglages ou à part */
export { default as SectionPage } from '../ui/layout/SectionPage.vue';
/** Une liste à gauche, ce qu'on ouvre à droite */
export { default as SplitView } from '../ui/layout/SplitView.vue';
export { default as Spinner } from '../ui/components/Spinner.vue';
export { default as UiCheckbox } from '../ui/components/ui/UiCheckbox.vue';
export { default as UiField } from '../ui/components/UiField.vue';
export { default as UiMenu } from '../ui/components/ui/UiMenu.vue';
export type { MenuItem } from '../ui/components/ui/UiMenu.vue';
export { default as UiSegmented } from '../ui/components/ui/UiSegmented.vue';
export { default as UiSelect } from '../ui/components/ui/UiSelect.vue';
export { default as UiSwitch } from '../ui/components/ui/UiSwitch.vue';
/** Un nombre et son unité : « 25 m² » */
export { default as UnitInput } from '../ui/clients/record/UnitInput.vue';
export { default as CompanyCard } from '../ui/components/CompanyCard.vue';
export { default as RemovableChip } from '../ui/components/RemovableChip.vue';
export { default as StatusPill } from '../ui/components/StatusPill.vue';
export { default as EditableText } from '../ui/sales/EditableText.vue';
export { default as RichTextEditor } from '../ui/components/ui/RichTextEditor.vue';
export { default as RichTextView } from '../ui/components/ui/RichTextView.vue';
export { default as SignedPdf } from '../ui/components/sales/SignedPdf.vue';
/** Noter une vente pour un client : ce qu'il achète, à quel prix */
export { default as SaleDialog } from '../ui/components/sales/SaleDialog.vue';
export { default as SellerDialog } from '../ui/components/sales/SellerDialog.vue';
export { default as PaymentDialog } from '../ui/components/sales/PaymentDialog.vue';
/** Les réglages déclarés par un module, dessinés d'après son manifeste */
export { default as DeclaredSettings } from '../ui/settings/modules/ModuleSettings.vue';
/** Une ligne de réglage avec un champ : elle s'enregistre en le quittant */
export { default as InputCell } from '../ui/settings/shared/InputCell.vue';
export { default as ModuleSlot } from '../ui/modules/ModuleSlot.vue';
export { default as OtherWebsites } from '../ui/components/OtherWebsites.vue';
export { default as SalesPlanPicker } from '../ui/components/sales/SalesPlanPicker.vue';
export { default as ImportPane } from '../ui/clients/import/ImportPane.vue';
export { default as AddCell } from '../ui/settings/shared/AddCell.vue';
export { default as JourneyField } from '../ui/components/JourneyField.vue';
/** Un client au choix, ou un nouveau, dans une fenêtre */
export { default as PickClientDialog } from '../ui/sales/deals/PickClientDialog.vue';
/** Une couleur de la palette, une icône de l'application, une poignée pour ranger une liste (`useReorder`, sdk/ui) */
export { default as ColorPicker } from '../ui/settings/shared/ColorPicker.vue';
export { default as IconPicker } from '../ui/layout/spaces/IconPicker.vue';
export { default as Grip } from '../ui/settings/shared/Grip.vue';
export { isIcon } from '../ui/components/Icon.vue';
