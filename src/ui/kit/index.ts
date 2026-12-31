/** Le kit : ce que « decroche » donne aux modules écrits dans l'application. La liste et son mode d'emploi : shared/kit.ts. */
import type { KitName } from '../../shared/kit';
import { currentLocale } from '../../shared/i18n';
import { defineAsyncComponent } from 'vue';

import Face from '../brand/Face.vue';
import EmptyState from '../components/EmptyState.vue';
import Fold from '../components/Fold.vue';
import FormDialog from '../components/FormDialog.vue';
import RemovableChip from '../components/RemovableChip.vue';
import Spinner from '../components/Spinner.vue';
import UiField from '../components/UiField.vue';
import UiCheckbox from '../components/ui/UiCheckbox.vue';
import UiMenu from '../components/ui/UiMenu.vue';
import UiSegmented from '../components/ui/UiSegmented.vue';
import UiSelect from '../components/ui/UiSelect.vue';
import UiSwitch from '../components/ui/UiSwitch.vue';
import RichTextView from '../components/ui/RichTextView.vue';
import KitChart from './chart/KitChart.vue';
import ClientLink from './ClientLink.vue';
import DataTable from './DataTable.vue';
import FileThumb from './FileThumb.vue';
import * as functions from './functions';
import KitBoard from './KitBoard.vue';
import KitCard from './KitCard.vue';
import KitCompany from './KitCompany.vue';
import KitGrid from './KitGrid.vue';
import KitHtml from './KitHtml.vue';
import KitIcon from './KitIcon.vue';
import KitLink from './KitLink.vue';
import KitPage from './KitPage.vue';
import KitPaper from './KitPaper.vue';
import KitSplit from './KitSplit.vue';
import KitStat from './KitStat.vue';
import KitStatus from './KitStatus.vue';
import KitSheet from './sheet/KitSheet.vue';
import KitSlides from './slides/KitSlides.vue';

export const kit: Record<KitName, unknown> = {
  Page: KitPage,
  Split: KitSplit,
  Grid: KitGrid,
  Card: KitCard,
  Stat: KitStat,
  DataTable,
  Chart: KitChart,
  Sheet: KitSheet,
  Slides: KitSlides,
  Board: KitBoard,
  ClientLink,
  Link: KitLink,
  Status: KitStatus,
  Face,
  Html: KitHtml,
  // Son éditeur est lourd : il n'arrive qu'avec le premier texte
  EditableText: defineAsyncComponent(() => import('../sales/EditableText.vue')),
  RichText: RichTextView,
  Paper: KitPaper,
  Company: KitCompany,
  Chip: RemovableChip,
  Fold,
  Dialog: FormDialog,
  Field: UiField,
  Select: UiSelect,
  Segmented: UiSegmented,
  Switch: UiSwitch,
  Checkbox: UiCheckbox,
  Menu: UiMenu,
  FileThumb,
  Icon: KitIcon,
  Empty: EmptyState,
  Spinner,
  core: functions.core,
  on: functions.on,
  useAsync: functions.useAsync,
  useClient: functions.useClient,
  useFound: functions.useFound,
  useSale: functions.useSale,
  useUnsaved: functions.useUnsaved,
  kept: functions.kept,
  usePlace: functions.usePlace,
  useSettings: functions.useSettings,
  t: functions.t,
  money: functions.money,
  cents: functions.cents,
  number: functions.number,
  percent: functions.percent,
  date: functions.date,
  dateTime: functions.dateTime,
  ago: functions.ago,
  moment: functions.moment,
  fileSize: functions.fileSize,
  month: functions.month,
  today: functions.today,
  locale: currentLocale(),
};
