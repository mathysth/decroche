/** Le kit : ce que « decroche » donne aux modules écrits dans l'application. La liste et son mode d'emploi : shared/kit.ts. */
import type { KitName } from '../../shared/kit';
import { currentLocale } from '../../shared/i18n';
import EmptyState from '../components/EmptyState.vue';
import Fold from '../components/Fold.vue';
import FormDialog from '../components/FormDialog.vue';
import Spinner from '../components/Spinner.vue';
import UiField from '../components/UiField.vue';
import UiCheckbox from '../components/ui/UiCheckbox.vue';
import UiMenu from '../components/ui/UiMenu.vue';
import UiSegmented from '../components/ui/UiSegmented.vue';
import UiSelect from '../components/ui/UiSelect.vue';
import UiSwitch from '../components/ui/UiSwitch.vue';
import KitChart from './chart/KitChart.vue';
import ClientLink from './ClientLink.vue';
import DataTable from './DataTable.vue';
import * as functions from './functions';
import KitBoard from './KitBoard.vue';
import KitCard from './KitCard.vue';
import KitGrid from './KitGrid.vue';
import KitIcon from './KitIcon.vue';
import KitPage from './KitPage.vue';
import KitStat from './KitStat.vue';
import KitSheet from './sheet/KitSheet.vue';
import KitSlides from './slides/KitSlides.vue';

export const kit: Record<KitName, unknown> = {
  Page: KitPage,
  Grid: KitGrid,
  Card: KitCard,
  Stat: KitStat,
  DataTable,
  Chart: KitChart,
  Sheet: KitSheet,
  Slides: KitSlides,
  Board: KitBoard,
  ClientLink,
  Fold,
  Dialog: FormDialog,
  Field: UiField,
  Select: UiSelect,
  Segmented: UiSegmented,
  Switch: UiSwitch,
  Checkbox: UiCheckbox,
  Menu: UiMenu,
  Icon: KitIcon,
  Empty: EmptyState,
  Spinner,
  core: functions.core,
  on: functions.on,
  useAsync: functions.useAsync,
  useClient: functions.useClient,
  usePlace: functions.usePlace,
  useSettings: functions.useSettings,
  t: functions.t,
  money: functions.money,
  cents: functions.cents,
  number: functions.number,
  percent: functions.percent,
  date: functions.date,
  dateTime: functions.dateTime,
  month: functions.month,
  today: functions.today,
  locale: currentLocale(),
};
